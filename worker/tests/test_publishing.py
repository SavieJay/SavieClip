"""Publishing: the job's rules (versions, failure kinds, retries, no double posts) and account
health, run against Postgres with the test platform and a scripted adapter."""

import os
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

import psycopg
import pytest

REPO = Path(__file__).resolve().parents[2]
TEST_DB = os.environ["DATABASE_URL"]


@pytest.fixture(scope="module")
def storage_dir():
    try:
        admin = psycopg.connect(TEST_DB, autocommit=True)
    except psycopg.OperationalError:
        pytest.skip("test database not available")
    admin.execute("drop schema public cascade; create schema public;")
    for sql in sorted((REPO / "web" / "drizzle").glob("*.sql")):
        admin.execute(sql.read_text())
    admin.close()
    from savieclip_worker.config import settings

    return settings.storage_local_dir


@pytest.fixture
def world(storage_dir):
    """A user with a finished export and a connected test account."""
    from savieclip_worker import db
    from savieclip_worker.token_crypto import encrypt

    conn = db.connect()
    conn.execute("delete from jobs")
    uid = "u_" + uuid.uuid4().hex[:8]
    conn.execute("insert into users (id, name, email) values (%s, 'T', %s)", (uid, f"{uid}@example.com"))
    pid = conn.execute(
        """insert into projects (user_id, title, source_key, source_filename, source_size)
           values (%s, 'Sunday', 'x', 'x.mp4', 1) returning id""",
        (uid,),
    ).fetchone()["id"]
    cid = conn.execute(
        """insert into clips (project_id, rank, title, hook, payoff, reason, picker, start_sentence, end_sentence, start_sec, end_sec)
           values (%s, 1, 'Grace', 'h', 'p', 'r', 'heuristic', 0, 3, 0, 30) returning id""",
        (pid,),
    ).fetchone()["id"]
    key = f"users/{uid}/exports/e.mp4"
    (storage_dir / key).parent.mkdir(parents=True, exist_ok=True)
    (storage_dir / key).write_bytes(b"\x00" * 2048)
    eid = conn.execute(
        """insert into exports (clip_id, user_id, status, output_key, credits_charged) values (%s, %s, 'done', %s, 30)
           returning id""",
        (cid, uid, key),
    ).fetchone()["id"]
    aid = conn.execute(
        """insert into social_accounts (user_id, platform, external_id, name, access_token, token_expires_at)
           values (%s, 'test', %s, 'Test channel', %s, now() + interval '90 days') returning id""",
        (uid, uuid.uuid4().hex, encrypt("tok")),
    ).fetchone()["id"]
    yield {"conn": conn, "uid": uid, "export": eid, "account": aid}
    conn.close()


def schedule(w, caption="Grace that holds #sermon", version=0, minutes=0):
    from savieclip_worker import db

    conn = w["conn"]
    pid = conn.execute(
        """insert into posts (user_id, export_id, account_id, caption, scheduled_at, version)
           values (%s, %s, %s, %s, now() + make_interval(mins => %s), %s) returning id""",
        (w["uid"], w["export"], w["account"], caption, minutes, version),
    ).fetchone()["id"]
    db.enqueue(conn, "publish_post", {"postId": str(pid), "version": version}, delay_seconds=minutes * 60, max_attempts=3)
    return pid


def run_all(conn, force=True):
    """Runs everything queued, ignoring retry delays."""
    from savieclip_worker import main

    for _ in range(50):
        if force:
            conn.execute("update jobs set run_after = now() where status = 'queued'")
        if not main.run_one(conn):
            return


def post(w, pid):
    return w["conn"].execute("select * from posts where id = %s", (pid,)).fetchone()


def notes(w):
    return w["conn"].execute("select kind, title, body, link from notifications where user_id = %s order by created_at", (w["uid"],)).fetchall()


def test_token_crypto_round_trip_and_web_format():
    from savieclip_worker.token_crypto import decrypt, encrypt

    stored = encrypt("secret-token")
    assert stored.startswith("v1:") and "secret-token" not in stored
    assert decrypt(stored) == "secret-token"
    # Made by web/src/lib/token-crypto.ts with the dev key.
    assert decrypt("v1:AAECAwQFBgcICQoLF3LpkUAwsMxN9WqoLMVPyBStS4FW") == "hello"


def test_public_url_matches_web_signature(storage_dir):
    from urllib.parse import parse_qs, urlparse

    from savieclip_worker.storage import public_url, sign_local

    url = urlparse(public_url("users/u/exports/e.mp4"))
    q = {k: v[0] for k, v in parse_qs(url.query).items()}
    assert url.path == "/api/storage/file"
    assert q["sig"] == sign_local({"key": q["key"], "exp": q["exp"]})
    # Same HMAC as signLocal in the web app (computed there with the dev secret).
    assert sign_local({"exp": "1700000000", "key": "a/b.mp4"}) == "81ca63ab3cc7fa0246603ba9577768feb4dbf6c8cb47657c11b58297c431bb51"


def test_publishes_and_notifies(world):
    pid = schedule(world)
    run_all(world["conn"])
    p = post(world, pid)
    assert p["status"] == "published" and p["external_id"].startswith("test-") and p["published_at"]
    assert p["attempts"] == 1
    assert [n["kind"] for n in notes(world)] == ["post_published"]


def test_not_before_its_time(world):
    pid = schedule(world, minutes=60)
    run_all(world["conn"], force=False)
    assert post(world, pid)["status"] == "scheduled"


def test_rescheduled_post_ignores_old_job(world):
    pid = schedule(world)
    world["conn"].execute("update posts set version = 1 where id = %s", (pid,))
    run_all(world["conn"])
    assert post(world, pid)["status"] == "scheduled"  # the version-1 job will post it


def test_revoked_access_marks_account_and_warns(world):
    other = schedule(world, minutes=120)
    pid = schedule(world, caption="[fail-auth] hello")
    run_all(world["conn"], force=False)
    p = post(world, pid)
    assert p["status"] == "failed" and p["error_kind"] == "reconnect"
    acct = world["conn"].execute("select * from social_accounts where id = %s", (world["account"],)).fetchone()
    assert acct["status"] == "needs_reconnect" and "revoked" in acct["status_detail"]
    kinds = [n["kind"] for n in notes(world)]
    assert kinds == ["post_failed", "account_reconnect"]
    assert "1 scheduled post in the next 48 hours" in notes(world)[1]["body"]
    # Later posts on that account fail fast, with a clear reason, instead of trying.
    world["conn"].execute("update jobs set run_after = now()")
    run_all(world["conn"])
    assert post(world, other)["error_kind"] == "reconnect"


def test_rejected_is_not_retried(world):
    pid = schedule(world, caption="[fail-reject] hi")
    run_all(world["conn"])
    p = post(world, pid)
    assert p["status"] == "failed" and p["error_kind"] == "rejected" and p["attempts"] == 1
    assert "community rules" in p["error"]


def test_temporary_trouble_retries_then_explains(world):
    pid = schedule(world, caption="[fail-temp] hi")
    run_all(world["conn"])
    p = post(world, pid)
    assert p["attempts"] == 3  # max_attempts
    assert p["status"] == "failed" and p["error_kind"] == "temporary"
    assert "maintenance" in p["error"] and "retry" in p["error"]
    assert [n["kind"] for n in notes(world)] == ["post_failed"]


def test_temporary_then_success(world, monkeypatch):
    from savieclip_worker.publishing import ADAPTERS
    from savieclip_worker.publishing.base import Published, TemporaryError

    calls = []

    def flaky(account, p):
        calls.append(1)
        if len(calls) == 1:
            raise TemporaryError("busy")
        return Published("ok-1", "https://example.com/ok-1")

    monkeypatch.setattr(ADAPTERS["test"], "publish", flaky)
    pid = schedule(world)
    run_all(world["conn"])
    p = post(world, pid)
    assert p["status"] == "published" and p["external_url"] == "https://example.com/ok-1" and p["attempts"] == 2


def test_lost_upload_is_not_posted_twice(world):
    pid = schedule(world)
    # As if a worker died mid-upload and the job was requeued.
    world["conn"].execute("update posts set status = 'publishing' where id = %s", (pid,))
    run_all(world["conn"])
    p = post(world, pid)
    assert p["status"] == "failed" and "posted twice" in p["error"]


def test_caption_too_long_for_platform(world):
    pid = schedule(world, caption="x" * 2201)
    run_all(world["conn"])
    assert "allows 2200" in post(world, pid)["error"]


def test_refreshes_before_posting(world, monkeypatch):
    from savieclip_worker.publishing import ADAPTERS
    from savieclip_worker.publishing.base import Published, Tokens
    from savieclip_worker.token_crypto import decrypt

    adapter = ADAPTERS["test"]
    seen = []
    monkeypatch.setattr(adapter, "can_refresh", True)
    monkeypatch.setattr(adapter, "refresh", lambda a: Tokens("new-token", "new-refresh", datetime.now(timezone.utc) + timedelta(hours=1)))
    monkeypatch.setattr(adapter, "publish", lambda a, p: seen.append(a.access_token) or Published("x"))
    world["conn"].execute("update social_accounts set token_expires_at = now() + interval '1 minute' where id = %s", (world["account"],))
    schedule(world)
    run_all(world["conn"])
    assert seen == ["new-token"]
    acct = world["conn"].execute("select * from social_accounts where id = %s", (world["account"],)).fetchone()
    assert decrypt(acct["access_token"]) == "new-token" and decrypt(acct["refresh_token"]) == "new-refresh"


def test_health_check_warns_before_expiry_once(world):
    from savieclip_worker import db

    conn = world["conn"]
    conn.execute("update social_accounts set token_expires_at = now() + interval '3 days' where id = %s", (world["account"],))
    schedule(world, minutes=600)
    for _ in range(2):
        db.enqueue(conn, "check_accounts", {"accountId": str(world["account"])})
        run_all(conn, force=False)
    acct = conn.execute("select * from social_accounts where id = %s", (world["account"],)).fetchone()
    assert acct["status"] == "expiring" and acct["last_checked_at"]
    ns = notes(world)
    assert [n["kind"] for n in ns] == ["account_expiring"]  # warned once, not every check
    assert "1 post scheduled in the next 48 hours" in ns[0]["body"]


def test_health_check_notices_revoked_access(world):
    from savieclip_worker import db

    conn = world["conn"]
    conn.execute("""update social_accounts set meta = '{"revoked": "1"}' where id = %s""", (world["account"],))
    db.enqueue(conn, "check_accounts", {"accountId": str(world["account"])})
    run_all(conn, force=False)
    assert conn.execute("select status from social_accounts where id = %s", (world["account"],)).fetchone()["status"] == "needs_reconnect"


def test_periodic_check_keeps_exactly_one_queued(world):
    from savieclip_worker import main
    from savieclip_worker.publishing.jobs import schedule_checks

    conn = world["conn"]
    schedule_checks(conn)
    schedule_checks(conn)
    q = "select count(*) as n from jobs where type = 'check_accounts' and status = 'queued'"
    assert conn.execute(q).fetchone()["n"] == 1
    assert main.run_one(conn)  # runs the check, which queues the next one for later
    row = conn.execute("select run_after from jobs where type = 'check_accounts' and status = 'queued'").fetchone()
    assert row["run_after"] > datetime.now(timezone.utc) + timedelta(hours=5)


def test_tiktok_chunk_plan():
    from savieclip_worker.publishing.tiktok import CHUNK, chunk_plan

    assert chunk_plan(3_000_000) == (3_000_000, 1)
    assert chunk_plan(64 * 1024 * 1024) == (64 * 1024 * 1024, 1)
    size = 64 * 1024 * 1024 + 5
    assert chunk_plan(size) == (CHUNK, 6)  # last chunk carries the remainder (≤ 2 chunks' worth)


def test_meta_error_classes():
    import httpx

    from savieclip_worker.publishing.base import AuthError, RejectedError, TemporaryError
    from savieclip_worker.publishing.meta import check_response

    def res(code, body):
        return httpx.Response(code, json=body)

    with pytest.raises(AuthError):
        check_response(res(400, {"error": {"code": 190, "message": "expired"}}), "x")
    with pytest.raises(TemporaryError):
        check_response(res(400, {"error": {"code": 4, "message": "limit"}}), "x")
    with pytest.raises(RejectedError):
        check_response(res(400, {"error": {"code": 100, "message": "bad video"}}), "x")
    assert check_response(res(200, {"id": "1"}), "x") == {"id": "1"}


def test_idle_sleep_waits_for_next_due_job(world):
    from savieclip_worker.main import idle_seconds

    conn = world["conn"]
    now = 1_000_000.0
    # Nothing queued: sleep the whole idle interval.
    assert idle_seconds(conn, now, burst_until=0, idle_poll=3600) == 3600
    # Just woken: keep checking every couple of seconds.
    assert idle_seconds(conn, now, burst_until=now + 5, idle_poll=3600) == 2
    # A post due in 10 minutes: wake up for it, not an hour later.
    schedule(world, minutes=10)
    wait = idle_seconds(conn, now, burst_until=0, idle_poll=3600)
    assert 590 <= wait <= 600
    # Never longer than the idle interval.
    assert idle_seconds(conn, now, burst_until=0, idle_poll=60) == 60


def test_wake_endpoint_needs_the_secret(monkeypatch):
    import http.client
    import threading
    from http.server import ThreadingHTTPServer

    from savieclip_worker import main
    from savieclip_worker.config import settings

    monkeypatch.setattr(type(settings), "wake_secret", property(lambda self: "s3cret"), raising=False)
    server = ThreadingHTTPServer(("127.0.0.1", 0), main._WakeHandler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    port = server.server_address[1]

    def post(secret):
        c = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
        c.request("POST", "/", headers={"X-Worker-Secret": secret})
        return c.getresponse().status

    main._wake.clear()
    assert post("wrong") == 403 and not main._wake.is_set()
    assert post("s3cret") == 204 and main._wake.is_set()
    server.shutdown()
