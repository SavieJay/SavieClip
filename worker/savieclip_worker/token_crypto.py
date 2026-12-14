"""Social tokens at rest: the same format as web/src/lib/token-crypto.ts.

"v1:" + base64(iv[12] | ciphertext | tag[16]), AES-256-GCM, key = SHA-256(TOKEN_ENCRYPTION_KEY).
"""

from __future__ import annotations

import base64
import hashlib
import os

from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from .config import settings


def _key() -> bytes:
    return hashlib.sha256(settings.token_encryption_key.encode()).digest()


def encrypt(plain: str) -> str:
    iv = os.urandom(12)
    return "v1:" + base64.b64encode(iv + AESGCM(_key()).encrypt(iv, plain.encode(), None)).decode()


def decrypt(stored: str) -> str:
    if not stored.startswith("v1:"):
        raise ValueError("Unknown token format")
    raw = base64.b64decode(stored[3:])
    return AESGCM(_key()).decrypt(raw[:12], raw[12:], None).decode()
