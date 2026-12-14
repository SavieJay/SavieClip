"""TikTok via the Content Posting API.

NOT YET RUN AGAINST TIKTOK: needs a TikTok developer app. By default videos go to the creator's
TikTok inbox, where they finish posting in the app (scope video.upload). Direct posting
(TIKTOK_DIRECT_POST=1, scope video.publish) needs TikTok's audit; until then TikTok only
allows private posts.
"""

from __future__ import annotations

from ..config import settings
from .base import Account, Adapter, AuthError, Post, Published, RejectedError, Tokens, call, classify, http, in_seconds

API = "https://open.tiktokapis.com/v2"
MAX_SINGLE_CHUNK = 64 * 1024 * 1024
CHUNK = 10 * 1024 * 1024


def chunk_plan(size: int) -> tuple[int, int]:
    """(chunk_size, count): TikTok wants 5–64 MB chunks, with the remainder folded into the last."""
    if size <= MAX_SINGLE_CHUNK:
        return size, 1
    return CHUNK, size // CHUNK


class TikTokAdapter(Adapter):
    platform = "tiktok"
    caption_limit = 2200
    can_refresh = True

    def publish(self, account: Account, post: Post) -> Published:
        size = post.video.stat().st_size
        chunk_size, count = chunk_plan(size)
        source = {"source": "FILE_UPLOAD", "video_size": size, "chunk_size": chunk_size, "total_chunk_count": count}
        headers = {"Authorization": f"Bearer {account.access_token}", "Content-Type": "application/json; charset=UTF-8"}
        with http() as c:
            if settings.tiktok_direct_post:
                info = _data(call(lambda: c.post(f"{API}/post/publish/creator_info/query/", headers=headers), "TikTok"), "TikTok")
                levels = info.get("privacy_level_options") or ["SELF_ONLY"]
                privacy = "PUBLIC_TO_EVERYONE" if "PUBLIC_TO_EVERYONE" in levels else levels[0]
                body = {"post_info": {"title": post.caption, "privacy_level": privacy}, "source_info": source}
                url = f"{API}/post/publish/video/init/"
            else:
                body = {"source_info": source}
                url = f"{API}/post/publish/inbox/video/init/"
            init = _data(call(lambda: c.post(url, headers=headers, json=body), "TikTok upload"), "TikTok upload")
            with post.video.open("rb") as f:
                for i in range(count):
                    start = i * chunk_size
                    end = size - 1 if i == count - 1 else start + chunk_size - 1
                    f.seek(start)
                    part = f.read(end - start + 1)
                    res = call(
                        lambda: c.put(
                            init["upload_url"],
                            content=part,
                            headers={"Content-Type": "video/mp4", "Content-Range": f"bytes {start}-{end}/{size}"},
                        ),
                        "TikTok upload",
                    )
                    classify(res, "TikTok upload")
        if settings.tiktok_direct_post:
            return Published(external_id=init["publish_id"])
        return Published(external_id=init["publish_id"], note="Sent to your TikTok inbox: open TikTok to add sounds and post it.")

    def refresh(self, account: Account) -> Tokens:
        if not account.refresh_token:
            raise AuthError("TikTok sign-in ran out. Please reconnect it.")
        with http() as c:
            res = call(
                lambda: c.post(
                    f"{API}/oauth/token/",
                    data={
                        "client_key": settings.tiktok_client_key,
                        "client_secret": settings.tiktok_client_secret,
                        "grant_type": "refresh_token",
                        "refresh_token": account.refresh_token,
                    },
                ),
                "TikTok sign-in renewal",
            )
        body = res.json() if res.content else {}
        if not res.is_success or "access_token" not in body:
            if res.status_code >= 500 or res.status_code == 429:
                classify(res, "TikTok sign-in renewal")
            raise AuthError("TikTok sign-in couldn't be renewed. Please reconnect it.")
        return Tokens(
            body["access_token"],
            body.get("refresh_token", account.refresh_token),
            in_seconds(body.get("expires_in")),
            in_seconds(body.get("refresh_expires_in")),
        )

    def check(self, account: Account) -> None:
        with http() as c:
            res = call(
                lambda: c.get(f"{API}/user/info/", params={"fields": "open_id"}, headers={"Authorization": f"Bearer {account.access_token}"}),
                "TikTok check",
            )
        _data(res, "TikTok check")


def _data(res, what: str) -> dict:
    body = res.json() if res.content else {}
    code = (body.get("error") or {}).get("code", "ok")
    if res.is_success and code == "ok":
        return body.get("data") or {}
    if code in ("access_token_invalid", "scope_not_authorized", "token_not_authorized"):
        raise AuthError(f"{what}: TikTok access was withdrawn. Please reconnect the account.")
    if code == "spam_risk_too_many_pending_share":
        raise RejectedError("Your TikTok inbox has too many unfinished posts. Post or delete some in the TikTok app, then retry.")
    if code == "rate_limit_exceeded" or res.status_code >= 500:
        from .base import TemporaryError

        raise TemporaryError(f"{what}: TikTok is busy ({code}).")
    raise RejectedError(f"{what} was refused: {(body.get('error') or {}).get('message') or code}")
