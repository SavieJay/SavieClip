"""What every platform adapter provides, and the three ways a post can fail.

The kind of failure decides what happens next, and what the user is told:
  AuthError      → the account needs reconnecting; we say so and don't retry.
  RejectedError  → the platform refused this post (too long, wrong format…); we say why, no retry.
  TemporaryError → network trouble, rate limits, platform outages; retried with backoff.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Callable

import httpx


class PublishError(Exception):
    kind = "temporary"


class AuthError(PublishError):
    kind = "reconnect"


class RejectedError(PublishError):
    kind = "rejected"


class TemporaryError(PublishError):
    kind = "temporary"


@dataclass
class Account:
    id: str
    platform: str
    external_id: str
    name: str
    access_token: str
    refresh_token: str | None
    token_expires_at: datetime | None
    refresh_expires_at: datetime | None
    meta: dict[str, str] = field(default_factory=dict)


@dataclass
class Tokens:
    access_token: str
    refresh_token: str | None = None
    expires_at: datetime | None = None
    refresh_expires_at: datetime | None = None


@dataclass
class Post:
    id: str
    caption: str
    title: str | None
    video: Path
    """A time-limited public link to the same file, for platforms that fetch from a URL."""
    video_url: Callable[[], str]


@dataclass
class Published:
    external_id: str
    url: str | None = None
    """Shown next to the post: e.g. TikTok's inbox flow needs the user to finish in the app."""
    note: str | None = None


class Adapter:
    platform = ""
    """Most caption characters the platform accepts (checked again before posting)."""
    caption_limit = 2200
    can_refresh = False

    def publish(self, account: Account, post: Post) -> Published:
        raise NotImplementedError

    def refresh(self, account: Account) -> Tokens:
        raise AuthError("This account can't renew its sign-in by itself. Please reconnect it.")

    def check(self, account: Account) -> None:
        """Raises AuthError if the account's access has been revoked."""


def in_seconds(seconds: float | None) -> datetime | None:
    return datetime.now(timezone.utc) + timedelta(seconds=seconds) if seconds else None


def http() -> httpx.Client:
    return httpx.Client(timeout=httpx.Timeout(30, read=300))


def classify(res: httpx.Response, what: str, auth_codes: tuple[int, ...] = (401,)) -> None:
    """Turns an HTTP failure into one of the three kinds. Platforms that report more precisely
    (Meta's error codes, Google's invalid_grant) refine this in their adapters."""
    if res.is_success:
        return
    detail = res.text[:300]
    if res.status_code in auth_codes:
        raise AuthError(f"{what}: access was refused ({res.status_code}). Please reconnect the account.")
    if res.status_code == 429 or res.status_code >= 500:
        raise TemporaryError(f"{what}: the platform is busy ({res.status_code}).")
    raise RejectedError(f"{what} was refused ({res.status_code}): {detail}")


def call(fn: Callable[[], httpx.Response], what: str) -> httpx.Response:
    """Network failures (timeouts, dropped connections) are temporary."""
    try:
        return fn()
    except httpx.TransportError as exc:
        raise TemporaryError(f"{what}: network problem ({type(exc).__name__}).") from exc
