// End-to-end smoke test of the core loop in a real browser, against a running app and worker.
// Usage: node scripts/e2e-smoke.mjs path/to/test-video.mp4 [output-dir]
// Make a test video with:
//   ffmpeg -f lavfi -i testsrc2=size=1280x720:duration=200 -f lavfi -i sine=duration=200 -shortest test.mp4
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const VIDEO = process.argv[2];
const OUT = process.argv[3] ?? ".data/e2e";
if (!VIDEO) throw new Error("Pass a test video path.");
(await import("node:fs")).mkdirSync(OUT, { recursive: true });
const email = `test${Date.now()}@example.com`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1360, height: 900 }, deviceScaleFactor: 1 });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
const step = (s) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${s}`);

await page.goto(BASE);
await page.screenshot({ path: `${OUT}/01-landing.png`, fullPage: true });
step("landing ok");

await page.goto(`${BASE}/signup`);
await page.fill("#name", "Grace Chapel Media");
await page.fill("#email", email);
await page.fill("#password", "correct-horse-1");
await page.click("button:has-text('Create account')");
await page.waitForURL("**/dashboard");
step("signed up: " + (await page.textContent("header")).replace(/\s+/g, " "));

await page.setInputFiles("[data-testid=file-input]", VIDEO);
await page.fill("#title", "Sunday Service 14 Dec");
await page.screenshot({ path: `${OUT}/02-dashboard.png`, fullPage: true });
await page.click("button:has-text('Upload and find clips')");
await page.waitForURL("**/projects/**", { timeout: 300_000 });
step("uploaded → " + page.url());

await page.waitForSelector("[data-testid=clip-card]", { timeout: 300_000 });
await page.waitForFunction(() => document.querySelectorAll("[data-testid=clip-card] video").length === document.querySelectorAll("[data-testid=clip-card]").length, null, { timeout: 300_000 });
const count = await page.locator("[data-testid=clip-card]").count();
step(`clips ready: ${count}`);
await page.screenshot({ path: `${OUT}/03-project.png`, fullPage: true });

// Trim: add the sentence after to the first clip, and check the times change.
const first = page.locator("[data-testid=clip-card]").first();
const before = await first.locator("p.text-xs").first().textContent();
await first.locator("button:has-text('+ Sentence after')").click();
await page.waitForFunction((b) => document.querySelector("[data-testid=clip-card] p.text-xs")?.textContent !== b, before, { timeout: 30_000 });
step(`trimmed: ${before} → ${await first.locator("p.text-xs").first().textContent()}`);

// Topic search.
await page.fill("input[placeholder^='Find a clip about']", "seed and soil");
await page.click("button:has-text('Find clips')");
await page.waitForFunction(() => /^(Found|No) /.test(document.body.innerText.match(/(Found|No) [^\n]*seed and soil[^\n]*/)?.[0] ?? ""), null, { timeout: 120_000 });
step("search: " + (await page.locator("text=/(Found|No) .*seed and soil/").first().textContent()));

// Export the first clip, square with clean captions.
await page.waitForFunction(() => !document.querySelector("[data-testid=clip-card]")?.textContent?.includes("Making a preview"), null, { timeout: 120_000 });
await first.locator("button:has-text('Export')").first().click();
await first.locator("button:has-text('Square 1:1')").click();
await first.locator("button:has-text('Clean')").click();
await page.screenshot({ path: `${OUT}/04-export-panel.png` });
await first.locator("button:has-text('Export 1080p')").click();
await first.locator("a:has-text('Download')").waitFor({ timeout: 300_000 });
step("export done; header: " + (await page.textContent("header")).replace(/\s+/g, " "));
const [download] = await Promise.all([page.waitForEvent("download"), first.locator("a:has-text('Download')").click()]);
const file = `${OUT}/downloaded.mp4`;
await download.saveAs(file);
step("downloaded " + download.suggestedFilename());
await page.screenshot({ path: `${OUT}/05-after-export.png`, fullPage: true });

await page.goto(`${BASE}/pricing`);
await page.screenshot({ path: `${OUT}/06-pricing.png`, fullPage: true });
await page.click("button[role=radio]:has-text('Naira')");
step("pricing naira: " + (await page.locator(".font-display.text-4xl").allTextContents()).join(" | "));

await page.goto(`${BASE}/settings`);
await page.fill("textarea", "Pastor Adeyemi Olatunji\nGrace Chapel\n\nAbeg");
await page.selectOption("#currency", "NGN");
await page.click("button:has-text('Save settings')");
await page.waitForSelector("text=Saved.");
step("settings saved");

// Another user must not see this project.
const projectUrl = (await page.goto(`${BASE}/dashboard`), await page.locator("a[href^='/projects/']").first().getAttribute("href"));
const other = await browser.newPage();
await other.goto(`${BASE}/signup`);
await other.fill("#name", "Someone Else");
await other.fill("#email", `other${Date.now()}@example.com`);
await other.fill("#password", "another-pass-2");
await other.click("button:has-text('Create account')");
await other.waitForURL("**/dashboard");
const res = await other.goto(`${BASE}${projectUrl}`);
const api = await other.request.get(`${BASE}/api${projectUrl}`);
step(`other user: page ${res.status()}, api ${api.status()}`);

console.log("console errors:", errors.length ? errors : "none");
await browser.close();
