// Free hosts put an unused worker to sleep (Hugging Face Spaces after 48 hours without requests),
// and a sleeping worker would miss scheduled posts. A GET every 6 hours keeps it up. GET is only the
// health check: it doesn't touch the database, so Neon can still pause.
export default async () => {
  const url = process.env.WORKER_WAKE_URL;
  if (!url) return new Response("no worker", { status: 200 });
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
    return new Response(`worker ${res.status}`);
  } catch {
    return new Response("worker unreachable");
  }
};

export const config = { schedule: "17 */6 * * *" };
