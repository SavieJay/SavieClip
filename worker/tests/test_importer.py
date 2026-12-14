"""The link importer, against a local web server (private addresses allowed only for the test)."""

from __future__ import annotations

import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import pytest

from savieclip_worker import importer
from savieclip_worker.errors import UserFacingError

VIDEO = bytes(range(256)) * 64  # 16 KB


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):  # keep test output quiet
        pass

    def do_GET(self):
        if self.path == "/video.mp4":
            self.send_response(200)
            self.send_header("Content-Type", "video/mp4")
            self.send_header("Content-Length", str(len(VIDEO)))
            self.end_headers()
            self.wfile.write(VIDEO)
        elif self.path == "/moved":
            self.send_response(302)
            self.send_header("Location", "/video.mp4")
            self.end_headers()
        elif self.path == "/page":
            body = b"<html>Sign in</html>"
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        elif self.path == "/tiny.mp4":
            self.send_response(200)
            self.send_header("Content-Type", "video/mp4")
            self.send_header("Content-Length", "3")
            self.end_headers()
            self.wfile.write(b"abc")
        else:
            self.send_response(404 if self.path != "/private" else 403)
            self.send_header("Content-Length", "0")
            self.end_headers()


@pytest.fixture
def server(monkeypatch):
    monkeypatch.setenv("IMPORT_ALLOW_PRIVATE_HOSTS", "1")
    for var in ("HTTP_PROXY", "HTTPS_PROXY", "http_proxy", "https_proxy", "ALL_PROXY", "all_proxy"):
        monkeypatch.delenv(var, raising=False)
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    yield f"http://127.0.0.1:{httpd.server_address[1]}"
    httpd.shutdown()


def test_downloads_a_file_and_follows_redirects(server, tmp_path):
    seen = []
    out = importer.fetch(f"{server}/moved", tmp_path / "source.mp4", lambda done, total: seen.append((done, total)))
    assert out.read_bytes() == VIDEO
    assert seen[-1] == (len(VIDEO), len(VIDEO))


@pytest.mark.parametrize(
    ("path", "message"),
    [
        ("/private", "shared so that anyone with the link"),
        ("/missing", "shared so that anyone with the link"),
        ("/page", "opens a web page"),
        ("/tiny.mp4", "empty file"),
    ],
)
def test_explains_what_went_wrong(server, tmp_path, path, message):
    with pytest.raises(UserFacingError, match=message):
        importer.fetch(f"{server}{path}", tmp_path / "source.mp4")


def test_private_addresses_are_refused(monkeypatch):
    monkeypatch.delenv("IMPORT_ALLOW_PRIVATE_HOSTS", raising=False)
    for url in ("https://127.0.0.1/video.mp4", "https://10.0.0.5/video.mp4", "https://[::1]/v.mp4", "https://169.254.169.254/x.mp4"):
        with pytest.raises(UserFacingError, match="private address"):
            importer.check_host(url)
    with pytest.raises(UserFacingError, match="https://"):
        importer.check_host("http://example.org/video.mp4")
    with pytest.raises(UserFacingError):
        importer.check_host("file:///etc/passwd")


def test_redirects_to_private_addresses_are_refused(server, tmp_path, monkeypatch):
    # The first host is allowed; the redirect target is checked again with the guard back on.
    calls = []
    real = importer.check_host

    def guarded(url):
        calls.append(url)
        if len(calls) > 1:
            monkeypatch.delenv("IMPORT_ALLOW_PRIVATE_HOSTS", raising=False)
        real(url)

    monkeypatch.setattr(importer, "check_host", guarded)
    # With the guard on, the local redirect target fails the check (plain http, private address).
    with pytest.raises(UserFacingError, match="private address|https://"):
        importer.fetch(f"{server}/moved", tmp_path / "source.mp4")
    assert len(calls) >= 2


def test_download_addresses():
    assert (
        importer.download_url("https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view?usp=sharing")
        == "https://drive.usercontent.google.com/download?id=1AbCdEfGhIjKlMnOp&export=download&confirm=t"
    )
    assert importer.download_url("https://drive.google.com/open?id=1AbCdEfGhIjKlMnOp").endswith("id=1AbCdEfGhIjKlMnOp&export=download&confirm=t")
    assert importer.download_url("https://www.dropbox.com/scl/fi/abc/sermon.mp4?rlkey=k&dl=0") == (
        "https://www.dropbox.com/scl/fi/abc/sermon.mp4?rlkey=k&dl=1"
    )
    assert importer.download_url("https://cdn.example.org/a.mp4") == "https://cdn.example.org/a.mp4"
    with pytest.raises(UserFacingError, match="doesn't point to a file"):
        importer.download_url("https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOp")
    assert importer.source_name("https://drive.google.com/file/d/x") == "Google Drive"
    assert importer.source_name("https://www.dropbox.com/s/x") == "Dropbox"
