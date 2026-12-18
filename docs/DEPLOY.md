# Deploying SavieClip

SavieClip runs as three free pieces plus storage:

| Piece | Where | Cost |
|---|---|---|
| Web app (Next.js in `web/`) | Netlify | Free plan |
| Database (Postgres) | Neon | Free plan: 100 compute-hours a month, 0.5–1 GB |
| Video worker (Python + FFmpeg in `worker/`) | Any always-on Linux machine with Docker; Oracle Cloud's Always Free VM is the free option | Free |
| Video files | Any S3-compatible bucket (Cloudflare R2, Backblaze B2, ...) | Free tiers exist; R2 asks for a card |

The worker can't run on Netlify: rendering a clip takes minutes, and Netlify functions stop after seconds.

## 1. Database (Neon)

1. Create a project in a Neon organisation of your own. An organisation created through Vercel can't be used: Neon only lets Vercel create projects in it.
2. Copy two connection strings from **Connect**:
   - **Pooled** (the host has `-pooler` in it): this is `DATABASE_URL` on Netlify.
   - **Direct** (untick "Connection pooling"): this is `MIGRATION_DATABASE_URL` on Netlify and `DATABASE_URL` on the worker. Both need a direct connection: the migrations use a lock that a pooled connection can't hold.

Free-plan note: Neon bills compute only while the database is awake, and it pauses after 5 idle minutes. The worker is built for this. In production it sleeps between jobs, closes its connections, and wakes only when the web app pings it, when a scheduled post is due, or once an hour. An idle month uses a small part of the 100 hours.

## 2. Web app (Netlify)

`netlify.toml` builds `web/`. Link the site to this GitHub repository, then set these environment variables on the site:

| Variable | Value |
|---|---|
| `DATABASE_URL` | Neon pooled connection string |
| `MIGRATION_DATABASE_URL` | Neon direct connection string |
| `MIGRATE_ON_START` | `true`: the app applies new migrations when it starts (`web/src/instrumentation.ts`) |
| `BETTER_AUTH_URL` | The site's address, e.g. `https://savieclip.netlify.app` |
| `BETTER_AUTH_SECRET`, `STORAGE_SIGNING_SECRET`, `TOKEN_ENCRYPTION_KEY`, `WORKER_WAKE_SECRET` | Long random strings (`openssl rand -hex 32`). The last three must match the worker. |
| `STORAGE_DRIVER`, `S3_*` | See step 3 |
| `WORKER_WAKE_URL` | See step 4 |
| Payments and social keys | As in `.env.example`, when you have them |

Until a bucket is configured, the site works for everything except uploads, which say they open soon.

Never set `BILLING_FAKE`, `SOCIAL_FAKE` or `ALLOW_TEST_MODES_IN_PRODUCTION` on Netlify.

## 3. Video storage

Create a bucket and an access key, and set on both Netlify and the worker:

```
STORAGE_DRIVER=s3
S3_BUCKET=savieclip
S3_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com
S3_REGION=auto
S3_ACCESS_KEY_ID=...
S3_SECRET_ACCESS_KEY=...
```

Browsers upload straight to the bucket, so its CORS rules must allow your site:

```json
[{ "AllowedOrigins": ["https://savieclip.netlify.app"], "AllowedMethods": ["GET", "PUT", "HEAD"],
   "AllowedHeaders": ["*"], "ExposeHeaders": ["ETag"], "MaxAgeSeconds": 3600 }]
```

## 4. Worker

Each push that changes `worker/` builds the image for x86 and ARM and publishes it as `ghcr.io/saviejay/savieclip-worker` (`.github/workflows/worker-image.yml`). After the first build, open the package on GitHub (your profile → Packages → savieclip-worker → Package settings) and set it to **Public**, so servers can pull it without a login. The repository is already public.

**On Render (free, no card):**

1. Sign up at render.com, then **New → Web Service → Existing image**: `ghcr.io/saviejay/savieclip-worker:latest`.
2. Instance type **Free**. Under **Environment**, use **Add from .env** and paste the `worker.env` values (from `deploy/worker-cloud-init.yaml`).
3. Set the service's address (`https://<name>.onrender.com/`) as `WORKER_WAKE_URL` on Netlify.

Free instances sleep after 15 minutes without requests; `web/netlify/functions/worker-keepalive.mts` pings the worker every 14 minutes so it stays up. The free plan has a small share of a CPU, so a clip can take several minutes to render.

**On your own computer (free, no card):**

1. Install Docker Desktop and leave it set to start when you sign in.
2. Put `deploy/home/docker-compose.yml` and a `worker.env` file (the values from the `worker.env` block in `deploy/worker-cloud-init.yaml`) in one folder.
3. In that folder, run `docker compose up -d`.
4. Leave `WORKER_WAKE_URL` unset on Netlify. A free Cloudflare tunnel gives the worker a new address on each start; the worker saves it in the `app_settings` table and the web app reads it from there.

Clips are only made while the computer is on and online; jobs queued meanwhile run when it's back.

**On Hugging Face Spaces (needs a PRO subscription):**

1. Create a Hugging Face account, then a new **Space**: SDK **Docker**, hardware **CPU basic**. Hugging Face only hosts Docker Spaces for PRO accounts, even on free hardware.
2. Add the two files in `deploy/huggingface/` to the Space (`app_port: 8080` in its README points Hugging Face at the worker).
3. Under the Space's **Settings → Variables and secrets**, add every value from the `worker.env` block in `deploy/worker-cloud-init.yaml` as a secret.
4. Set `https://<user>-<space>.hf.space/` as `WORKER_WAKE_URL` on Netlify. `web/netlify/functions/worker-keepalive.mts` pings it every 6 hours, because free Spaces sleep after 48 hours without requests.

The Space builds from the worker image when it starts. To pick up a newer image, use **Settings → Factory rebuild**.

**On Oracle Cloud (free, asks for a card):**

1. Sign up for Oracle Cloud's Free Tier. It asks for a card to check identity; Always Free resources aren't charged.
2. Create a compute instance: image **Ubuntu 24.04**, shape **VM.Standard.A1.Flex** (Ampere, Always Free eligible; 2 OCPUs and 12 GB is plenty).
3. Under **Advanced options → Initialization script**, paste `deploy/worker-cloud-init.yaml` with its values filled in.
4. In the instance's subnet security list, allow incoming TCP 80 and 443.
5. A few minutes after it boots, SSH in and run `sudo cat /etc/savieclip/wake-url.txt`. Set that address as `WORKER_WAKE_URL` on Netlify.

Oracle may reclaim an Always Free VM that stays almost idle for 7 days. Upgrading the account to Pay As You Go stops that, and Always Free resources stay free.

**On any other machine:** install Docker, then:

```
docker run -d --restart always --name savieclip-worker --env-file worker.env -p 8080:8080 ghcr.io/saviejay/savieclip-worker:latest
```

Put HTTPS in front of port 8080 (the cloud-init file shows how with Caddy) and set that address as `WORKER_WAKE_URL`.

Worker variables are listed in `deploy/worker-cloud-init.yaml`. Leaving `WORKER_WAKE_PORT` unset makes the worker use Postgres `LISTEN` instead, which keeps the database awake: fine on a paid database, not on Neon's free plan.

## 5. Check it

- `https://<site>/` loads, and signing up works (that proves the database and migrations).
- With a bucket set, uploading a short video produces clips within a few minutes (that proves storage, the wake address and the worker).
- `docker logs savieclip-worker` on the server shows each job.
