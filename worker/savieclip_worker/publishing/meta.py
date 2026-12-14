"""Facebook Pages and Instagram (professional accounts) via the Meta Graph API.

NOT YET RUN AGAINST META: needs a Meta app with the listed permissions approved in App Review.
Both platforms fetch the video from a public link, so storage must be reachable from the internet
(R2 in production; local storage only behind a public URL).
"""

from __future__ import annotations

import time

from ..config import settings
from .base import Account, Adapter, AuthError, Post, Published, RejectedError, TemporaryError, call, http

# Meta error codes: 190 = token expired or revoked; 10/200-299 = permission removed;
# 4, 17, 32, 613 = rate limits.
AUTH_CODES = {190, 10, 102}
RATE_CODES = {4, 17, 32, 613}


def graph(path: str) -> str:
    return f"https://graph.facebook.com/{settings.meta_graph_version}/{path}"


def check_response(res, what: str) -> dict:
    try:
        body = res.json()
    except ValueError:
        body = {}
    err = body.get("error") if isinstance(body, dict) else None
    if res.is_success and not err:
        return body
    err = err or {}
    code = err.get("code")
    message = err.get("error_user_msg") or err.get("message") or res.text[:200]
    if code in AUTH_CODES or (isinstance(code, int) and 200 <= code < 300) or res.status_code == 401:
        raise AuthError(f"{what}: Meta access was withdrawn ({message}). Please reconnect.")
    if code in RATE_CODES or err.get("is_transient") or res.status_code >= 500:
        raise TemporaryError(f"{what}: Meta is busy ({message}).")
    raise RejectedError(f"{what} was refused: {message}")


class FacebookAdapter(Adapter):
    platform = "facebook"
    caption_limit = 63206

    def publish(self, account: Account, post: Post) -> Published:
        with http() as c:
            res = call(
                lambda: c.post(
                    graph(f"{account.external_id}/videos"),
                    data={"file_url": post.video_url(), "description": post.caption, "access_token": account.access_token},
                ),
                "Facebook post",
            )
        video_id = check_response(res, "Facebook post")["id"]
        return Published(external_id=video_id, url=f"https://www.facebook.com/{account.external_id}/videos/{video_id}")

    def check(self, account: Account) -> None:
        with http() as c:
            res = call(lambda: c.get(graph("me"), params={"fields": "id", "access_token": account.access_token}), "Facebook check")
        check_response(res, "Facebook check")


class InstagramAdapter(Adapter):
    platform = "instagram"
    caption_limit = 2200
    poll_seconds = 5
    poll_limit = 60  # five minutes for Instagram to process the video

    def publish(self, account: Account, post: Post) -> Published:
        token = account.access_token
        with http() as c:
            res = call(
                lambda: c.post(
                    graph(f"{account.external_id}/media"),
                    data={"media_type": "REELS", "video_url": post.video_url(), "caption": post.caption, "access_token": token},
                ),
                "Instagram upload",
            )
            container = check_response(res, "Instagram upload")["id"]
            for _ in range(self.poll_limit):
                res = call(lambda: c.get(graph(container), params={"fields": "status_code,status", "access_token": token}), "Instagram upload")
                state = check_response(res, "Instagram upload")
                if state.get("status_code") == "FINISHED":
                    break
                if state.get("status_code") in ("ERROR", "EXPIRED"):
                    raise RejectedError(f"Instagram couldn't process the video: {state.get('status') or state.get('status_code')}")
                time.sleep(self.poll_seconds)
            else:
                raise TemporaryError("Instagram took too long to process the video.")
            res = call(
                lambda: c.post(graph(f"{account.external_id}/media_publish"), data={"creation_id": container, "access_token": token}),
                "Instagram post",
            )
            media_id = check_response(res, "Instagram post")["id"]
            res = call(lambda: c.get(graph(media_id), params={"fields": "permalink", "access_token": token}), "Instagram post")
            permalink = res.json().get("permalink") if res.is_success else None
        return Published(external_id=media_id, url=permalink)

    def check(self, account: Account) -> None:
        with http() as c:
            res = call(
                lambda: c.get(graph(account.external_id), params={"fields": "id", "access_token": account.access_token}),
                "Instagram check",
            )
        check_response(res, "Instagram check")
