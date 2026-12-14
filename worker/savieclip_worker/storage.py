"""File storage: local disk in development, S3-compatible (Cloudflare R2) in production."""

from __future__ import annotations

import hashlib
import hmac
import re
import shutil
import time
from urllib.parse import urlencode
from pathlib import Path

from .config import settings

_KEY_RE = re.compile(r"^[A-Za-z0-9._\-/]+$")


def _check_key(key: str) -> None:
    if not _KEY_RE.match(key) or ".." in key.split("/"):
        raise ValueError(f"Invalid storage key: {key!r}")


def _local_path(key: str) -> Path:
    _check_key(key)
    root = settings.storage_local_dir.resolve()
    path = (root / key).resolve()
    if root not in path.parents:
        raise ValueError(f"Invalid storage key: {key!r}")
    return path


_s3 = None


def _s3_client():
    global _s3
    if _s3 is None:
        import boto3
        from botocore.config import Config

        _s3 = boto3.client(
            "s3",
            endpoint_url=settings.s3_endpoint or None,
            region_name=settings.s3_region,
            aws_access_key_id=settings.s3_access_key_id or None,
            aws_secret_access_key=settings.s3_secret_access_key or None,
            # Checksums only where S3 requires them: not every S3-compatible store (B2, R2) accepts the new defaults.
            config=Config(request_checksum_calculation="when_required", response_checksum_validation="when_required"),
        )
    return _s3


def fetch(key: str, workdir: Path) -> Path:
    """Returns a local path to the file. Downloads it into `workdir` when storage is remote."""
    if settings.storage_driver == "local":
        path = _local_path(key)
        if not path.exists():
            raise FileNotFoundError(key)
        return path
    _check_key(key)
    dest = workdir / Path(key).name
    _s3_client().download_file(settings.s3_bucket, key, str(dest))
    return dest


def put(path: Path, key: str, content_type: str = "video/mp4") -> None:
    if settings.storage_driver == "local":
        dest = _local_path(key)
        dest.parent.mkdir(parents=True, exist_ok=True)
        tmp = dest.with_suffix(dest.suffix + ".tmp")
        shutil.copyfile(path, tmp)
        tmp.replace(dest)
        return
    _check_key(key)
    _s3_client().upload_file(str(path), settings.s3_bucket, key, ExtraArgs={"ContentType": content_type})


def public_url(key: str, ttl: int = 6 * 3600) -> str:
    """A time-limited link a platform can fetch the file from (Instagram and Facebook pull videos
    from a URL). With local storage this only works if the web app is reachable from the internet."""
    _check_key(key)
    if settings.storage_driver != "local":
        return _s3_client().generate_presigned_url(
            "get_object", Params={"Bucket": settings.s3_bucket, "Key": key}, ExpiresIn=ttl
        )
    fields = {"key": key, "exp": str(int(time.time()) + ttl)}
    return f"{settings.app_url}/api/storage/file?{urlencode({**fields, 'sig': sign_local(fields)})}"


def sign_local(fields: dict[str, str]) -> str:
    """Same signature as signLocal in web/src/lib/storage.ts."""
    payload = "&".join(f"{k}={fields[k]}" for k in sorted(fields))
    return hmac.new(settings.storage_signing_secret.encode(), payload.encode(), hashlib.sha256).hexdigest()
