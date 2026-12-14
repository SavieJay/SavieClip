"""X (Twitter) via the v2 API: chunked media upload, then a post.

NOT YET RUN AGAINST X: needs an X developer app with OAuth 2.0 and a plan that allows media
upload and posting.
"""

from __future__ import annotations

import base64
import time

from ..config import settings
from .base import Account, Adapter, AuthError, Post, Published, RejectedError, TemporaryError, Tokens, call, classify, http, in_seconds

API = "https://api.x.com/2"
SEGMENT = 4 * 1024 * 1024


class XAdapter(Adapter):
    platform = "x"
    caption_limit = 280
    can_refresh = True

    def publish(self, account: Account, post: Post) -> Published:
        size = post.video.stat().st_size
        auth = {"Authorization": f"Bearer {account.access_token}"}
        with http() as c:
            res = call(
                lambda: c.post(
                    f"{API}/media/upload/initialize",
                    headers=auth,
                    json={"media_type": "video/mp4", "total_bytes": size, "media_category": "tweet_video"},
                ),
                "X upload",
            )
            classify(res, "X upload")
            media_id = res.json()["data"]["id"]
            with post.video.open("rb") as f:
                index = 0
                while chunk := f.read(SEGMENT):
                    res = call(
                        lambda: c.post(
                            f"{API}/media/upload/{media_id}/append",
                            headers=auth,
                            data={"segment_index": str(index)},
                            files={"media": ("clip.mp4", chunk, "application/octet-stream")},
                        ),
                        "X upload",
                    )
                    classify(res, "X upload")
                    index += 1
            res = call(lambda: c.post(f"{API}/media/upload/{media_id}/finalize", headers=auth), "X upload")
            classify(res, "X upload")
            info = res.json().get("data", {}).get("processing_info")
            for _ in range(60):
                if not info or info.get("state") == "succeeded":
                    break
                if info.get("state") == "failed":
                    raise RejectedError(f"X couldn't process the video: {(info.get('error') or {}).get('message', 'unknown')}")
                time.sleep(info.get("check_after_secs", 5))
                res = call(lambda: c.get(f"{API}/media/upload", headers=auth, params={"command": "STATUS", "media_id": media_id}), "X upload")
                classify(res, "X upload")
                info = res.json().get("data", {}).get("processing_info")
            else:
                raise TemporaryError("X took too long to process the video.")
            res = call(lambda: c.post(f"{API}/tweets", headers=auth, json={"text": post.caption, "media": {"media_ids": [media_id]}}), "X post")
            classify(res, "X post")
            tweet_id = res.json()["data"]["id"]
        return Published(external_id=tweet_id, url=f"https://x.com/i/status/{tweet_id}")

    def refresh(self, account: Account) -> Tokens:
        if not account.refresh_token:
            raise AuthError("X sign-in ran out. Please reconnect it.")
        basic = base64.b64encode(f"{settings.x_client_id}:{settings.x_client_secret}".encode()).decode()
        with http() as c:
            res = call(
                lambda: c.post(
                    f"{API}/oauth2/token",
                    headers={"Authorization": f"Basic {basic}"},
                    data={"grant_type": "refresh_token", "refresh_token": account.refresh_token, "client_id": settings.x_client_id},
                ),
                "X sign-in renewal",
            )
        if res.status_code in (400, 401):
            raise AuthError("X sign-in couldn't be renewed. Please reconnect it.")
        classify(res, "X sign-in renewal")
        body = res.json()
        # X refresh tokens are single use: the new one must replace the old.
        return Tokens(body["access_token"], body.get("refresh_token"), in_seconds(body.get("expires_in")))

    def check(self, account: Account) -> None:
        with http() as c:
            res = call(lambda: c.get(f"{API}/users/me", headers={"Authorization": f"Bearer {account.access_token}"}), "X check")
        classify(res, "X check")
