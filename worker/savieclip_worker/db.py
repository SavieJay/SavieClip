"""Postgres access: the job queue and the handful of queries the worker needs."""

from __future__ import annotations

import json
from contextlib import contextmanager
from typing import Any, Iterator

import psycopg
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

from .config import settings

# A running job that has not sent a heartbeat for this long is assumed dead and re-queued.
STALE_AFTER = "15 minutes"


def connect() -> psycopg.Connection:
    url = settings.database_url
    if not url.startswith(("postgres://", "postgresql://")) or any(c.isspace() for c in url):
        # Don't echo the value: it holds the database password.
        raise SystemExit(
            "DATABASE_URL isn't a single-line postgresql://... address. Re-enter it on your host "
            "with no quotes, spaces or line breaks (it is the Neon direct connection string)."
        )
    return psycopg.connect(url, autocommit=True, row_factory=dict_row)


@contextmanager
def transaction(conn: psycopg.Connection) -> Iterator[psycopg.Connection]:
    with conn.transaction():
        yield conn


def claim_job(conn: psycopg.Connection) -> dict[str, Any] | None:
    return conn.execute(
        """
        update jobs set status = 'running', locked_at = now(), attempts = attempts + 1, updated_at = now()
        where id = (
            select id from jobs
            where status = 'queued' and run_after <= now()
            order by id
            for update skip locked
            limit 1
        )
        returning *
        """
    ).fetchone()


def requeue_stale(conn: psycopg.Connection) -> int:
    cur = conn.execute(
        f"""
        update jobs set status = 'queued', locked_at = null, updated_at = now()
        where status = 'running' and locked_at < now() - interval '{STALE_AFTER}'
        """
    )
    return cur.rowcount


def heartbeat(conn: psycopg.Connection, job_id: int, progress: float | None = None) -> None:
    conn.execute(
        "update jobs set locked_at = now(), progress = coalesce(%s, progress), updated_at = now() where id = %s",
        (progress, job_id),
    )


def finish_job(conn: psycopg.Connection, job_id: int) -> None:
    conn.execute("update jobs set status = 'done', progress = 1, error = null, updated_at = now() where id = %s", (job_id,))


def fail_job(conn: psycopg.Connection, job: dict[str, Any], error: str, retry: bool) -> bool:
    """Records a failure. Returns True if the job will be retried, False if it has failed for good."""
    if retry and job["attempts"] < job["max_attempts"]:
        backoff = 30 * (2 ** (job["attempts"] - 1))
        conn.execute(
            f"""update jobs set status = 'queued', locked_at = null, error = %s,
                run_after = now() + interval '{int(backoff)} seconds', updated_at = now() where id = %s""",
            (error[:2000], job["id"]),
        )
        return True
    conn.execute(
        "update jobs set status = 'failed', locked_at = null, error = %s, updated_at = now() where id = %s",
        (error[:2000], job["id"]),
    )
    return False


def enqueue(
    conn: psycopg.Connection, job_type: str, payload: dict[str, Any], delay_seconds: int = 0, max_attempts: int = 3
) -> int:
    row = conn.execute(
        """insert into jobs (type, payload, run_after, max_attempts)
           values (%s, %s, now() + make_interval(secs => %s), %s) returning id""",
        (job_type, Jsonb(payload), delay_seconds, max_attempts),
    ).fetchone()
    conn.execute("select pg_notify('jobs', %s)", (job_type,))
    return row["id"]


def to_json(value: Any) -> Jsonb:
    return Jsonb(json.loads(json.dumps(value)))
