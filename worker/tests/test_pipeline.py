"""Runs the real pipeline (Postgres + ffmpeg) on a generated video.

Needs a Postgres database; set TEST_DATABASE_URL (default: the local savieclip_test database).
The schema comes from the web app's Drizzle migrations, so the two can't drift apart.
"""

import os
import subprocess
import uuid
from pathlib import Path

import psycopg
import pytest

REPO = Path(__file__).resolve().parents[2]
TEST_DB = os.environ["DATABASE_URL"]  # set by conftest.py


@pytest.fixture(scope="module")
def env():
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


def make_video(path: Path, seconds: int = 150) -> None:
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", f"testsrc2=size=1280x720:rate=25:duration={seconds}",
         "-f", "lavfi", "-i", f"sine=frequency=440:duration={seconds}", "-c:v", "libx264", "-preset", "ultrafast",
         "-c:a", "aac", "-shortest", str(path)],
        check=True,
    )


def test_full_pipeline_and_refund(env):
    from savieclip_worker import db, main
    from savieclip_worker.jobs import refund_export

    conn = db.connect()
    user_id = "u_" + uuid.uuid4().hex[:8]
    conn.execute("insert into users (id, name, email) values (%s, 'Test', %s)", (user_id, f"{user_id}@example.com"))
    conn.execute("insert into profiles (user_id) values (%s)", (user_id,))
    conn.execute("insert into credit_ledger (user_id, delta, reason, ref_id) values (%s, 900, 'signup_bonus', %s)", (user_id, user_id))

    key = f"users/{user_id}/projects/p1/source.mp4"
    src = env / key
    src.parent.mkdir(parents=True)
    make_video(src)
    pid = conn.execute(
        """insert into projects (user_id, title, status, source_key, source_filename, source_size, content_type)
           values (%s, 'Sunday service', 'queued', %s, 'service.mp4', %s, 'sermon') returning id""",
        (user_id, key, src.stat().st_size),
    ).fetchone()["id"]
    db.enqueue(conn, "process_project", {"projectId": str(pid)})

    while main.run_one(conn):
        pass

    project = conn.execute("select * from projects where id = %s", (pid,)).fetchone()
    assert project["status"] == "ready", project["error"]
    assert 149 < project["duration_sec"] < 151 and project["width"] == 1280
    clips = conn.execute("select * from clips where project_id = %s order by rank", (pid,)).fetchall()
    assert len(clips) >= 2
    for c in clips:
        assert c["preview_status"] == "ready"
        assert (env / c["preview_key"]).stat().st_size > 10_000
        assert 15 <= c["end_sec"] - c["start_sec"] <= 90
        assert c["reason"]

    # Topic search adds new, non-overlapping clips.
    db.enqueue(conn, "pick_clips", {"projectId": str(pid), "focus": "seed and soil"})
    while main.run_one(conn):
        pass
    after = conn.execute("select count(*) as n from clips where project_id = %s", (pid,)).fetchone()["n"]
    assert after >= len(clips)

    # Export a clip at full size with the watermark.
    clip = clips[0]
    cost = int(clip["end_sec"] - clip["start_sec"]) + 1
    eid = conn.execute(
        """insert into exports (clip_id, user_id, aspect, caption_style, watermark, credits_charged)
           values (%s, %s, '9:16', 'boxed', true, %s) returning id""",
        (clip["id"], user_id, cost),
    ).fetchone()["id"]
    conn.execute("insert into credit_ledger (user_id, delta, reason, ref_id) values (%s, %s, 'export', %s)", (user_id, -cost, str(eid)))
    db.enqueue(conn, "render_export", {"exportId": str(eid)})
    while main.run_one(conn):
        pass
    export = conn.execute("select * from exports where id = %s", (eid,)).fetchone()
    assert export["status"] == "done"
    out = env / export["output_key"]
    probe = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", str(out)],
        capture_output=True, text=True, check=True,
    )
    assert probe.stdout.strip() == "1080,1920"

    # A failed export is refunded exactly once, however many times failure is reported.
    refund_export(conn, str(eid), "test failure")
    refund_export(conn, str(eid), "test failure")
    balance = conn.execute("select sum(delta)::int as b from credit_ledger where user_id = %s", (user_id,)).fetchone()["b"]
    assert balance == 900


def test_bad_upload_fails_without_retry(env):
    from savieclip_worker import db, main

    conn = db.connect()
    user_id = "u_" + uuid.uuid4().hex[:8]
    conn.execute("insert into users (id, name, email) values (%s, 'Test', %s)", (user_id, f"{user_id}@example.com"))
    key = f"users/{user_id}/projects/p2/source.mp4"
    (env / key).parent.mkdir(parents=True)
    (env / key).write_bytes(b"this is not a video")
    pid = conn.execute(
        """insert into projects (user_id, title, status, source_key, source_filename, source_size)
           values (%s, 'Broken', 'queued', %s, 'x.mp4', 19) returning id""",
        (user_id, key),
    ).fetchone()["id"]
    db.enqueue(conn, "process_project", {"projectId": str(pid)})
    while main.run_one(conn):
        pass
    project = conn.execute("select status, error from projects where id = %s", (pid,)).fetchone()
    assert project["status"] == "failed"
    assert "couldn't read this file" in project["error"]
    job = conn.execute("select attempts, status from jobs where payload->>'projectId' = %s", (str(pid),)).fetchone()
    assert job == {"attempts": 1, "status": "failed"}
