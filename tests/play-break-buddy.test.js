// Automated tests for Play Break Buddy. IDs match docs/test-cases.md.
// Run from the repo root:  npm install  &&  npm run test:buddy
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const { launchWithExtension, createSuite, sleep } = require("./helpers");

const EXT = path.resolve(__dirname, "../play-break-buddy");
const VIDEO = fs.readFileSync(path.resolve(__dirname, "../media/play-break-buddy-demo.mp4"));

(async () => {
  const { ctx, sw, id } = await launchWithExtension(EXT, ["--autoplay-policy=no-user-gesture-required"]);
  await ctx.route("https://site.example/**", (r) => {
    const url = r.request().url();
    if (url.endsWith(".mp4")) return r.fulfill({ contentType: "video/mp4", body: VIDEO });
    if (url.endsWith("/frame")) return r.fulfill({ contentType: "text/html", body: "<p>inside a frame</p>" });
    return r.fulfill({
      contentType: "text/html; charset=utf-8",
      body: '<h1>Test site</h1><video id="v" src="/v.mp4" muted loop></video><iframe id="f" src="/frame"></iframe>'
    });
  });

  const page = await ctx.newPage();
  const popup = await ctx.newPage();

  // Helpers that run inside the extension's service worker
  const getState = () => sw.evaluate(async () => (await pbbGet()).state);
  const getSettings = () => sw.evaluate(async () => (await pbbGet()).settings);
  const patchState = (p) => sw.evaluate(async (p) => {
    const { state } = await pbbGet();
    await chrome.storage.local.set({ state: { ...state, ...p } });
  }, p);
  const patchSettings = (p) => sw.evaluate(async (p) => {
    const { settings } = await pbbGet();
    await chrome.storage.local.set({ settings: { ...settings, ...p, profiles: { ...settings.profiles, ...(p.profiles || {}) } } });
  }, p);
  const send = (msg) => popup.evaluate((m) => new Promise((res) => chrome.runtime.sendMessage(m, res)), msg);
  const dayOffset = (n) => sw.evaluate((n) => { const d = new Date(); d.setDate(d.getDate() + n); return pbbDay(d); }, n);
  const overlayShown = () => page.evaluate(() => !!document.getElementById("play-break-buddy"));
  const openSite = async () => { await page.goto("https://site.example/"); await sleep(300); };
  const openPopup = async () => { await popup.goto(`chrome-extension://${id}/popup.html`); await sleep(300); };

  const suite = createSuite("Play Break Buddy");
  suite.beforeEach(async () => {
    await sw.evaluate(async () => { await chrome.alarms.clear("breakEnd"); await chrome.storage.local.clear(); });
    await openSite();
    await openPopup();
  });

  // --- Timer ---
  suite.test("PBB-01 each timer tick counts one minute of active use", async () => {
    await sw.evaluate(() => tick());
    assert.strictEqual((await getState()).usedSec, 60);
  });

  suite.test("PBB-02 a play break starts automatically when the limit is reached", async () => {
    await patchSettings({ profiles: { big: { limit: 1, brk: 15 } } });
    await sw.evaluate(() => tick());
    const s = await getState();
    assert.ok(s.breakUntil > Date.now(), "break should be running");
    assert.strictEqual(s.usedSec, 0, "screen-time counter resets for the next round");
    const mins = Math.round((s.breakUntil - Date.now()) / 60000);
    assert.strictEqual(mins, 15, "break length comes from the settings");
  });

  suite.test("PBB-03 screen time is not counted during a break", async () => {
    await send({ type: "startBreak" });
    await sw.evaluate(() => tick());
    assert.strictEqual((await getState()).usedSec, 0);
  });

  suite.test("PBB-04 a new day resets today's screen time and breaks list", async () => {
    await patchState({ today: await dayOffset(-1), usedSec: 600, todayBreaks: [{ t: 1, activity: "Cricket", friend: false }] });
    await sw.evaluate(() => tick());
    const s = await getState();
    assert.strictEqual(s.today, await dayOffset(0));
    assert.deepStrictEqual(s.todayBreaks, []);
    assert.ok(s.usedSec <= 60);
  });

  // --- Break screen ---
  suite.test("PBB-05 the break screen covers web pages", async () => {
    await send({ type: "startBreak" });
    await page.bringToFront();
    await sleep(600);
    assert.ok(await overlayShown());
  });

  suite.test("PBB-06 videos are paused and stay paused during a break", async () => {
    await page.evaluate(() => document.getElementById("v").play());
    await sleep(300);
    await send({ type: "startBreak" });
    await sleep(600);
    assert.ok(await page.evaluate(() => document.getElementById("v").paused), "paused when break starts");
    await page.evaluate(() => document.getElementById("v").play().catch(() => {}));
    await sleep(400);
    assert.ok(await page.evaluate(() => document.getElementById("v").paused), "paused again after trying to play");
  });

  suite.test("PBB-07 the break screen is not added inside iframes", async () => {
    await send({ type: "startBreak" });
    await sleep(600);
    const inFrame = await page.frameLocator("#f").locator("#play-break-buddy").count();
    assert.strictEqual(inFrame, 0);
  });

  suite.test("PBB-08 when the break time runs out, the extension waits for a check-in", async () => {
    await send({ type: "startBreak" });
    await patchState({ breakUntil: Date.now() - 1000 });
    await sw.evaluate(() => finishBreak());
    const s = await getState();
    assert.strictEqual(s.breakUntil, 0);
    assert.strictEqual(s.needsCheckin, true);
  });

  // --- Check-in and rewards ---
  suite.test("PBB-09 check-in without a friend earns 1 star", async () => {
    await patchState({ needsCheckin: true });
    const r = await send({ type: "checkin", activity: "Cycling", friend: false });
    assert.strictEqual(r.earned, 1);
    assert.strictEqual((await getState()).stars, 1);
  });

  suite.test("PBB-10 check-in with a friend earns 2 stars and is logged", async () => {
    await patchState({ needsCheckin: true });
    const r = await send({ type: "checkin", activity: "Cricket", friend: true });
    assert.strictEqual(r.earned, 2);
    const s = await getState();
    assert.strictEqual(s.todayBreaks.length, 1);
    assert.strictEqual(s.todayBreaks[0].activity, "Cricket");
    assert.strictEqual(s.todayBreaks[0].friend, true);
  });

  suite.test("PBB-11 stars can't be claimed twice for the same break", async () => {
    await patchState({ needsCheckin: true });
    await send({ type: "checkin", activity: "Ball", friend: true });
    const again = await send({ type: "checkin", activity: "Ball", friend: true });
    assert.strictEqual(again.earned, 0);
    assert.strictEqual((await getState()).stars, 2);
  });

  suite.test("PBB-12 the break screen closes after check-in", async () => {
    await send({ type: "startBreak" });
    await page.bringToFront();
    await patchState({ breakUntil: Date.now() - 1000 });
    await sw.evaluate(() => finishBreak());
    await sleep(500);
    assert.ok(await overlayShown(), "check-in screen should be showing");
    await send({ type: "checkin", activity: "Running", friend: false });
    await sleep(500);
    assert.ok(!(await overlayShown()));
  });

  suite.test("PBB-13 playing on the next day continues the streak", async () => {
    await patchState({ needsCheckin: true, streak: 3, lastPlayDay: await dayOffset(-1) });
    await send({ type: "checkin", activity: "Tag / race", friend: false });
    assert.strictEqual((await getState()).streak, 4);
  });

  suite.test("PBB-14 missing a day resets the streak to 1", async () => {
    await patchState({ needsCheckin: true, streak: 5, lastPlayDay: await dayOffset(-3) });
    await send({ type: "checkin", activity: "Skipping", friend: false });
    assert.strictEqual((await getState()).streak, 1);
  });

  suite.test("PBB-15 a second break on the same day doesn't add to the streak", async () => {
    await patchState({ needsCheckin: true, streak: 2, lastPlayDay: await dayOffset(0) });
    await send({ type: "checkin", activity: "Football", friend: false });
    assert.strictEqual((await getState()).streak, 2);
  });

  // --- Grown-up controls ---
  suite.test("PBB-16 a wrong PIN can't end a break; the right PIN can", async () => {
    await send({ type: "startBreak" });
    assert.strictEqual((await send({ type: "parentEndBreak", pin: "0000" })).ok, false);
    assert.ok((await getState()).breakUntil > 0, "break still running");
    assert.strictEqual((await send({ type: "parentEndBreak", pin: "1234" })).ok, true);
    const s = await getState();
    assert.strictEqual(s.breakUntil, 0);
    assert.strictEqual(s.stars, 0, "ending early gives no star");
  });

  suite.test("PBB-17 popup settings stay locked with a wrong PIN", async () => {
    await popup.evaluate(() => { document.getElementById("grown").open = true; });
    await popup.fill("#pin", "9999");
    await popup.click("#unlock");
    await sleep(200);
    assert.match(await popup.textContent("#pinErr"), /isn't right/);
    assert.ok(await popup.locator("#settings").isHidden());
  });

  suite.test("PBB-18 grown-ups can change limits and the PIN from the popup", async () => {
    await popup.evaluate(() => { document.getElementById("grown").open = true; });
    await popup.fill("#pin", "1234");
    await popup.click("#unlock");
    await popup.fill("#bigLimit", "45");
    await popup.fill("#littleBrk", "5");
    await popup.fill("#newPin", "2468");
    await popup.click(".save");
    await sleep(300);
    const st = await getSettings();
    assert.strictEqual(st.profiles.big.limit, 45);
    assert.strictEqual(st.profiles.little.brk, 5);
    assert.strictEqual(st.pin, "2468");
    await send({ type: "startBreak" });
    assert.strictEqual((await send({ type: "parentEndBreak", pin: "1234" })).ok, false, "old PIN no longer works");
  });

  suite.test("PBB-19 reset stars sets stars and streak back to zero", async () => {
    await patchState({ stars: 12, streak: 4, lastPlayDay: await dayOffset(0) });
    await openPopup();
    await popup.evaluate(() => { document.getElementById("grown").open = true; });
    await popup.fill("#pin", "1234");
    await popup.click("#unlock");
    popup.once("dialog", (d) => d.accept());
    await popup.click("#reset");
    await sleep(300);
    const s = await getState();
    assert.strictEqual(s.stars, 0);
    assert.strictEqual(s.streak, 0);
  });

  // --- Popup display and profiles ---
  suite.test("PBB-20 popup shows minutes left before play time", async () => {
    await patchState({ usedSec: 10 * 60, today: await dayOffset(0) });
    await openPopup();
    assert.match(await popup.textContent("#status"), /20 min until play time/);
  });

  suite.test("PBB-21 popup shows the countdown during a break", async () => {
    await send({ type: "startBreak" });
    await openPopup();
    assert.match(await popup.textContent("#status"), /On a play break/);
    assert.ok(await popup.locator("#playNow").isDisabled());
  });

  suite.test("PBB-22 big-kid mode offers 8 activities, little-kid mode offers 6", async () => {
    await patchState({ needsCheckin: true });
    await openPopup();
    assert.strictEqual(await popup.locator("#acts button").count(), 8);
    await patchSettings({ profile: "little" });
    await openPopup();
    assert.strictEqual(await popup.locator("#acts button").count(), 6);
    assert.match(await popup.textContent("#mode"), /Little kid/);
  });

  suite.test("PBB-23 little-kid mode uses the little-kid limits", async () => {
    await patchSettings({ profile: "little" });
    await openPopup();
    assert.match(await popup.textContent("#status"), /15 min until play time/);
  });

  const failed = await suite.run();
  await ctx.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
