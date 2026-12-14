// End-to-end smoke test of the core loop in a real browser, against a running app and worker.
// Usage: node scripts/e2e-smoke.mjs path/to/test-video.mp4 [output-dir]
// Make a test video with a face walking across the frame (the fixture is public domain):
//   ffmpeg -f lavfi -i color=c=0x6a7f8f:s=1280x720:r=25:d=200 -loop 1 -i worker/tests/fixtures/face.jpg \
//     -f lavfi -i sine=duration=200 -filter_complex "[1:v]scale=-1:230[f];[0:v][f]overlay=x='40+(W-w-80)*(0.5+0.5*sin(t/6))':y=140" \
//     -t 200 -c:v libx264 -preset veryfast -pix_fmt yuv420p -c:a aac test.mp4
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
const { chromium, devices } = createRequire(import.meta.url)("playwright");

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
const projectUrlFromPage = page.url();

await page.waitForSelector("[data-testid=clip-card]", { timeout: 300_000 });
await page.waitForFunction(() => document.querySelectorAll("[data-testid=clip-card] video").length === document.querySelectorAll("[data-testid=clip-card]").length, null, { timeout: 300_000 });
const count = await page.locator("[data-testid=clip-card]").count();
step(`clips ready: ${count}`);
await page.screenshot({ path: `${OUT}/03-project.png`, fullPage: true });

// Trim: add the sentence after to the first clip, and check the times change.
const first = page.locator("[data-testid=clip-card]").first();
const before = await first.getByTestId("clip-range").textContent();
await first.locator("button:has-text('+ Sentence after')").click();
await page.waitForFunction((b) => document.querySelector("[data-testid=clip-card] [data-testid=clip-range]")?.textContent !== b, before, { timeout: 30_000 });
step(`trimmed: ${before} → ${await first.getByTestId("clip-range").textContent()}`);

// Topic search.
await page.fill("input[placeholder^='Find a clip about']", "seed and soil");
await page.click("[data-testid=topic-search]");
await page.waitForFunction(() => /^(Found|No) /.test(document.body.innerText.match(/(Found|No) [^\n]*seed and soil[^\n]*/)?.[0] ?? ""), null, { timeout: 120_000 });
step("search: " + (await page.locator("text=/(Found|No) .*seed and soil/").first().textContent()));

const previewsReady = () =>
  page.waitForFunction(() => ![...document.querySelectorAll("[data-testid=clip-card]")].some((c) => c.textContent.includes("Making a preview")), null, { timeout: 180_000 });

// Brand kit: logo, font, colours and an end card.
const logo = `${OUT}/logo.png`;
execFileSync("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", "color=c=0xf2542d:s=240x96", "-vf",
  "drawtext=text='GRACE':fontcolor=white:fontsize=56:x=(w-tw)/2:y=(h-th)/2", "-frames:v", "1", logo]);
await page.goto(`${BASE}/brand`);
await page.setInputFiles("input[type=file]", logo);
await page.waitForSelector("text=Logo saved.");
await page.selectOption("#font", "anton");
await page.selectOption("#lpos", "top-right");
await page.check("text=Use my brand colours");
await page.fill("#end", "Join us Sundays 9am · @gracechapel");
await page.screenshot({ path: `${OUT}/04a-brand.png`, fullPage: true });
await page.click("button:has-text('Save brand kit')");
await page.waitForSelector("text=/Saved\\. Your recent clips/");
step("brand kit saved");

await page.goto(projectUrlFromPage);
await previewsReady();
const card = page.locator("[data-testid=clip-card]").first();
const thumbs = await card.locator("[data-testid=framing] img").count();
step(`framing: ${thumbs} people found in clip 1`);
await card.locator("[data-testid=framing] button:has-text('Whole frame')").click();
await page.waitForFunction(() => document.querySelector("[data-testid=clip-card]")?.textContent?.includes("Making a preview"), null, { timeout: 10_000 }).catch(() => {});
await previewsReady();
await page.screenshot({ path: `${OUT}/04b-whole-frame.png`, fullPage: true });
await card.locator("[data-testid=framing] button[aria-label='Keep person 1 in frame']").click().catch(() => step("no person thumbnail to choose"));
await previewsReady();
step("framing chosen");

// Fix a caption once; every clip with that sentence updates.
await card.locator("button:has-text('Fix captions')").click();
const box = card.locator("[data-testid=caption-editor] textarea").first();
const original = await box.inputValue();
await box.fill(original.replace(/^\S+/, "Pastor Adéyemi:"));
await card.locator("[data-testid=caption-editor] button:has-text('Save fix')").click();
await page.waitForSelector("text=/Captions fixed in/");
step("caption fix: " + (await page.locator("text=/Captions fixed in/").textContent()));
await previewsReady();
await card.locator("button:has-text('Read what')").click();
step("clip text now starts: " + (await card.locator(".bg-paper p.my-1").textContent()).slice(0, 40));

// Export the first clip, square with clean captions.
await previewsReady();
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

// Publishing (needs SOCIAL_FAKE=true on the server: the "Test channel" platform).
const projectPage = page.url();
const connectTest = async () => {
  await page.goto(`${BASE}/accounts`);
  await page.click("a:has-text('Test channel')");
  await page.waitForSelector("text=/Connected 1 account/");
};
for (let i = 0; i < 3; i++) await connectTest();
step("accounts: " + (await page.locator("article p.font-semibold").allTextContents()).join(" | "));
const openPost = async () => {
  await page.goto(projectPage);
  await first.locator("button:has-text('Post')").click();
  await page.waitForSelector("[role=dialog]");
};
const dialog = page.locator("[role=dialog]");
const accountBoxes = dialog.locator("input[type=checkbox]");

// 1) Post now to the first account.
await openPost();
await accountBoxes.nth(0).check();
await dialog.locator("#caption").fill("Grace that holds you on the hard days. #sermon #gracechapel");
await dialog.locator("label").filter({ hasText: /^\s*Now\s*$/ }).click();
await page.screenshot({ path: `${OUT}/10-schedule-dialog.png` });
await dialog.locator("button:has-text('Post now')").click();
await page.waitForSelector("text=/Posting to 1 account now/");
step("post now: toast shown");

// 2) Schedule for later on the second account, then move it to now with a caption the platform refuses.
await openPost();
step("dialog shows: " + (await dialog.locator("label").allTextContents()).filter((t) => t.includes("Test channel")).join(" | "));
await accountBoxes.nth(1).check();
await dialog.locator("#caption").fill("Fresh mercy every morning [fail-reject]");
await dialog.locator("button:has-text('Schedule')").click();
await page.waitForSelector("text=/Scheduled for/");
step("scheduled: " + (await page.getByTestId("toast").textContent()));

await page.goto(`${BASE}/calendar`);
await page.waitForSelector("text=Posted", { timeout: 60_000 });
await page.screenshot({ path: `${OUT}/11-calendar.png`, fullPage: true });
step("calendar: " + (await page.locator("article").allTextContents()).map((t) => t.slice(0, 90)).join(" || "));
const later = page.locator("article", { hasText: "Fresh mercy" });
await later.locator("button:has-text('Edit')").click();
const pad = (n) => String(n).padStart(2, "0");
const d = new Date();
await later.locator("input[type=datetime-local]").fill(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`);
await later.locator("button:has-text('Save')").click();
await page.waitForSelector("text=Didn't post", { timeout: 60_000 });
step("refused post: " + (await page.locator("article", { hasText: "Fresh mercy" }).locator("p[role=alert]").textContent()));
await page.screenshot({ path: `${OUT}/12-calendar-failed.png`, fullPage: true });
const failedCard = page.locator("article", { hasText: "Fresh mercy" });
await failedCard.locator("button:has-text('Edit')").click();
await failedCard.locator("textarea").fill("Fresh mercy every morning. #sermon");
await failedCard.locator("button:has-text('Save')").click();
await page.waitForFunction(() => !document.body.textContent.includes("Didn't post"), null, { timeout: 60_000 });
await page.waitForFunction(() => document.querySelectorAll("article").length && [...document.querySelectorAll("article")].every((a) => a.textContent.includes("Posted")), null, { timeout: 60_000 });
step("after fixing caption: " + (await page.locator("article").allTextContents()).map((t) => t.slice(0, 60)).join(" || "));

// 3) Access revoked on the third account: the post fails and the account asks to be reconnected.
await openPost();
await accountBoxes.nth(2).check();
await dialog.locator("#caption").fill("Hold on [fail-auth]");
await dialog.locator("label").filter({ hasText: /^\s*Now\s*$/ }).click();
await dialog.locator("button:has-text('Post now')").click();
await page.waitForSelector("text=/Posting to 1 account now/");
await page.goto(`${BASE}/calendar`);
await page.waitForSelector("text=Didn't post", { timeout: 60_000 });
step("revoked: " + (await page.locator("article", { hasText: "Hold on" }).locator("p[role=alert]").textContent()));
await page.goto(`${BASE}/accounts`);
await page.screenshot({ path: `${OUT}/13-accounts.png`, fullPage: true });
step("accounts: " + (await page.locator("article").allTextContents()).map((t) => t.replace(/\s+/g, " ").slice(0, 110)).join(" || "));
await openPost();
step("broken account in dialog: " + (await dialog.locator("label", { has: page.locator("input:disabled") }).allTextContents()).join(" | "));
await dialog.locator("button:has-text('Close')").click();

step("header: " + (await page.textContent("header")).replace(/\s+/g, " "));
await page.goto(`${BASE}/notifications`);
step("notifications: " + (await page.locator("li").allTextContents()).map((t) => t.slice(0, 70)).join(" || "));
await page.screenshot({ path: `${OUT}/14-notifications.png`, fullPage: true });

// 4) Send to phone: the link opens without signing in, on a phone-sized screen.
await page.goto(`${BASE}/calendar`);
await page.locator("article").first().locator("button:has-text('Send to phone')").click();
await page.waitForSelector("[aria-label='QR code'] svg");
const linkRes = await page.request.post(`${BASE}/api/exports/${await page.locator("article").first().getAttribute("data-export")}/phone`);
const { url: phoneUrl } = await linkRes.json();
const phoneCtx = await browser.newContext({ ...devices["Pixel 7"] });
const phone = await phoneCtx.newPage();
await phone.goto(phoneUrl);
await phone.waitForSelector("video");
const vidOk = await phone.evaluate(() => new Promise((r) => { const v = document.querySelector("video"); v.readyState >= 1 ? r(v.duration) : (v.onloadedmetadata = () => r(v.duration)); v.onerror = () => r("error"); }));
step(`phone page: ${await phone.textContent("h1")} · video ${vidOk}s · caption: ${(await phone.locator(".card p").textContent()).slice(0, 40)}`);
await phone.screenshot({ path: `${OUT}/15-phone.png`, fullPage: true });
const expired = await phone.goto(`${BASE}/p/${phoneUrl.split("/p/")[1].slice(0, -3)}xyz`);
step(`tampered phone link: ${expired.status()} ${await phone.textContent("h1")}`);
await phoneCtx.close();

await page.goto(`${BASE}/pricing`);
await page.screenshot({ path: `${OUT}/06-pricing.png`, fullPage: true });
await page.click("button[role=radio]:has-text('Naira')");
step("pricing naira: " + (await page.locator(".font-display.text-4xl").allTextContents()).join(" | "));

await page.goto(`${BASE}/settings`);
await page.fill("textarea", (await page.inputValue("textarea")) + "\nPastor Adeyemi Olatunji\nGrace Chapel\n\nAbeg");
await page.selectOption("#currency", "NGN");
step("word list before saving: " + JSON.stringify(await page.inputValue("textarea")));
await page.click("button:has-text('Save settings')");
await page.waitForSelector("text=Saved.");
step("settings saved");

// Billing (needs BILLING_FAKE=true on the server: payments are simulated).
const minutesLeft = async () => {
  await page.goto(`${BASE}/billing`);
  return Number(await page.textContent("[data-testid=minutes-left]"));
};
const startMinutes = await minutesLeft();
await page.goto(`${BASE}/pricing`);
await page.click("button[role=radio]:has-text('Naira')");
await page.screenshot({ path: `${OUT}/07-pricing-signed-in.png`, fullPage: true });
await page.locator("[data-testid=plan-creator] button:has-text('Pay monthly by card')").click();
await page.waitForURL("**/billing/fake-checkout**");
await page.click("button:has-text('Pay')");
await page.waitForSelector("text=Payment received");
step("paid: " + (await page.textContent("[data-testid=payment-result]")) + " / " + (await page.locator("main p").first().textContent()));
await page.reload(); // the return page must not grant twice
const afterUpgrade = await minutesLeft();
step(`plan: ${await page.textContent("[data-testid=current-plan]")}, minutes ${startMinutes} → ${afterUpgrade}`);
step("renewal: " + (await page.textContent("[data-testid=renewal]")));

await page.click("button:has-text('Simulate renewal')");
await page.waitForFunction((m) => Number(document.querySelector("[data-testid=minutes-left]")?.textContent) > m, afterUpgrade);
step(`after renewal: ${await page.textContent("[data-testid=minutes-left]")} minutes`);

await page.click("button:has-text('Cancel plan')");
await page.waitForSelector("text=/Cancelled\\. Your plan stays on until/");
step("cancelled: " + (await page.textContent("[data-testid=renewal]")) + " | plan still: " + (await page.textContent("[data-testid=current-plan]")));
await page.screenshot({ path: `${OUT}/08-billing-cancelled.png`, fullPage: true });
await page.click("button:has-text('Resume')");
await page.waitForSelector("text=/Renews on/");
step("resumed: " + (await page.textContent("[data-testid=renewal]")));

await page.goto(`${BASE}/pricing`);
await page.click("button[role=radio]:has-text('Dollars')");
await page.locator("[data-testid=pack-m60] button:has-text('Buy')").click();
await page.waitForURL("**/billing/fake-checkout**");
await page.click("button:has-text('Decline')");
await page.waitForSelector("text=didn't go through");
step("declined pack: " + (await page.textContent("[data-testid=payment-result]")));
await page.goto(`${BASE}/pricing`);
await page.click("button[role=radio]:has-text('Dollars')");
await page.locator("[data-testid=pack-m60] button:has-text('Buy')").click();
await page.waitForURL("**/billing/fake-checkout**");
await page.click("button:has-text('Pay')");
await page.waitForSelector("text=Payment received");
const afterPack = await minutesLeft();
step(`pack: minutes now ${afterPack}`);
await page.screenshot({ path: `${OUT}/09-billing.png`, fullPage: true });
step("ledger: " + (await page.locator("[data-testid=ledger] li").allTextContents()).slice(0, 6).join(" | "));

// Stage 5: chapters, on a longer service so it splits into more than one.
const longVideo = `${OUT}/long-service.mp4`;
execFileSync("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", "color=c=0x223344:s=320x180:r=10:d=1020",
  "-f", "lavfi", "-i", "sine=frequency=220:duration=1020", "-shortest", "-c:v", "libx264", "-preset", "ultrafast",
  "-c:a", "aac", longVideo]);
await page.goto(`${BASE}/dashboard`);
await page.setInputFiles("[data-testid=file-input]", longVideo);
await page.fill("#title", "Long service");
await page.click("button:has-text('Upload and find clips')");
await page.waitForURL("**/projects/**", { timeout: 300_000 });
await page.waitForSelector("[data-testid=chapters] li", { timeout: 600_000 });
const chapterItems = page.locator("[data-testid=chapters] li");
step(`chapters: ${await chapterItems.count()}: ` + (await chapterItems.allTextContents()).map((t) => t.slice(0, 60)).join(" | "));
await chapterItems.nth(1).locator("button").first().click();
step(`chapter 2 selected: ${await page.locator("[data-testid=clip-card]").count()} clips shown`);
await page.click("button:has-text('Find clips here')");
await page.waitForSelector('text=/(Found|No) .* in "/', { timeout: 300_000 });
step("chapter search: " + (await page.locator('text=/(Found|No) .* in "/').first().textContent()));
await page.screenshot({ path: `${OUT}/10-chapters.png`, fullPage: false });

// Scripture cards and approval, back on the first service.
await page.goto(projectPage);

await page.fill("#topic", "harvest weary doing good");
await page.click("[data-testid=topic-search]");
await page.waitForSelector("text=/(Found|No) .*harvest/", { timeout: 180_000 });
const verseCard = page.locator("[data-testid=clip-card]", { has: page.locator("[data-testid=scripture]") }).first();
await verseCard.waitFor({ timeout: 180_000 });
const panel = verseCard.getByTestId("scripture");
step("scripture: " + (await panel.locator("li").first().textContent()).slice(0, 110));
await panel.locator("select").selectOption("BSB");
await page.waitForFunction(
  () => [...document.querySelectorAll("[data-testid=scripture] li")].some((li) => li.textContent.includes("not grow weary")),
  null,
  { timeout: 180_000 },
);
step("scripture in BSB: " + (await panel.locator("li").first().textContent()).slice(0, 110));
await verseCard.scrollIntoViewIfNeeded();
await verseCard.screenshot({ path: `${OUT}/11-scripture-card.png` });

await page.goto(`${BASE}/settings`);
await page.check("text=Clips need approval before they can be posted");
await page.fill("#approver", "Pastor Femi");
await page.click("button:has-text('Save settings')");
await page.waitForSelector("text=Saved.");
await page.goto(projectPage);
const approvalCard = page.locator("[data-testid=clip-card]").first();
const approval = approvalCard.getByTestId("approval");
step("approval: " + (await approval.textContent()));
step("post locked: " + (await approvalCard.locator("button:has-text('Post')").first().isDisabled()));
await approval.locator("button:has-text('Send to Pastor Femi')").click();
const link = await approval.getByTestId("approval-link").textContent();
step("approval link made");

const reviewer = await browser.newContext({ ...devices["iPhone 13"] });
const phoneReview = await reviewer.newPage();
phoneReview.on("pageerror", (e) => errors.push("review: " + e.message));
await phoneReview.goto(link);
await phoneReview.waitForSelector("video");
await phoneReview.click("button:has-text('Ask for changes')");
step("changes without a note: " + (await phoneReview.locator("main [role=alert]").first().textContent()));
await phoneReview.fill("#note", "Start one sentence earlier.");
await phoneReview.click("button:has-text('Ask for changes')");
await phoneReview.waitForSelector("text=Changes requested");
await phoneReview.screenshot({ path: `${OUT}/12-review-phone.png`, fullPage: true });
await page.reload();
step("after review: " + (await approval.textContent()));
await approval.locator("button:has-text('Send again')").click();
const link2 = await approval.getByTestId("approval-link").textContent();
await phoneReview.goto(link2);
await phoneReview.click("button:has-text('Approve')");
await phoneReview.waitForSelector("text=Approved");
await page.reload();
step("approved: " + (await approval.textContent()) + " · post locked: " + (await approvalCard.locator("button:has-text('Post')").first().isDisabled()));
await page.goto(`${BASE}/notifications`);
step("notifications: " + (await page.locator("main li").allTextContents()).slice(0, 2).map((t) => t.slice(0, 70)).join(" || "));
await reviewer.close();

// Stage 6: import from a link. Needs IMPORT_ALLOW_PRIVATE_HOSTS=1 on the app and worker, since the file is served locally.
const http = await import("node:http");
const fs = await import("node:fs");
const fileServer = http.createServer((req, res) => {
  if (req.url !== "/Harvest_Sunday.mp4") return res.writeHead(404).end();
  res.writeHead(200, { "content-type": "video/mp4", "content-length": fs.statSync(VIDEO).size });
  fs.createReadStream(VIDEO).pipe(res);
});
await new Promise((ok) => fileServer.listen(0, "127.0.0.1", ok));
const fileUrl = `http://127.0.0.1:${fileServer.address().port}/Harvest_Sunday.mp4`;

const signedOut = await browser.newContext();
const visitor = await signedOut.newPage();
await visitor.goto(`${BASE}/dashboard?import=${encodeURIComponent(fileUrl)}`);
step("signed out import → " + new URL(visitor.url()).pathname + new URL(visitor.url()).search.slice(0, 40));
await signedOut.close();

await page.goto(`${BASE}/dashboard?import=${encodeURIComponent("https://www.youtube.com/watch?v=dQw4w9WgXcQ")}`);
step("youtube link: " + (await page.textContent("#import-help")).slice(0, 90));
await page.screenshot({ path: `${OUT}/16-import-youtube.png`, fullPage: false });
await page.goto(`${BASE}/dashboard?import=${encodeURIComponent(fileUrl)}`);
step("file link: " + (await page.textContent("#import-help")).slice(0, 60));
await page.click("button:has-text('Import and find clips')");
await page.waitForURL("**/projects/**", { timeout: 60_000 });
step("imported project: " + (await page.textContent("h1")));
await page.waitForSelector("[data-testid=clip-card]", { timeout: 300_000 });
step(`import clips: ${await page.locator("[data-testid=clip-card]").count()}`);
await page.screenshot({ path: `${OUT}/17-imported.png`, fullPage: false });
fileServer.close();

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
