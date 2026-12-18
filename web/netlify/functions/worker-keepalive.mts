// Free hosts put an idle worker to sleep (Render's free plan after 15 minutes without requests), and
// a sleeping worker would miss scheduled posts and start slowly. A GET every 14 minutes keeps it up
// (about 720 hours a month, inside Render's 750 free hours). GET is only the health check: it doesn't
// touch the database, so Neon can still pause.
export default async () => {
  const url = process.env.WORKER_WAKE_URL;
  if (!url) return new Response("no worker");
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
    return new Response(`worker ${res.status}`);
  } catch {
    return new Response("worker unreachable");
  }
};

export const config = { schedule: "*/14 * * * *" };
