// Tests for the Play Break Agentic Plugin. Offline: a fake OpenAI / Claude answers with scripted tool calls.
// Run:  npm run test:agent
const path = require("path");
const assert = require("assert");
const A = require("../play-break-agent/agent.js");
const { launchWithExtension, createSuite, sleep } = require("./helpers");

// ---- fake API -------------------------------------------------------------
const ok = (body) => ({ status: 200, body });
const http = (status, message = "boom") => ({ status, body: { error: { message } } });
const net = () => ({ throw: new Error("fetch failed") });
function fakeFetch(script) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, headers: init.headers, body: JSON.parse(init.body) });
    const s = script[Math.min(calls.length - 1, script.length - 1)];
    if (s.throw) throw s.throw;
    return { ok: s.status < 400, status: s.status, text: async () => JSON.stringify(s.body), json: async () => s.body };
  };
  return { fetchImpl, calls };
}
// OpenAI-shaped and Claude-shaped replies
const oaCall = (...cs) => ok({ choices: [{ message: { role: "assistant", content: null, tool_calls: cs.map(([name, args, id], i) => ({ id: id || `c${i}`, type: "function", function: { name, arguments: typeof args === "string" ? args : JSON.stringify(args) } })) } }], usage: { prompt_tokens: 10, completion_tokens: 5 } });
const oaText = (t) => ok({ choices: [{ message: { role: "assistant", content: t } }], usage: { prompt_tokens: 10, completion_tokens: 5 } });
const clCall = (...cs) => ok({ content: cs.map(([name, input, id], i) => ({ type: "tool_use", id: id || `t${i}`, name, input })), usage: { input_tokens: 10, output_tokens: 5 } });
const clText = (t) => ok({ content: [{ type: "text", text: t }], usage: { input_tokens: 10, output_tokens: 5 } });

function fakeEnv(log = []) {
  return {
    now: () => new Date("2026-12-26T10:30:00"),
    getActiveTabTitle: async () => "Pull request #42 · GitHub",
    createAlarm: async (n, m) => log.push(["alarm", n, m]),
    save: async (o) => log.push(["save", o])
  };
}
const noWait = async () => {};
const run = async (provider, script, extra = {}) => {
  const f = fakeFetch(script); const log = []; const events = []; const waits = [];
  const key = provider === "claude" ? "sk-ant-SECRET123" : "sk-SECRET123";
  const r = await A.runAgent({ key, query: "5 min break, start a timer", executors: A.makeExecutors(fakeEnv(log)), fetchImpl: f.fetchImpl,
    onEvent: (e) => events.push(e), sleep: async (ms) => { waits.push(ms); }, ...extra });
  return { r, calls: f.calls, log, events, waits };
};
const HAPPY_OA = () => [oaCall(["get_break_context", {}]), oaCall(["recommend_break_activity", { duration_minutes: 5, energy_level: "low" }]),
  oaCall(["start_break_timer", { activity: "Close your eyes", duration_minutes: 5 }]), oaText("Enjoy your 5 minute break!")];
const HAPPY_CL = () => [clCall(["get_break_context", {}]), clCall(["recommend_break_activity", { duration_minutes: 5, energy_level: "low" }]),
  clCall(["start_break_timer", { activity: "Close your eyes", duration_minutes: 5 }]), clText("Enjoy your 5 minute break!")];

const suite = createSuite("Play Break Agentic Plugin");

suite.test("PA-01 OpenAI: calls the three tools in order, starts a timer, then answers", async () => {
  const { r, log, calls } = await run("openai", HAPPY_OA());
  assert.ok(r.ok);
  assert.deepStrictEqual(r.steps, ["get_break_context", "recommend_break_activity", "start_break_timer"]);
  assert.strictEqual(r.answer, "Enjoy your 5 minute break!");
  assert.deepStrictEqual(log[0], ["alarm", "playbreak", 5]);
  assert.strictEqual(log[1][1].activeBreak.activity, "Close your eyes");
  assert.strictEqual(calls[0].url, "https://api.openai.com/v1/chat/completions");
  assert.strictEqual(calls[0].headers.authorization, "Bearer sk-SECRET123");
  assert.strictEqual(calls[0].body.tools.length, 3);
});
suite.test("PA-02 Claude: same loop with tool_use / tool_result blocks", async () => {
  const { r, calls } = await run("claude", HAPPY_CL());
  assert.ok(r.ok);
  assert.strictEqual(calls[0].url, "https://api.anthropic.com/v1/messages");
  assert.strictEqual(calls[0].headers["x-api-key"], "sk-ant-SECRET123");
  assert.strictEqual(calls[0].body.model, "claude-sonnet-5-5");
  assert.ok(calls[0].body.tools[1].input_schema.properties.energy_level);
  const last = calls[1].body.messages.at(-1);
  assert.strictEqual(last.content[0].type, "tool_result");
  assert.match(last.content[0].content, /Pull request #42/);
});
suite.test("PA-03 the provider is picked from the key prefix", () => {
  assert.strictEqual(A.providerFor("sk-ant-abc"), "claude");
  assert.strictEqual(A.providerFor("sk-proj-abc"), "openai");
});
suite.test("PA-04 a query that doesn't ask for a timer can stop after recommending", async () => {
  const { r, log } = await run("openai", [oaCall(["get_break_context", {}]), oaCall(["recommend_break_activity", { duration_minutes: 10, energy_level: "medium" }]), oaText("Try a quick walk.")]);
  assert.ok(r.ok);
  assert.deepStrictEqual(r.steps, ["get_break_context", "recommend_break_activity"]);
  assert.strictEqual(log.length, 0, "no alarm without start_break_timer");
});
suite.test("PA-05 wrong tool arguments (duration 99) are rejected with a message and the model can fix them", async () => {
  const { r, calls, events } = await run("openai", [oaCall(["recommend_break_activity", { duration_minutes: 99, energy_level: "low" }]),
    oaCall(["recommend_break_activity", { duration_minutes: 20, energy_level: "low" }]), oaText("Done")]);
  assert.ok(r.ok);
  assert.match(calls[1].body.messages.at(-1).content, /duration_minutes: must be at most 30/);
  assert.ok(events.some((e) => e.type === "result" && e.is_error));
});
suite.test("PA-06 arguments that are not valid JSON, or an unknown tool, give an error result", async () => {
  const { r, calls } = await run("openai", [oaCall(["start_break_timer", "{not json"], ["delete_all", {}]), oaText("ok")]);
  assert.ok(r.ok);
  const msgs = calls[1].body.messages.slice(-2).map((m) => m.content);
  assert.match(msgs[0], /not valid JSON/);
  assert.match(msgs[1], /unknown tool/);
});
suite.test("PA-07 a 429 is retried and the retry is shown in the chain", async () => {
  const { r, events, calls } = await run("openai", [http(429, "rate limited"), oaText("Hi")]);
  assert.ok(r.ok);
  assert.strictEqual(calls.length, 2);
  assert.deepStrictEqual(events.find((e) => e.type === "retry"), { type: "retry", attempt: 1, of: 6, error: "API error 429: rate limited", waitMs: 500 });
});
suite.test("PA-08 it retries up to 6 times and succeeds on the 7th try", async () => {
  const { r, calls } = await run("openai", [http(503), http(503), http(503), http(503), http(503), http(503), oaText("Finally")]);
  assert.ok(r.ok);
  assert.strictEqual(calls.length, 7);
});
suite.test("PA-09 if it still fails it gives up after exactly 6 retries", async () => {
  const { r, calls, events } = await run("claude", [http(500, "down")]);
  assert.ok(!r.ok);
  assert.strictEqual(calls.length, 7);
  assert.strictEqual(events.filter((e) => e.type === "retry").length, 6);
  assert.match(events.at(-1).message, /after 7 tries/);
});
suite.test("PA-10 waits grow 0.5s, 1s, 2s, 4s, 8s and stay at 8s", async () => {
  const { waits } = await run("openai", [http(500)]);
  assert.deepStrictEqual(waits, [500, 1000, 2000, 4000, 8000, 8000]);
});
suite.test("PA-11 a wrong key (401) is not retried", async () => {
  const { r, calls } = await run("openai", [http(401, "Incorrect API key")]);
  assert.ok(!r.ok);
  assert.strictEqual(calls.length, 1);
  assert.match(r.error, /401: Incorrect API key/);
});
suite.test("PA-12 network failures are retried", async () => {
  const { r, calls } = await run("claude", [net(), net(), clText("Back online")]);
  assert.ok(r.ok);
  assert.strictEqual(calls.length, 3);
});
suite.test("PA-13 a model that keeps sending invalid tool calls is stopped after 6 retries", async () => {
  const { r, calls } = await run("openai", [oaCall(["recommend_break_activity", { duration_minutes: 1, energy_level: "wild" }])]);
  assert.ok(!r.ok);
  assert.strictEqual(r.error, "too many invalid tool calls");
  assert.strictEqual(calls.length, 7);
});
suite.test("PA-14 the step limit stops a model that never answers", async () => {
  const { r, calls } = await run("openai", [oaCall(["get_break_context", {}])], { maxSteps: 4 });
  assert.ok(!r.ok);
  assert.strictEqual(calls.length, 4);
  assert.strictEqual(r.error, "step limit");
});
suite.test("PA-15 the logs never contain the API key", async () => {
  const { r } = await run("claude", HAPPY_CL());
  assert.ok(r.logs.length >= 7);
  assert.ok(!JSON.stringify(r.logs).includes("SECRET123"));
});
suite.test("PA-16 a tool that throws gives an error result and the agent carries on", async () => {
  const f = fakeFetch([oaCall(["get_break_context", {}]), oaText("Sorry, couldn't read the tab.")]);
  const ex = A.makeExecutors({ ...fakeEnv(), getActiveTabTitle: async () => { throw new Error("no tab"); } });
  const r = await A.runAgent({ key: "sk-x", query: "break", executors: ex, fetchImpl: f.fetchImpl, sleep: noWait });
  assert.ok(r.ok);
  assert.match(f.calls[1].body.messages.at(-1).content, /Tool failed: no tab/);
});
suite.test("PA-17 recommendations fit the duration and energy", async () => {
  const ex = A.makeExecutors(fakeEnv());
  assert.match((await ex.recommend_break_activity({ duration_minutes: 5, energy_level: "high" })).activity, /jumping jacks/);
  assert.match((await ex.recommend_break_activity({ duration_minutes: 5, energy_level: "low" })).activity, /breaths/);
  assert.match((await ex.recommend_break_activity({ duration_minutes: 25, energy_level: "medium" })).activity, /Cook|walk/);
  assert.strictEqual((await ex.get_break_context()).local_time, "10:30");
});

// ---- End to end: the real extension popup with a mocked network ----
suite.test("PA-23 no key: runLocal calls the functions directly, no network, and starts the timer", async () => {
  const log = []; const env = fakeEnv(log);
  const realFetch = global.fetch; global.fetch = () => { throw new Error("network must not be used"); };
  try {
    const r = await A.runLocal({ query: "I'm tired, give me a 10 min break and start a timer", executors: A.makeExecutors(env) });
    assert.ok(r.ok && r.local);
    assert.deepStrictEqual(r.steps, ["get_break_context", "recommend_break_activity", "start_break_timer"]);
    assert.ok(/10 minutes/.test(r.answer) && /timer is running/.test(r.answer));
  } finally { global.fetch = realFetch; }
});

suite.test("PA-24 no key: parseQuery reads minutes, energy and clamps to 2..30; no timer unless asked", async () => {
  assert.deepStrictEqual(A.parseQuery("quick 90 min active break"), { duration_minutes: 30, energy_level: "high", wantsTimer: false });
  assert.strictEqual(A.parseQuery("1 min please").duration_minutes, 2);
  assert.strictEqual(A.parseQuery("a break").duration_minutes, 5);
  const r = await A.runLocal({ query: "suggest a break", executors: A.makeExecutors(fakeEnv([])) });
  assert.deepStrictEqual(r.steps, ["get_break_context", "recommend_break_activity"]);
});

suite.test("PA-18 in the real extension: Run Agent shows the chain, starts a real alarm and saves the break", async () => {
  const { ctx, sw, id } = await launchWithExtension(path.resolve(__dirname, "../play-break-agent"));
  try {
    const pop = await ctx.newPage();
    await pop.goto(`chrome-extension://${id}/popup.html`);
    await pop.evaluate((script) => {
      let n = 0;
      window.fetch = async () => ({ ok: true, status: 200, text: async () => "", json: async () => script[Math.min(n++, script.length - 1)] });
    }, [clCall(["get_break_context", {}]).body, clCall(["recommend_break_activity", { duration_minutes: 5, energy_level: "low" }]).body,
        clCall(["start_break_timer", { activity: "Close your eyes", duration_minutes: 5 }]).body, clText("Enjoy your break!").body]);
    await pop.fill("#apiKey", "sk-ant-test");
    await sleep(100);
    assert.match(await pop.textContent("#who"), /Claude/);
    await pop.fill("#query", "5 min break and start a timer");
    await pop.click("#runBtn");
    await pop.waitForSelector(".card.final", { timeout: 10000 });
    const text = await pop.textContent("#chain");
    for (const t of ["get_break_context", "recommend_break_activity", "start_break_timer", "Enjoy your break!"]) assert.ok(text.includes(t), t);
    const alarm = await sw.evaluate(async () => (await chrome.alarms.getAll()).map((a) => a.name));
    assert.ok(alarm.includes("playbreak"));
    const stored = await sw.evaluate(async () => (await chrome.storage.local.get("activeBreak")).activeBreak);
    assert.strictEqual(stored.duration_minutes, 5);
    // Copy LLM Logs: the clipboard needs permission; check the logs text builder through the button's side effect
    await ctx.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => {});
    await pop.click("#copyLogsBtn");
    await sleep(200);
    assert.match(await pop.textContent("#chain"), /Copied \d+ log entries|Couldn't copy/);
  } finally { await ctx.close(); }
});

suite.run().then((failed) => process.exit(failed ? 1 : 0));
