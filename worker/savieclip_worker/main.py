"""Worker entry point: claims jobs from Postgres and runs them.

Run with `savieclip-worker` (or `python -m savieclip_worker.main`).
Use `--once` to process whatever is queued and exit (handy for tests).
"""

from __future__ import annotations

import argparse
import logging
import select
import signal
import threading
import traceback

from . import db
from .config import settings
from .errors import UserFacingError
from .jobs import HANDLERS, Context, on_final_failure
from .publishing.jobs import schedule_checks

log = logging.getLogger("savieclip.worker")
_stop = threading.Event()
_wake = threading.Event()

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


def _loop(n: int) -> None:
    conn = db.connect()
    while not _stop.is_set():
        try:
            if conn.closed:
                conn = db.connect()
            if not run_one(conn):
                if n == 0:
                    db.requeue_stale(conn)
                _wake.wait(2)
                _wake.clear()
        except Exception:  # noqa: BLE001
            log.exception("worker loop error")
            _stop.wait(3)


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
    threads = [threading.Thread(target=_listen, daemon=True)]
    threads += [threading.Thread(target=_loop, args=(i,), daemon=True) for i in range(settings.concurrency)]
    for t in threads:
        t.start()
    _stop.wait()
    log.info("stopping")


if __name__ == "__main__":
    main()
