"""A pretend platform for trying the whole flow without any developer app.

Put a marker in the caption to rehearse a failure:
  [fail-auth]    the account's access was revoked (it then needs reconnecting)
  [fail-reject]  the platform refused the post
  [fail-temp]    a temporary outage (retried, then reported if it keeps happening)
"""

from __future__ import annotations

import uuid

from .base import Account, Adapter, AuthError, Post, Published, RejectedError, TemporaryError


class TestAdapter(Adapter):
    platform = "test"
    caption_limit = 2200

    def publish(self, account: Account, post: Post) -> Published:
        if "[fail-auth]" in post.caption:
            raise AuthError("Test channel: access was revoked. Please reconnect the account.")
        if "[fail-reject]" in post.caption:
            raise RejectedError("Test channel refused this video: it breaks the (pretend) community rules.")
        if "[fail-temp]" in post.caption:
            raise TemporaryError("Test channel is down for maintenance.")
        if not post.video.exists() or post.video.stat().st_size == 0:
            raise RejectedError("The video file is empty.")
        return Published(external_id=f"test-{uuid.uuid4().hex[:10]}")

    def check(self, account: Account) -> None:
        if account.meta.get("revoked") == "1":
            raise AuthError("Test channel: access was revoked.")
