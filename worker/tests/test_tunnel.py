"""A home worker publishes its tunnel address for the web app, and only rewrites it when it changes."""

import json
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from test_publishing import storage_dir  # noqa: F401  (sets up the test database)


def _metrics(hostnames):
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):  # noqa: N802
            self.send_response(200)
            self.end_headers()
            self.wfile.write(json.dumps({"hostname": hostnames[0]}).encode())

        def log_message(self, *args):
            pass

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server, f"http://127.0.0.1:{server.server_address[1]}"


def test_saves_tunnel_address(storage_dir):  # noqa: F811
    from savieclip_worker import db, tunnel

    names = ["first.trycloudflare.com"]
    server, url = _metrics(names)
    assert tunnel.read_hostname(url) == "first.trycloudflare.com"
    with db.connect() as conn:
        tunnel.save_url(conn, "https://first.trycloudflare.com/")
        tunnel.save_url(conn, "https://second.trycloudflare.com/")
        row = conn.execute("select value from app_settings where key = 'worker_wake_url'").fetchone()
    assert row["value"] == "https://second.trycloudflare.com/"
    server.shutdown()
    assert tunnel.read_hostname(url) is None
