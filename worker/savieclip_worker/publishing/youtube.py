"""YouTube Shorts via the YouTube Data API v3 (resumable upload).

NOT YET RUN AGAINST YOUTUBE: needs a Google Cloud project with the YouTube Data API enabled.
Until Google audits that project, videos uploaded through it are locked to private.
"""

from __future__ import annotations

from ..config import settings
from .base import Account, Adapter, AuthError, Post, Published, RejectedError, Tokens, call, classify, http, in_seconds


class YouTubeAdapter(Adapter):
    platform = "youtube"
    caption_limit = 5000  # the description; titles are capped at 100 separately
    can_refresh = True

    def publish(self, account: Account, post: Post) -> Published:
        title = (post.title or post.caption.split("\n")[0]).strip()[:100] or "New clip"
        if "#shorts" not in (title + post.caption).lower():
            description = f"{post.caption}\n\n#Shorts"
        else:
            description = post.caption
        size = post.video.stat().st_size
        with http() as c:
            res = call(
                lambda: c.post(
                    "https://www.googleapis.com/upload/youtube/v3/videos",
                    params={"uploadType": "resumable", "part": "snippet,status"},
                    headers={
                        "Authorization": f"Bearer {account.access_token}",
                        "X-Upload-Content-Type": "video/mp4",
                        "X-Upload-Content-Length": str(size),
                    },
                    json={
                        "snippet": {"title": title, "description": description, "categoryId": "22"},
                        "status": {"privacyStatus": "public", "selfDeclaredMadeForKids": False},
                    },
                ),
                "YouTube upload",
            )
            _check(res, "YouTube upload")
            location = res.headers.get("location")
            if not location:
                raise RejectedError("YouTube didn't accept the upload.")
            with post.video.open("rb") as f:
                res = call(lambda: c.put(location, content=f, headers={"Content-Type": "video/mp4", "Content-Length": str(size)}), "YouTube upload")
            _check(res, "YouTube upload")
            video_id = res.json()["id"]
        return Published(external_id=video_id, url=f"https://www.youtube.com/shorts/{video_id}")

    def refresh(self, account: Account) -> Tokens:
        if not account.refresh_token:
            raise AuthError("YouTube didn't give us a way to stay signed in. Please reconnect it.")
        with http() as c:
            res = call(
                lambda: c.post(
                    "https://oauth2.googleapis.com/token",
                    data={
                        "client_id": settings.google_client_id,
                        "client_secret": settings.google_client_secret,
                        "refresh_token": account.refresh_token,
                        "grant_type": "refresh_token",
                    },
                ),
                "YouTube sign-in renewal",
            )
        _check(res, "YouTube sign-in renewal")
        body = res.json()
        return Tokens(body["access_token"], account.refresh_token, in_seconds(body.get("expires_in")))

    def check(self, account: Account) -> None:
        with http() as c:
            res = call(
                lambda: c.get(
                    "https://www.googleapis.com/youtube/v3/channels",
                    params={"part": "id", "mine": "true"},
                    headers={"Authorization": f"Bearer {account.access_token}"},
                ),
                "YouTube check",
            )
        _check(res, "YouTube check")


def _check(res, what: str) -> None:
    # Google says invalid_grant when a refresh token was revoked or expired.
    if res.status_code == 400 and "invalid_grant" in res.text:
        raise AuthError(f"{what}: YouTube access was withdrawn. Please reconnect the account.")
    if res.status_code == 403 and "quotaExceeded" in res.text:
        from .base import TemporaryError

        raise TemporaryError(f"{what}: today's YouTube upload quota is used up.")
    classify(res, what)
