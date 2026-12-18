"""Worker settings, read from environment variables (see .env.example at the repo root)."""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path


def _env(name: str, default: str = "") -> str:
    # Hosts' "paste a .env file" boxes sometimes keep the quotes around a value.
    value = os.environ.get(name, default).strip()
    if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
        value = value[1:-1].strip()
    return value


@dataclass(frozen=True)
class Settings:
    database_url: str = field(default_factory=lambda: _env("DATABASE_URL", "postgres://postgres@localhost:5432/savieclip"))
    storage_driver: str = field(default_factory=lambda: _env("STORAGE_DRIVER", "local"))
    storage_local_dir: Path = field(
        default_factory=lambda: Path(_env("STORAGE_LOCAL_DIR", str(Path(__file__).resolve().parents[2] / ".data" / "storage")))
    )
    s3_bucket: str = field(default_factory=lambda: _env("S3_BUCKET"))
    s3_endpoint: str = field(default_factory=lambda: _env("S3_ENDPOINT"))
    s3_region: str = field(default_factory=lambda: _env("S3_REGION", "auto"))
    s3_access_key_id: str = field(default_factory=lambda: _env("S3_ACCESS_KEY_ID"))
    s3_secret_access_key: str = field(default_factory=lambda: _env("S3_SECRET_ACCESS_KEY"))

    # Speech-to-text. "fake" writes a placeholder transcript so the app can be tried without a key.
    transcribe_provider: str = field(default_factory=lambda: _env("TRANSCRIBE_PROVIDER", "fake"))
    transcribe_api_key: str = field(default_factory=lambda: _env("TRANSCRIBE_API_KEY"))
    transcribe_base_url: str = field(default_factory=lambda: _env("TRANSCRIBE_BASE_URL", "https://api.openai.com/v1"))
    transcribe_model: str = field(default_factory=lambda: _env("TRANSCRIBE_MODEL", "whisper-1"))

    # Clip picking. Without an Anthropic key the built-in heuristic picker is used.
    anthropic_api_key: str = field(default_factory=lambda: _env("ANTHROPIC_API_KEY"))
    claude_model: str = field(default_factory=lambda: _env("CLAUDE_MODEL", "claude-opus-5-5"))

    # Publishing. The web app's address (for signed file links), the shared secrets, and each
    # platform's app credentials, used to refresh tokens.
    app_url: str = field(default_factory=lambda: _env("BETTER_AUTH_URL", "http://localhost:3000").rstrip("/"))
    storage_signing_secret: str = field(default_factory=lambda: _env("STORAGE_SIGNING_SECRET", "dev-only-storage-secret"))
    token_encryption_key: str = field(default_factory=lambda: _env("TOKEN_ENCRYPTION_KEY", "dev-only-token-encryption-key"))
    google_client_id: str = field(default_factory=lambda: _env("GOOGLE_CLIENT_ID"))
    google_client_secret: str = field(default_factory=lambda: _env("GOOGLE_CLIENT_SECRET"))
    tiktok_client_key: str = field(default_factory=lambda: _env("TIKTOK_CLIENT_KEY"))
    tiktok_client_secret: str = field(default_factory=lambda: _env("TIKTOK_CLIENT_SECRET"))
    # Until TikTok audits the app, posts go to the creator's TikTok inbox to finish in the app.
    tiktok_direct_post: bool = field(default_factory=lambda: _env("TIKTOK_DIRECT_POST") == "1")
    meta_graph_version: str = field(default_factory=lambda: _env("META_GRAPH_VERSION", "v24.0"))
    x_client_id: str = field(default_factory=lambda: _env("X_CLIENT_ID"))
    x_client_secret: str = field(default_factory=lambda: _env("X_CLIENT_SECRET"))

    caption_font: str = field(default_factory=lambda: _env("CAPTION_FONT", "Inter"))
    concurrency: int = field(default_factory=lambda: int(_env("WORKER_CONCURRENCY", "2")))
    # Idle mode (production on Neon's free plan). With a wake port set, the worker closes its
    # database connections between jobs so the database can pause, sleeps until the next job is
    # due (or at most idle_poll_seconds), and the web app wakes it by POSTing to the port.
    wake_port: int = field(default_factory=lambda: int(_env("WORKER_WAKE_PORT", "0")))
    wake_secret: str = field(default_factory=lambda: _env("WORKER_WAKE_SECRET"))
    # A worker on a home computer sits behind a free Cloudflare tunnel whose address changes on each
    # start. With this set (cloudflared's metrics address), the worker saves that address for the web app.
    tunnel_metrics_url: str = field(default_factory=lambda: _env("WORKER_TUNNEL_METRICS"))
    idle_poll_seconds: int = field(default_factory=lambda: int(_env("WORKER_IDLE_POLL_SECONDS", "3600")))
    max_source_seconds: int = field(default_factory=lambda: int(_env("MAX_SOURCE_SECONDS", str(4 * 3600 + 15 * 60))))

    @property
    def use_claude(self) -> bool:
        return bool(self.anthropic_api_key) or _env("CLAUDE_PICKER") == "1"


settings = Settings()
