"""Posting scheduled clips, and keeping an eye on connected accounts.

publish_post   runs at a post's scheduled time. A reschedule bumps the post's version, so a job
               queued for the old time finds a newer version and does nothing.
check_accounts runs every few hours: renews sign-ins before they run out, notices revoked access,
               and warns before a scheduled post would fail, not after.
"""

from __future__ import annotations

import hashlib
import logging
import tempfile
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import psycopg

from .. import db, storage
from ..token_crypto import decrypt, encrypt
from . import ADAPTERS
from .base import Account, Adapter, AuthError, Post, PublishError, RejectedError, TemporaryError

log = logging.getLogger(__name__)

PUBLISH_MAX_ATTEMPTS = 6  # retries over about 15 minutes for temporary trouble
CHECK_EVERY_SECONDS = 6 * 3600
RENEW_WITHIN = timedelta(days=3)
WARN_WITHIN = timedelta(days=7)
UPCOMING = timedelta(hours=48)
PLATFORM_NAMES = {
    "youtube": "YouTube",
    "tiktok": "TikTok",
    "facebook": "Facebook",
    "instagram": "Instagram",
    "x": "X",
    "test": "Test channel",
}
UNCONFIRMED = (
    "We lost track of this post while it was uploading, so we can't tell whether it went out. "
    "Check {platform} before retrying, so it isn't posted twice."
)


def _now() -> datetime:
    return datetime.now(timezone.utc)


# ---------------------------------------------------------------------------
# Accounts and notifications


def _account(row: dict[str, Any]) -> Account:
    return Account(
        id=str(row["id"]),
        platform=row["platform"],
        external_id=row["external_id"],
        name=row["name"],
        access_token=decrypt(row["access_token"]),
        refresh_token=decrypt(row["refresh_token"]) if row["refresh_token"] else None,
        token_expires_at=row["token_expires_at"],
        refresh_expires_at=row["refresh_expires_at"],
        meta=row["meta"] or {},
    )


def _fingerprint(row: dict[str, Any]) -> str:
    """Changes whenever the account is reconnected, so each new problem gets one fresh notice."""
    return hashlib.sha256(row["access_token"].encode()).hexdigest()[:12]


def notify(conn: psycopg.Connection, user_id: str, kind: str, title: str, body: str, link: str | None, dedupe: str) -> None:
    conn.execute(
        """insert into notifications (user_id, kind, title, body, link, dedupe_key) values (%s, %s, %s, %s, %s, %s)
           on conflict (user_id, dedupe_key) do nothing""",
        (user_id, kind, title, body, link, dedupe),
    )


def _upcoming(conn: psycopg.Connection, account_id: str) -> int:
    return conn.execute(
        "select count(*) as n from posts where account_id = %s and status = 'scheduled' and scheduled_at < %s",
        (account_id, _now() + UPCOMING),
    ).fetchone()["n"]


def _mark_reconnect(conn: psycopg.Connection, row: dict[str, Any], reason: str) -> None:
    conn.execute(
        """update social_accounts set status = 'needs_reconnect', status_detail = %s, last_checked_at = now(),
           updated_at = now() where id = %s""",
        (reason, row["id"]),
    )
    platform = PLATFORM_NAMES.get(row["platform"], row["platform"])
    pending = _upcoming(conn, str(row["id"]))
    body = f"{reason}"
    if pending:
        body += f" {pending} scheduled post{'s' if pending != 1 else ''} in the next 48 hours will wait until you do."
    notify(
        conn, row["user_id"], "account_reconnect", f"Reconnect {row['name']} ({platform})", body, "/accounts",
        f"account_reconnect:{row['id']}:{_fingerprint(row)}",
    )


def _save_tokens(conn: psycopg.Connection, row: dict[str, Any], adapter: Adapter, account: Account) -> dict[str, Any]:
    tokens = adapter.refresh(account)
    updated = conn.execute(
        """update social_accounts set access_token = %s, refresh_token = %s, token_expires_at = %s,
           refresh_expires_at = coalesce(%s, refresh_expires_at), updated_at = now() where id = %s returning *""",
        (
            encrypt(tokens.access_token),
            encrypt(tokens.refresh_token) if tokens.refresh_token else row["refresh_token"],
            tokens.expires_at,
            tokens.refresh_expires_at,
            row["id"],
        ),
    ).fetchone()
    account.access_token = tokens.access_token
    account.refresh_token = tokens.refresh_token or account.refresh_token
    account.token_expires_at = tokens.expires_at
    return updated


def _fresh(conn: psycopg.Connection, row: dict[str, Any], adapter: Adapter, within: timedelta) -> tuple[dict[str, Any], Account]:
    """The account with a sign-in that's good for at least `within`, renewing it if needed."""
    account = _account(row)
    expires = row["token_expires_at"]
    if expires and expires < _now() + within:
        if adapter.can_refresh:
            row = _save_tokens(conn, row, adapter, account)
        elif expires < _now():
            raise AuthError("The sign-in ran out.")
    return row, account


# ---------------------------------------------------------------------------
# Posting


def _set_post(conn: psycopg.Connection, post_id: str, **fields: Any) -> None:
    cols = ", ".join(f"{k} = %s" for k in fields)
    conn.execute(f"update posts set {cols}, updated_at = now() where id = %s", (*fields.values(), post_id))


def _post_failed(conn: psycopg.Connection, post: dict[str, Any], account_name: str, platform: str, kind: str, message: str) -> None:
    _set_post(conn, str(post["id"]), status="failed", error=message, error_kind=kind)
    notify(
        conn, post["user_id"], "post_failed", f"Post to {account_name} ({PLATFORM_NAMES.get(platform, platform)}) didn't go out",
        message, f"/calendar?post={post['id']}", f"post_failed:{post['id']}:{post['version']}",
    )


def publish_post(ctx: Any, payload: dict[str, Any]) -> None:
    conn: psycopg.Connection = ctx.conn
    post = conn.execute("select * from posts where id = %s", (payload["postId"],)).fetchone()
    if post is None or post["version"] != payload.get("version"):
        return  # deleted or rescheduled: a newer job owns it
    row = conn.execute("select * from social_accounts where id = %s", (post["account_id"],)).fetchone()
    platform = row["platform"]
    name = PLATFORM_NAMES.get(platform, platform)
    if post["status"] == "publishing":
        # An earlier attempt stopped mid-upload (the worker restarted). Don't risk a double post.
        _post_failed(conn, post, row["name"], platform, "temporary", UNCONFIRMED.format(platform=name))
        return
    if post["status"] != "scheduled":
        return

    adapter = ADAPTERS.get(platform)
    if adapter is None:
        _post_failed(conn, post, row["name"], platform, "rejected", f"Posting to {platform} isn't supported.")
        return
    if row["status"] == "needs_reconnect":
        _post_failed(conn, post, row["name"], platform, "reconnect", f"{row['name']} needs reconnecting before it can post.")
        return
    if len(post["caption"]) > adapter.caption_limit:
        _post_failed(
            conn, post, row["name"], platform, "rejected",
            f"The caption is {len(post['caption'])} characters; {name} allows {adapter.caption_limit}.",
        )
        return
    export = conn.execute("select status, output_key from exports where id = %s", (post["export_id"],)).fetchone()
    if export is None or export["status"] != "done" or not export["output_key"]:
        _post_failed(conn, post, row["name"], platform, "rejected", "The video for this post isn't available any more.")
        return

    claimed = conn.execute(
        """update posts set status = 'publishing', attempts = attempts + 1, updated_at = now()
           where id = %s and version = %s and status = 'scheduled' returning id""",
        (post["id"], post["version"]),
    ).fetchone()
    if not claimed:
        return

    try:
        row, account = _fresh(conn, row, adapter, timedelta(minutes=10))
        with tempfile.TemporaryDirectory(prefix="savieclip-post-") as tmp:
            video = storage.fetch(export["output_key"], Path(tmp))
            key = export["output_key"]
            result = adapter.publish(
                account,
                Post(id=str(post["id"]), caption=post["caption"], title=post["title"], video=video, video_url=lambda: storage.public_url(key)),
            )
    except AuthError as exc:
        _post_failed(conn, post, row["name"], platform, "reconnect", str(exc))
        _mark_reconnect(conn, row, str(exc))
        return
    except RejectedError as exc:
        _post_failed(conn, post, row["name"], platform, "rejected", str(exc))
        return
    except Exception as exc:
        # Temporary: put it back so the retry (queued by the job runner) can claim it again.
        message = str(exc) if isinstance(exc, PublishError) else f"{name} couldn't be reached ({type(exc).__name__})."
        _set_post(conn, str(post["id"]), status="scheduled", error=message, error_kind="temporary")
        raise TemporaryError(message) from exc

    _set_post(
        conn, str(post["id"]), status="published", external_id=result.external_id, external_url=result.url,
        published_at=_now(), error=result.note, error_kind=None,
    )
    conn.execute("update social_accounts set last_posted_at = now() where id = %s", (row["id"],))
    notify(
        conn, post["user_id"], "post_published", f"Posted to {row['name']} ({name})",
        result.note or "Your clip is live.", result.url or f"/calendar?post={post['id']}", f"post_published:{post['id']}",
    )


def publish_gave_up(conn: psycopg.Connection, payload: dict[str, Any], message: str) -> None:
    """After the last retry: say what went wrong in plain words."""
    post = conn.execute("select * from posts where id = %s", (payload["postId"],)).fetchone()
    if post is None or post["version"] != payload.get("version") or post["status"] not in ("scheduled", "publishing"):
        return
    row = conn.execute("select name, platform from social_accounts where id = %s", (post["account_id"],)).fetchone()
    detail = post["error"] or message
    _post_failed(conn, post, row["name"], row["platform"], "temporary", f"{detail} We tried several times; you can retry it.")


# ---------------------------------------------------------------------------
# Account health


def check_accounts(ctx: Any, payload: dict[str, Any]) -> None:
    conn: psycopg.Connection = ctx.conn
    only = payload.get("accountId")
    rows = conn.execute(
        "select * from social_accounts where status <> 'needs_reconnect'" + (" and id = %s" if only else ""),
        (only,) if only else (),
    ).fetchall()
    for row in rows:
        try:
            check_account(conn, row)
        except Exception:  # noqa: BLE001  one account's trouble mustn't stop the others
            log.exception("checking account %s", row["id"])
        if hasattr(ctx, "progress"):
            ctx.progress()
    if not only:
        schedule_checks(conn, CHECK_EVERY_SECONDS)


def check_account(conn: psycopg.Connection, row: dict[str, Any]) -> str:
    """Returns the account's status after the check."""
    adapter = ADAPTERS.get(row["platform"])
    if adapter is None:
        return row["status"]
    try:
        row, account = _fresh(conn, row, adapter, RENEW_WITHIN)
        adapter.check(account)
    except AuthError as exc:
        _mark_reconnect(conn, row, str(exc))
        return "needs_reconnect"
    except TemporaryError:
        conn.execute("update social_accounts set last_checked_at = now() where id = %s", (row["id"],))
        return row["status"]

    now = _now()
    runs_out = None
    if row["refresh_expires_at"] and row["refresh_expires_at"] < now + WARN_WITHIN:
        runs_out = row["refresh_expires_at"]
    elif not adapter.can_refresh and row["token_expires_at"] and row["token_expires_at"] < now + WARN_WITHIN:
        runs_out = row["token_expires_at"]

    if runs_out is None:
        conn.execute(
            """update social_accounts set status = 'ok', status_detail = null, last_checked_at = now(), updated_at = now()
               where id = %s""",
            (row["id"],),
        )
        return "ok"

    platform = PLATFORM_NAMES.get(row["platform"], row["platform"])
    detail = f"{platform} sign-in runs out on {runs_out:%-d %B}. Reconnect before then so scheduled posts keep going out."
    conn.execute(
        """update social_accounts set status = 'expiring', status_detail = %s, last_checked_at = now(), updated_at = now()
           where id = %s""",
        (detail, row["id"]),
    )
    pending = _upcoming(conn, str(row["id"]))
    body = detail + (f" You have {pending} post{'s' if pending != 1 else ''} scheduled in the next 48 hours." if pending else "")
    notify(
        conn, row["user_id"], "account_expiring", f"{row['name']} ({platform}) needs reconnecting soon", body, "/accounts",
        f"account_expiring:{row['id']}:{_fingerprint(row)}",
    )
    return "expiring"


def schedule_checks(conn: psycopg.Connection, delay_seconds: int = 0) -> None:
    """Keeps exactly one periodic check queued (the lock stops two workers both adding one)."""
    with db.transaction(conn):
        conn.execute("select pg_advisory_xact_lock(hashtext('check_accounts'))")
        exists = conn.execute(
            """select 1 from jobs where type = 'check_accounts' and status = 'queued'
               and not (payload ? 'accountId')"""
        ).fetchone()
        if not exists:
            db.enqueue(conn, "check_accounts", {}, delay_seconds=delay_seconds)
