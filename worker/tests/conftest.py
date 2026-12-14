"""Test settings. Set before any worker module is imported, because settings are read at import time."""

import os
import tempfile

os.environ["DATABASE_URL"] = os.environ.get("TEST_DATABASE_URL", "postgres://postgres@localhost:5432/savieclip_test")
os.environ["STORAGE_DRIVER"] = "local"
os.environ["STORAGE_LOCAL_DIR"] = tempfile.mkdtemp(prefix="savieclip-test-storage-")
os.environ["TRANSCRIBE_PROVIDER"] = "fake"
os.environ.pop("ANTHROPIC_API_KEY", None)
os.environ.pop("CLAUDE_PICKER", None)
