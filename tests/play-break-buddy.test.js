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


  // ---- AI play ideas: a fake Claude inside the extension's service worker ----
  const GOOD_IDEA = { title: "Sock Ball Toss", emoji: "🧦", setting: "indoor", players: 3, minutes: 10, equipment: ["rolled socks"],
    steps: ["Make a target with a bucket.", "Take turns tossing from the line."], safety_tip: "Clear the floor of toys first." };
  const mockClaude = (replies, status) => sw.evaluate(([replies, status]) => {
    self.__calls = [];
    self.fetch = async (url, init) => {
      self.__calls.push(JSON.parse(init.body));
      if (status) return { ok: false, status, text: async () => '{"error":{"message":"bad key"}}' };
      const reply = replies[Math.min(self.__calls.length - 1, replies.length - 1)];
      const enc = new TextEncoder();
      const parts = [`data: ${JSON.stringify({ type: "message_start", message: { usage: { input_tokens: 50 } } })}\n\n`];
      for (let k = 0; k < reply.length; k += 10) parts.push(`data: ${JSON.stringify({ type: "content_block_delta", delta: { type: "text_delta", text: reply.slice(k, k + 10) } })}\n\n`);
      parts.push(`data: ${JSON.stringify({ type: "message_delta", usage: { output_tokens: 40 } })}\n\n`);
      let i = 0;
      return { ok: true, status: 200, body: { getReader: () => ({ read: async () => {
        if (i >= parts.length) return { done: true };
        await new Promise((r) => setTimeout(r, 30));
        return { done: false, value: enc.encode(parts[i++]) };
      } }) } };
    };
  }, [replies, status]);
  const calls = () => sw.evaluate(() => self.__calls);
  const enableAI = () => patchSettings({ ai: { enabled: true, key: "sk-test", model: "claude-haiku-5-5", setting: "indoor", friends: 2, equipment: "socks, a bucket" } });
  // Opens a port like the break screen does and collects every message until a result or error.
  const askAI = (breakUntil) => popup.evaluate((bu) => new Promise((resolve) => {
    const msgs = [];
    const port = chrome.runtime.connect({ name: "ai-idea" });
    port.onMessage.addListener((m) => { msgs.push(m); if (m.type === "result" || m.type === "error") { port.disconnect(); resolve(msgs); } });
    port.postMessage({ type: "start", breakUntil: bu });
    setTimeout(() => resolve(msgs.concat([{ type: "timeout" }])), 8000);
  }), breakUntil);


  // Scripted agent turns: each turn is a list of tool calls; the fake streams them like Claude does.
  const mockAgentClaude = (turns) => sw.evaluate((turns) => {
    self.__calls = [];
    self.fetch = async (url, init) => {
      self.__calls.push(JSON.parse(init.body));
      const turn = turns[Math.min(self.__calls.length - 1, turns.length - 1)];
      const ev = [{ type: "message_start", message: { usage: { input_tokens: 80 } } }];
      turn.forEach((b, i) => {
        ev.push({ type: "content_block_start", index: i, content_block: { type: "tool_use", id: "tu" + self.__calls.length + i, name: b.tool, input: {} } });
        const j = JSON.stringify(b.input || {});
        for (let k = 0; k < j.length; k += 12) ev.push({ type: "content_block_delta", index: i, delta: { type: "input_json_delta", partial_json: j.slice(k, k + 12) } });
        ev.push({ type: "content_block_stop", index: i });
      });
      ev.push({ type: "message_delta", delta: { stop_reason: "tool_use" }, usage: { output_tokens: 30 } });
      const bytes = new TextEncoder().encode(ev.map((e) => "data: " + JSON.stringify(e) + "\n\n").join(""));
      let i = 0;
      return { ok: true, status: 200, body: { getReader: () => ({ read: async () => { await new Promise((r) => setTimeout(r, 10)); return i < bytes.length ? { done: false, value: bytes.slice(i, (i += 40)) } : { done: true }; } }) } };
    };
  }, turns);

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


  // --- AI play ideas ---
  suite.test("PBB-34 AI idea streams in pieces, then arrives as a checked idea", async () => {
    await enableAI();
    await mockClaude([JSON.stringify(GOOD_IDEA)]);
    const msgs = await askAI(Date.now() + 1e6);
    const texts = msgs.filter((m) => m.type === "text");
    assert.ok(texts.length > 5, "text arrives in many small updates");
    assert.ok(texts[0].full.length < texts[texts.length - 1].full.length, "the text keeps growing");
    const last = msgs[msgs.length - 1];
    assert.strictEqual(last.type, "result");
    assert.strictEqual(last.idea.title, "Sock Ball Toss");
    assert.strictEqual(last.retried, false);
  });

  suite.test("PBB-35 an invalid AI reply is retried once with the error message, then accepted", async () => {
    await enableAI();
    await mockClaude([JSON.stringify({ ...GOOD_IDEA, setting: "garage" }), JSON.stringify(GOOD_IDEA)]);
    const msgs = await askAI(Date.now() + 1e6);
    assert.ok(msgs.some((m) => m.type === "retry" && m.errors.some((e) => /setting/.test(e))));
    assert.strictEqual(msgs[msgs.length - 1].type, "result");
    assert.strictEqual(msgs[msgs.length - 1].retried, true);
    const c = await calls();
    assert.strictEqual(c.length, 2);
    assert.match(c[1].messages[2].content, /\$\.setting: must be one of/);
  });

  suite.test("PBB-36 an idea longer than the break is rejected and retried", async () => {
    await enableAI(); // big kid break = 15 min
    await mockClaude([JSON.stringify({ ...GOOD_IDEA, minutes: 40 }), JSON.stringify(GOOD_IDEA)]);
    const msgs = await askAI(Date.now() + 1e6);
    assert.ok(msgs.some((m) => m.type === "retry" && m.errors.some((e) => /at most 15 for this break/.test(e))));
    assert.strictEqual(msgs[msgs.length - 1].idea.minutes, 10);
  });

  suite.test("PBB-37 if all 6 retries are invalid too, the child gets an error (so the built-in idea is shown)", async () => {
    await enableAI();
    await mockClaude(["not json at all"]);
    const msgs = await askAI(Date.now() + 1e6);
    assert.strictEqual(msgs[msgs.length - 1].type, "error");
    assert.strictEqual((await calls()).length, 7, "1 try + 6 retries");
  });

  suite.test("PBB-38 several tabs share one API call per break", async () => {
    await enableAI();
    await mockClaude([JSON.stringify(GOOD_IDEA)]);
    const bu = Date.now() + 2e6;
    const [a, b] = await Promise.all([askAI(bu), askAI(bu)]);
    assert.strictEqual(a[a.length - 1].type, "result");
    assert.strictEqual(b[b.length - 1].type, "result");
    assert.strictEqual((await calls()).length, 1);
  });

  suite.test("PBB-39 with AI turned off, no request is made", async () => {
    await mockClaude([JSON.stringify(GOOD_IDEA)]);
    const msgs = await askAI(Date.now() + 3e6);
    assert.strictEqual(msgs[0].type, "error");
    assert.strictEqual((await calls()).length, 0);
  });

  suite.test("PBB-40 a wrong API key gives a readable error and no retry", async () => {
    await enableAI();
    await mockClaude([""], 401);
    const msgs = await askAI(Date.now() + 4e6);
    assert.match(msgs[msgs.length - 1].message, /401: bad key/);
    assert.strictEqual((await calls()).length, 1);
  });

  suite.test("PBB-41 the AI request uses the child's settings (profile, place, friends, break length)", async () => {
    await enableAI();
    await patchSettings({ profile: "little" });
    await mockClaude([JSON.stringify({ ...GOOD_IDEA, minutes: 8 })]);
    await askAI(Date.now() + 5e6);
    const c = (await calls())[0];
    assert.match(c.messages[0].content, /5-year-old/);
    assert.match(c.messages[0].content, /indoor only/);
    assert.match(c.messages[0].content, /break is 10 minutes long/);
    assert.match(c.messages[0].content, /socks, a bucket/);
    assert.strictEqual(c.stream, true);
  });

  suite.test("PBB-42 the break screen still appears when the AI is on and fails", async () => {
    await enableAI();
    await mockClaude([""], 500);
    await send({ type: "startBreak" });
    await page.bringToFront();
    await sleep(900);
    assert.ok(await overlayShown());
  });

  suite.test("PBB-43 AI settings (key, model, place) can be saved from the popup", async () => {
    await popup.evaluate(() => { document.getElementById("grown").open = true; });
    await popup.fill("#pin", "1234");
    await popup.click("#unlock");
    await popup.check("#aiOn");
    await popup.fill("#aiKey", "sk-ant-test");
    await popup.selectOption("#aiModel", "claude-sonnet-5-5");
    await popup.selectOption("#aiSetting", "outdoor");
    await popup.fill("#aiFriends", "3");
    await popup.click(".save");
    await sleep(300);
    const ai = (await getSettings()).ai;
    assert.deepStrictEqual([ai.enabled, ai.key, ai.model, ai.setting, ai.friends], [true, "sk-ant-test", "claude-sonnet-5-5", "outdoor", 3]);
    // saving again with the key box empty keeps the saved key
    await popup.click(".save");
    await sleep(300);
    assert.strictEqual((await getSettings()).ai.key, "sk-ant-test");
  });

  suite.test("PBB-44 agent mode: Claude calls the tools, gets real data back, and finishes with a checked idea", async () => {
    await enableAI();
    await patchSettings({ ai: { agent: true, enabled: true, key: "sk-test-SECRET", model: "claude-haiku-5-5", setting: "any", friends: 2, equipment: "socks" } });
    await patchState({ usedSec: 25 * 60, stars: 7, history: [{ day: await dayOffset(-1), activity: "Cricket", friend: true }] });
    await mockAgentClaude([[{ tool: "get_settings" }, { tool: "get_screen_time" }, { tool: "get_play_history", input: { days: 7 } }], [{ tool: "propose_idea", input: GOOD_IDEA }]]);
    const msgs = await askAI(Date.now() + 6e6);
    const steps = msgs.filter((m) => m.type === "step").map((m) => m.name);
    assert.deepStrictEqual(steps, ["get_settings", "get_screen_time", "get_play_history", "propose_idea"]);
    const last = msgs[msgs.length - 1];
    assert.strictEqual(last.type, "result");
    assert.strictEqual(last.idea.title, "Sock Ball Toss");
    const c = await calls();
    assert.strictEqual(c.length, 2);
    const results = c[1].messages[c[1].messages.length - 1].content;
    assert.match(results[0].content, /12-year-old/);
    assert.match(results[1].content, /"minutes_used_this_session":25/);
    assert.match(results[2].content, /Cricket/);
    assert.match(results[2].content, /"stars":7/);
    assert.ok(!JSON.stringify(c).includes("SECRET"), "the API key and PIN are never sent to the model as data");
  });

  suite.test("PBB-45 agent mode: an invalid idea is fixed through the tool result, up to 6 times", async () => {
    await patchSettings({ ai: { agent: true, enabled: true, key: "sk-test", model: "claude-haiku-5-5", setting: "any", friends: 2, equipment: "socks" } });
    await mockAgentClaude([[{ tool: "propose_idea", input: { ...GOOD_IDEA, setting: "garage" } }], [{ tool: "propose_idea", input: GOOD_IDEA }]]);
    const msgs = await askAI(Date.now() + 7e6);
    assert.ok(msgs.some((m) => m.type === "retry"));
    assert.strictEqual(msgs[msgs.length - 1].type, "result");
    assert.strictEqual(msgs[msgs.length - 1].retried, true);
  });

  suite.test("PBB-46 play history keeps check-ins across days", async () => {
    await patchState({ needsCheckin: true, history: [{ day: "2026-01-01", activity: "Tag / race", friend: false }] });
    await send({ type: "checkin", activity: "Cycling", friend: true });
    const h = (await getState()).history;
    assert.strictEqual(h.length, 2);
    assert.strictEqual(h[1].activity, "Cycling");
  });

  const failed = await suite.run();
  await ctx.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
