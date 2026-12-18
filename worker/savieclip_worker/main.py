"""Worker entry point: claims jobs from Postgres and runs them.

Run with `savieclip-worker` (or `python -m savieclip_worker.main`).
Use `--once` to process whatever is queued and exit (handy for tests).
"""

from __future__ import annotations

import argparse
import hmac
import logging
import select
import signal
import threading
import time
import traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from . import db
from .config import settings
from .errors import UserFacingError
from .jobs import HANDLERS, Context, on_final_failure
from .publishing.jobs import schedule_checks
from .tunnel import watch as watch_tunnel

log = logging.getLogger("savieclip.worker")
_stop = threading.Event()
_wake = threading.Event()
# After a wake-up, keep checking every couple of seconds for this long: the job that caused it
# may still be inside a transaction when the ping arrives.
BURST_SECONDS = 20
_burst_until = 0.0

GENERIC_ERROR = "Something went wrong while processing. We've logged it, and you were not charged."


def run_one(conn) -> bool:
    """Claims and runs a single job. Returns False when the queue is empty."""
    job = db.claim_job(conn)
    if job is None:
        return False
    handler = HANDLERS.get(job["type"])
    log.info("job %s %s (attempt %s)", job["id"], job["type"], job["attempts"])
    try:
        if handler is None:
            raise UserFacingError(f"Unknown job type {job['type']}")
        handler(Context(conn, job), job["payload"])
        db.finish_job(conn, job["id"])
    except UserFacingError as exc:
        db.fail_job(conn, job, str(exc), retry=False)
        on_final_failure(conn, job, str(exc))
    except Exception as exc:  # noqa: BLE001
        log.error("job %s failed: %s", job["id"], traceback.format_exc())
        if not db.fail_job(conn, job, f"{type(exc).__name__}: {exc}", retry=True):
            on_final_failure(conn, job, GENERIC_ERROR)
    return True


def _listen() -> None:
    """Wakes the job threads as soon as the web app queues something."""
    while not _stop.is_set():
        try:
            conn = db.connect()
            conn.execute("listen jobs")
            while not _stop.is_set():
                if select.select([conn.fileno()], [], [], 5)[0]:
                    for _ in conn.notifies(timeout=0):
                        _wake.set()
        except Exception:  # noqa: BLE001
            log.warning("listener disconnected; retrying", exc_info=True)
            _stop.wait(3)


def idle_seconds(conn, now: float, burst_until: float, idle_poll: int) -> float:
    """How long to sleep when the queue is empty: until the next delayed job, capped at idle_poll."""
    if now < burst_until:
        return 2.0
    row = conn.execute(
        "select extract(epoch from min(run_after) - now()) as due from jobs where status = 'queued'"
    ).fetchone()
    due = row["due"] if row else None
    if due is None:
        return float(idle_poll)
    return float(min(max(float(due), 1.0), idle_poll))


def _loop(n: int) -> None:
    global _burst_until
    idle_mode = settings.wake_port > 0
    conn = db.connect()
    while not _stop.is_set():
        try:
            if conn.closed:
                conn = db.connect()
            if run_one(conn):
                continue
            if n == 0:
                db.requeue_stale(conn)
            if not idle_mode:
                _wake.wait(2)
                _wake.clear()
                continue
            wait = idle_seconds(conn, time.time(), _burst_until, settings.idle_poll_seconds)
            if wait > 10:
                conn.close()  # lets the database pause while there's nothing to do
            if _wake.wait(wait):
                _wake.clear()
                _burst_until = time.time() + BURST_SECONDS
        except Exception:  # noqa: BLE001
            log.exception("worker loop error")
            _stop.wait(3)


class _WakeHandler(BaseHTTPRequestHandler):
    def do_POST(self) -> None:  # noqa: N802
        given = self.headers.get("X-Worker-Secret", "")
        if not settings.wake_secret or not hmac.compare_digest(given, settings.wake_secret):
            self.send_response(403)
            self.end_headers()
            return
        _wake.set()
        self.send_response(204)
        self.end_headers()

    def do_GET(self) -> None:  # noqa: N802
        # Health check for the host.
        self.send_response(200)
        self.end_headers()
        self.wfile.write(b"ok")

    def log_message(self, *args) -> None:
        pass


def _serve_wake() -> None:
    server = ThreadingHTTPServer(("0.0.0.0", settings.wake_port), _WakeHandler)
    log.info("listening for wake-ups on port %s", settings.wake_port)
    server.serve_forever()


def main() -> None:
    parser = argparse.ArgumentParser(description="SavieClip video worker")
    parser.add_argument("--once", action="store_true", help="process queued jobs, then exit")
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")

    if args.once:
        conn = db.connect()
        while run_one(conn):
            pass
        return

    log.info(
        "starting: %s threads, transcription=%s, picker=%s, storage=%s",
        settings.concurrency,
        settings.transcribe_provider,
        "claude" if settings.use_claude else "heuristic",
        settings.storage_driver,
    )
    schedule_checks(db.connect())
    signal.signal(signal.SIGTERM, lambda *_: _stop.set())
    signal.signal(signal.SIGINT, lambda *_: _stop.set())
    if settings.wake_port > 0:
        if not settings.wake_secret:
            raise SystemExit("Set WORKER_WAKE_SECRET when WORKER_WAKE_PORT is set.")
        threads = [threading.Thread(target=_serve_wake, daemon=True)]
    else:
        threads = [threading.Thread(target=_listen, daemon=True)]
    if settings.tunnel_metrics_url:
        threads.append(threading.Thread(target=watch_tunnel, args=(settings.tunnel_metrics_url, _stop), daemon=True))
    threads += [threading.Thread(target=_loop, args=(i,), daemon=True) for i in range(settings.concurrency)]
    for t in threads:
        t.start()
    _stop.wait()
    log.info("stopping")


if __name__ == "__main__":
    main()
