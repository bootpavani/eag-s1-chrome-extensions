// End-to-end test: loads the real Play Break Buddy extension in Chromium and walks through a break.
// Run from the repo root:  npm install  &&  npm test
const path = require("path");
const assert = require("assert");
const { chromium } = require("playwright");

const EXT = path.resolve(__dirname, "../play-break-buddy");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const ctx = await chromium.launchPersistentContext("", {
    headless: true,
    channel: "chromium", // the new headless mode, which supports extensions
    viewport: { width: 1280, height: 720 },
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`, "--autoplay-policy=no-user-gesture-required"]
  });
  let [sw] = ctx.serviceWorkers();
  if (!sw) sw = await ctx.waitForEvent("serviceworker");
  const id = sw.url().split("/")[2];

  const getState = () => sw.evaluate(async () => (await chrome.storage.local.get("state")).state || {});
  const overlayShown = (p) => p.evaluate(() => !!document.getElementById("play-break-buddy"));

  // A fake website with a video element
  const VIDEO = require("fs").readFileSync(path.resolve(__dirname, "../media/play-break-buddy-demo.mp4"));
  await ctx.route("https://site.example/**", (r) => r.request().url().endsWith(".mp4")
    ? r.fulfill({ contentType: "video/mp4", body: VIDEO })
    : r.fulfill({ contentType: "text/html; charset=utf-8", body: '<h1>Test site</h1><video id=v src="/v.mp4" muted loop></video>' }));
  const page = await ctx.newPage();
  await page.goto("https://site.example/");

  const popup = await ctx.newPage();
  await popup.goto(`chrome-extension://${id}/popup.html`);

  // 1. Start a break from the popup -> overlay appears on the website
  await popup.click("#playNow");
  await page.bringToFront();
  await sleep(800);
  assert.ok(await overlayShown(page), "break overlay should appear");
  assert.ok((await getState()).breakUntil > Date.now(), "breakUntil should be in the future");
  console.log("✓ play break covers the page");

  // 2. Videos that try to play during the break are paused again
  await page.evaluate(() => document.getElementById("v").play().catch(() => {})); // like pressing space
  await sleep(500);
  assert.ok(await page.evaluate(() => document.getElementById("v").paused), "a video that starts during a break should be paused");
  console.log("✓ videos stay paused during the break");

  // 3. Finish the break -> check-in -> friend bonus gives 2 stars
  await sw.evaluate(async () => {
    const d = await chrome.storage.local.get("state");
    d.state.breakUntil = Date.now() - 1000;
    await chrome.storage.local.set({ state: d.state });
  });
  await sleep(1500);
  assert.ok((await getState()).needsCheckin, "should be waiting for check-in");
  const r = await popup.evaluate(() =>
    new Promise((res) => chrome.runtime.sendMessage({ type: "checkin", activity: "Cricket", friend: true }, res)));
  assert.strictEqual(r.earned, 2, "friend bonus should give 2 stars");
  const s = await getState();
  assert.strictEqual(s.stars, 2);
  assert.strictEqual(s.streak, 1);
  console.log("✓ check-in with a friend earns 2 stars and starts a streak");

  await sleep(800);
  assert.ok(!(await overlayShown(page)), "overlay should go away after check-in");
  console.log("✓ overlay closes after check-in");

  // 4. Grown-up PIN ends a break early; a wrong PIN does not
  await popup.evaluate(() => new Promise((res) => chrome.runtime.sendMessage({ type: "startBreak" }, res)));
  const wrong = await popup.evaluate(() =>
    new Promise((res) => chrome.runtime.sendMessage({ type: "parentEndBreak", pin: "0000" }, res)));
  assert.strictEqual(wrong.ok, false);
  const right = await popup.evaluate(() =>
    new Promise((res) => chrome.runtime.sendMessage({ type: "parentEndBreak", pin: "1234" }, res)));
  assert.strictEqual(right.ok, true);
  assert.strictEqual((await getState()).breakUntil, 0);
  console.log("✓ grown-up PIN ends a break early (wrong PIN is refused)");

  await ctx.close();
  console.log("\nAll Play Break Buddy tests passed.");
})().catch((e) => { console.error("✗", e.message); process.exit(1); });
