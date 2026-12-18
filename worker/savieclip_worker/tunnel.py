"""Publishes a home worker's tunnel address so the web app can wake it.

cloudflared's quick tunnels (no Cloudflare account needed) get a new *.trycloudflare.com name on
every start, and report it at <metrics>/quicktunnel. The address is saved in app_settings only
when it changes, so the database can still pause while nothing happens.
"""

from __future__ import annotations

import json
import logging
import threading
import urllib.request

from . import db

log = logging.getLogger("savieclip.tunnel")
CHECK_SECONDS = 300


def read_hostname(metrics_url: str) -> str | None:
    try:
        with urllib.request.urlopen(metrics_url.rstrip("/") + "/quicktunnel", timeout=5) as res:
            host = json.load(res).get("hostname") or ""
    except Exception:  # noqa: BLE001
        return None
    return host or None


def save_url(conn, url: str) -> None:
    conn.execute(
        "insert into app_settings (key, value, updated_at) values ('worker_wake_url', %s, now()) "
        "on conflict (key) do update set value = excluded.value, updated_at = now()",
        (url,),
    )
    conn.commit()


def watch(metrics_url: str, stop: threading.Event) -> None:
    published = None
    while not stop.is_set():
        host = read_hostname(metrics_url)
        if host:
            url = f"https://{host}/"
            if url != published:
                try:
                    with db.connect() as conn:
                        save_url(conn, url)
                    published = url
                    log.info("reachable at %s", url)
                except Exception:  # noqa: BLE001
                    log.warning("couldn't save the tunnel address; retrying", exc_info=True)
        stop.wait(CHECK_SECONDS if published and host else 5)
