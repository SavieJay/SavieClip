"""Copies a video from a link (Google Drive, Dropbox or a direct file link) into storage,
so people don't spend their own data uploading what is already online.

YouTube is not supported: YouTube's terms don't allow apps to download videos, even from
your own channel. The app explains how to download from YouTube Studio instead.

Links come from users, so every host (and every redirect) is checked: only public
internet addresses are fetched, never the worker's own network.
"""

from __future__ import annotations

import ipaddress
import logging
import os
import re
import socket
from pathlib import Path
from typing import Callable
from urllib.parse import parse_qs, urlencode, urlparse, urlunparse

import httpx

from .errors import UserFacingError

log = logging.getLogger(__name__)

MAX_BYTES = 20 * 1024**3
CHUNK = 1024 * 1024

_DRIVE_ID = re.compile(r"/file/d/([\w-]{10,})|[?&]id=([\w-]{10,})")


def source_name(url: str) -> str:
    host = urlparse(url).hostname or ""
    if "drive.google" in host or "drive.usercontent.google" in host or host == "docs.google.com":
        return "Google Drive"
    if "dropbox" in host:
        return "Dropbox"
    return host


def download_url(url: str) -> str:
    """The address that returns the file itself rather than a page about it."""
    parsed = urlparse(url)
    host = parsed.hostname or ""
    if host in ("drive.google.com", "docs.google.com", "drive.usercontent.google.com"):
        m = _DRIVE_ID.search(url)
        if not m:
            raise UserFacingError("That Google Drive link doesn't point to a file. Open the video in Drive and copy its link.")
        file_id = m.group(1) or m.group(2)
        # confirm=t skips the "can't scan this file for viruses" page Drive shows for large files.
        return f"https://drive.usercontent.google.com/download?id={file_id}&export=download&confirm=t"
    if host.endswith("dropbox.com"):
        query = parse_qs(parsed.query)
        query.pop("dl", None)
        query["dl"] = ["1"]
        return urlunparse(parsed._replace(query=urlencode(query, doseq=True)))
    return url


def _allow_private() -> bool:
    # Tests serve files from 127.0.0.1; production never sets this.
    return os.environ.get("IMPORT_ALLOW_PRIVATE_HOSTS") == "1"


def check_host(url: str) -> None:
    parsed = urlparse(url)
    if parsed.scheme not in ("https", "http") or not parsed.hostname:
        raise UserFacingError("That link isn't a web address. It should start with https://.")
    if parsed.scheme == "http" and not _allow_private():
        raise UserFacingError("Only secure (https://) links can be imported.")
    try:
        infos = socket.getaddrinfo(parsed.hostname, parsed.port or (443 if parsed.scheme == "https" else 80))
    except socket.gaierror:
        raise UserFacingError("We couldn't reach that link. Check it opens in your browser.") from None
    for info in infos:
        ip = ipaddress.ip_address(info[4][0])
        if not ip.is_global and not _allow_private():
            raise UserFacingError("That link points to a private address, so it can't be imported.")


def fetch(url: str, dest: Path, progress: Callable[[int, int | None], None] | None = None) -> Path:
    """Streams the file at `url` to `dest`. Raises UserFacingError with a plain reason when it can't."""
    target = download_url(url)
    check_host(target)

    def check_redirect(request: httpx.Request) -> None:
        check_host(str(request.url))

    headers = {"User-Agent": "SavieClip-Importer/1.0"}
    timeout = httpx.Timeout(30.0, read=120.0)
    try:
        with httpx.Client(follow_redirects=True, max_redirects=8, timeout=timeout, headers=headers,
                          event_hooks={"request": [check_redirect]}) as client:
            with client.stream("GET", target) as res:
                if res.status_code in (401, 403, 404):
                    raise UserFacingError(
                        "We couldn't open that file. Make sure it's shared so that anyone with the link can view it."
                    )
                if res.status_code >= 400:
                    raise UserFacingError(f"The site holding the video answered with an error ({res.status_code}). Try again later.")
                kind = res.headers.get("content-type", "").split(";")[0].strip().lower()
                if kind.startswith("text/html"):
                    raise UserFacingError(
                        "That link opens a web page, not a video file. If it's on Google Drive or Dropbox, make sure "
                        "it's shared so that anyone with the link can view it."
                    )
                total = int(res.headers["content-length"]) if res.headers.get("content-length", "").isdigit() else None
                if total and total > MAX_BYTES:
                    raise UserFacingError("That video is over 20 GB. Please trim it first.")
                done = 0
                with open(dest, "wb") as f:
                    for chunk in res.iter_bytes(CHUNK):
                        done += len(chunk)
                        if done > MAX_BYTES:
                            raise UserFacingError("That video is over 20 GB. Please trim it first.")
                        f.write(chunk)
                        if progress:
                            progress(done, total)
    except httpx.TooManyRedirects:
        raise UserFacingError("That link redirects too many times to follow.") from None
    except httpx.HTTPError as err:
        log.warning("import failed for %s: %s", source_name(url), err)
        raise UserFacingError("The download was interrupted. Please try again.") from None
    if dest.stat().st_size < 1024:
        raise UserFacingError("That link gave us an empty file.")
    return dest
