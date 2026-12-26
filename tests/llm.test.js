// Offline tests for the AI play-idea module (no network, no API key): uses a fake Claude server.
// Run:  npm run test:llm
const assert = require("assert");
const L = require("../play-break-buddy/llm.js");
const { createSuite } = require("./helpers");

const GOOD = {
  title: "Sock Ball Toss", emoji: "🧦", setting: "indoor", players: 3, minutes: 10,
  equipment: ["rolled socks"], steps: ["Make a target with a bucket.", "Take turns tossing from the line."],
  safety_tip: "Clear the floor of toys first."
};
const CTX = { profile: "big", setting: "indoor", friends: 2, breakMinutes: 15, equipment: "socks, a bucket" };

// A fake fetch that streams each reply like Claude does (server-sent events), a few characters at a time.
function fakeClaude(replies, opts = {}) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push({ url, headers: init.headers, body });
    if (opts.status) return { ok: false, status: opts.status, text: async () => JSON.stringify({ error: { message: "bad key" } }) };
    const reply = replies[Math.min(calls.length - 1, replies.length - 1)];
    const enc = new TextEncoder();
    const events = [`data: ${JSON.stringify({ type: "message_start", message: { usage: { input_tokens: 200 } } })}\n\n`];
    for (let i = 0; i < reply.length; i += 7) {
      events.push(`event: content_block_delta\ndata: ${JSON.stringify({ type: "content_block_delta", delta: { type: "text_delta", text: reply.slice(i, i + 7) } })}\n\n`);
    }
    events.push(`data: ${JSON.stringify({ type: "message_delta", usage: { output_tokens: 80 } })}\n\n`);
    // deliver in awkward chunks so the SSE parser has to cope with lines split across reads
    const joined = events.join("");
    const chunks = [];
    for (let i = 0; i < joined.length; i += 23) chunks.push(enc.encode(joined.slice(i, i + 23)));
    let i = 0;
    return { ok: true, status: 200, body: { getReader: () => ({ read: async () => (i < chunks.length ? { done: false, value: chunks[i++] } : { done: true }) }) } };
  };
  return { fetchImpl, calls };
}


// ---- Agent mode: a fake Claude that answers each request with a scripted "turn" of tool calls ----
function fakeAgent(turns) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push(JSON.parse(JSON.stringify(body)));
    const turn = turns[Math.min(calls.length - 1, turns.length - 1)];
    const ev = [{ type: "message_start", message: { usage: { input_tokens: 100 } } }];
    turn.forEach((b, i) => {
      if (b.tool) {
        ev.push({ type: "content_block_start", index: i, content_block: { type: "tool_use", id: b.id || "tu_" + calls.length + i, name: b.tool, input: {} } });
        const j = JSON.stringify(b.input || {});
        for (let k = 0; k < j.length; k += 9) ev.push({ type: "content_block_delta", index: i, delta: { type: "input_json_delta", partial_json: j.slice(k, k + 9) } });
      } else {
        ev.push({ type: "content_block_start", index: i, content_block: { type: "text", text: "" } });
        ev.push({ type: "content_block_delta", index: i, delta: { type: "text_delta", text: b.text } });
      }
      ev.push({ type: "content_block_stop", index: i });
    });
    ev.push({ type: "message_delta", delta: { stop_reason: turn.some((b) => b.tool) ? "tool_use" : "end_turn" }, usage: { output_tokens: 50 } });
    const bytes = new TextEncoder().encode(ev.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(""));
    let i = 0;
    return { ok: true, status: 200, body: { getReader: () => ({ read: async () => (i < bytes.length ? { done: false, value: bytes.slice(i, (i += 31)) } : { done: true }) }) } };
  };
  return { fetchImpl, calls };
}
const EXEC = (log = []) => ({
  get_settings: async () => (log.push("get_settings"), { age_group: "12-year-old", break_minutes: 15 }),
  get_play_history: async (a) => (log.push("get_play_history:" + (a.days || "")), { recent: [{ day: "2026-12-24", activity: "Cricket" }], stars: 4 }),
  get_screen_time: async () => (log.push("get_screen_time"), { minutes_used_this_session: 30 })
});
const PROPOSE = (idea = GOOD) => [{ tool: "propose_idea", input: idea }];
const runA = (turns, extra = {}) => { const f = fakeAgent(turns); return L.runAgent({ key: "k", fetchImpl: f.fetchImpl, executors: EXEC(extra.log), ...extra }).then((r) => ({ r, calls: f.calls })); };

const suite = createSuite("AI play ideas (llm.js)");
const json = (o) => JSON.stringify(o);

// ---- Schema validation ----
suite.test("LLM-01 a correct idea passes the schema", () => {
  assert.deepStrictEqual(L.validate(L.IDEA_SCHEMA, GOOD), []);
});
suite.test("LLM-02 missing and unexpected fields are reported", () => {
  const { title, ...rest } = GOOD;
  const errs = L.validate(L.IDEA_SCHEMA, { ...rest, bonus: 1 });
  assert.ok(errs.some((e) => /missing required field "title"/.test(e)));
  assert.ok(errs.some((e) => /unexpected field "bonus"/.test(e)));
});
suite.test("LLM-03 wrong types, enums and ranges are reported with the field path", () => {
  const errs = L.validate(L.IDEA_SCHEMA, { ...GOOD, setting: "garage", players: "3", minutes: 500, steps: ["only one"] });
  assert.ok(errs.some((e) => e.startsWith("$.setting") && /one of/.test(e)));
  assert.ok(errs.some((e) => e.startsWith("$.players") && /expected integer/.test(e)));
  assert.ok(errs.some((e) => e.startsWith("$.minutes") && /at most 60/.test(e)));
  assert.ok(errs.some((e) => e.startsWith("$.steps") && /at least 2/.test(e)));
});
suite.test("LLM-04 JSON wrapped in code fences or chatter is still read", () => {
  assert.ok(L.check("```json\n" + json(GOOD) + "\n```").ok);
  assert.ok(L.check("Sure! Here you go: " + json(GOOD) + " Have fun!").ok);
});
suite.test("LLM-05 text that is not JSON gives a clear error", () => {
  assert.match(L.check("I think tag is fun").errors[0], /not valid JSON/);
  assert.match(L.check('{"title": "x",}').errors[0], /not valid JSON/);
});
suite.test("LLM-06 cost uses the per-million-token prices", () => {
  assert.strictEqual(L.costUsd("claude-haiku-5-5", { input_tokens: 1e6, output_tokens: 1e6 }), 0.6);
  assert.strictEqual(L.costUsd("claude-sonnet-5-5", { input_tokens: 1e6, output_tokens: 1e6 }), 12);
  assert.strictEqual(L.costUsd("unknown-model", { input_tokens: 1, output_tokens: 1 }), null);
});

// ---- Streaming ----
suite.test("LLM-07 text arrives piece by piece while streaming, in order", async () => {
  const { fetchImpl } = fakeClaude([json(GOOD)]);
  const pieces = [];
  const r = await L.generateIdea({ key: "k", ctx: CTX, fetchImpl, onText: (p) => pieces.push(p) });
  assert.ok(pieces.length > 5, "many small pieces, not one big one");
  assert.strictEqual(pieces.join(""), json(GOOD));
  assert.ok(r.ok);
});
suite.test("LLM-08 the request asks for streaming and sends the key and version headers", async () => {
  const { fetchImpl, calls } = fakeClaude([json(GOOD)]);
  await L.generateIdea({ key: "sk-test", ctx: CTX, fetchImpl });
  assert.strictEqual(calls[0].url, "https://api.anthropic.com/v1/messages");
  assert.strictEqual(calls[0].body.stream, true);
  assert.strictEqual(calls[0].body.model, "claude-haiku-5-5");
  assert.strictEqual(calls[0].headers["x-api-key"], "sk-test");
  assert.strictEqual(calls[0].headers["anthropic-version"], "2023-06-01");
  assert.match(calls[0].body.system, /JSON Schema/);
});
suite.test("LLM-09 token usage and time to first token are recorded", async () => {
  const { fetchImpl } = fakeClaude([json(GOOD)]);
  const r = await L.generateIdea({ key: "k", ctx: CTX, fetchImpl });
  assert.deepStrictEqual(r.usage, { input_tokens: 200, output_tokens: 80 });
  assert.ok(r.ttftMs >= 0 && r.latencyMs >= r.ttftMs);
  assert.ok(Math.abs(r.costUsd - (200 * 0.10 + 80 * 0.50) / 1e6) < 1e-12);
});

// ---- Validation and the single retry ----
suite.test("LLM-10 a valid first reply needs no retry", async () => {
  const { fetchImpl, calls } = fakeClaude([json(GOOD)]);
  const r = await L.generateIdea({ key: "k", ctx: CTX, fetchImpl });
  assert.ok(r.ok && r.validFirstTry && !r.retried);
  assert.strictEqual(calls.length, 1);
});
suite.test("LLM-11 an invalid reply is retried once, and the retry includes the error message", async () => {
  const bad = { ...GOOD, setting: "garage", minutes: 99 };
  const { fetchImpl, calls } = fakeClaude([json(bad), json(GOOD)]);
  let retryErrors = null;
  const r = await L.generateIdea({ key: "k", ctx: CTX, fetchImpl, onRetry: (e) => (retryErrors = e) });
  assert.strictEqual(calls.length, 2);
  const msgs = calls[1].body.messages;
  assert.strictEqual(msgs.length, 3);
  assert.strictEqual(msgs[1].role, "assistant");
  assert.strictEqual(msgs[1].content, json(bad), "the model sees its own bad reply");
  assert.match(msgs[2].content, /\$\.setting: must be one of/);
  assert.match(msgs[2].content, /\$\.minutes: must be at most 60/);
  assert.ok(retryErrors.length >= 2);
  assert.ok(r.ok && !r.validFirstTry && r.retried);
  assert.strictEqual(r.attempts.length, 2);
  assert.strictEqual(r.usage.input_tokens, 400, "usage adds up across both attempts");
});
suite.test("LLM-12 broken JSON is retried too", async () => {
  const { fetchImpl, calls } = fakeClaude(["Let's play tag!", json(GOOD)]);
  const r = await L.generateIdea({ key: "k", ctx: CTX, fetchImpl });
  assert.ok(r.ok && r.retried);
  assert.match(calls[1].body.messages[2].content, /not valid JSON/);
});
suite.test("LLM-13 it retries up to 6 times, then gives up with the errors", async () => {
  const { fetchImpl, calls } = fakeClaude(["nope"]);
  const r = await L.generateIdea({ key: "k", ctx: CTX, fetchImpl });
  assert.strictEqual(calls.length, 7, "1 try + 6 retries, never an 8th call");
  assert.ok(!r.ok);
  assert.strictEqual(r.idea, null);
  assert.ok(r.errors.length > 0);
});
suite.test("LLM-17 six bad replies in a row are survived, the 7th (good) one is accepted", async () => {
  const { fetchImpl, calls } = fakeClaude(Array(6).fill("nope").concat([json(GOOD)]));
  const r = await L.generateIdea({ key: "k", ctx: CTX, fetchImpl });
  assert.ok(r.ok && r.retried);
  assert.strictEqual(calls.length, 7);
  assert.strictEqual(calls[6].body.messages.length, 13, "each retry adds the bad reply and the errors");
});
suite.test("LLM-18 maxRetries can be lowered (1 = the original 'retry once')", async () => {
  const { fetchImpl, calls } = fakeClaude(["nope"]);
  const r = await L.generateIdea({ key: "k", ctx: CTX, fetchImpl, maxRetries: 1 });
  assert.ok(!r.ok);
  assert.strictEqual(calls.length, 2);
});
suite.test("LLM-14 extra checks (like 'minutes must fit the break') also trigger the retry", async () => {
  const long = { ...GOOD, minutes: 40 };
  const { fetchImpl } = fakeClaude([json(long), json(GOOD)]);
  const extraCheck = (i) => (i.minutes > CTX.breakMinutes ? [`$.minutes: must be at most ${CTX.breakMinutes} for this break`] : []);
  const r = await L.generateIdea({ key: "k", ctx: CTX, fetchImpl, extraCheck });
  assert.ok(r.ok && r.retried);
});

// ---- Errors ----
suite.test("LLM-15 an API error (wrong key) gives a readable message and is not retried", async () => {
  const { fetchImpl, calls } = fakeClaude([""], { status: 401 });
  await assert.rejects(L.generateIdea({ key: "bad", ctx: CTX, fetchImpl }), /Claude API error 401: bad key/);
  assert.strictEqual(calls.length, 1);
});
suite.test("LLM-16 the prompt uses the child's profile, place, friends and break length", () => {
  const little = L.buildUserPrompt({ profile: "little", setting: "outdoor", friends: 1, breakMinutes: 10, equipment: "" });
  assert.match(little, /5-year-old/);
  assert.match(little, /outdoor only/);
  assert.match(little, /Equipment available: none/);
  assert.match(little, /break is 10 minutes long/);
  assert.match(L.buildUserPrompt(CTX), /12-year-old/);
});

// ---- Agent mode ----
suite.test("AG-01 the agent looks things up with tools, then finishes with propose_idea", async () => {
  const log = [];
  const { r } = await runA([[{ tool: "get_settings" }, { tool: "get_play_history", input: { days: 7 } }], PROPOSE()], { log });
  assert.ok(r.ok && r.validFirstTry && r.agent);
  assert.deepStrictEqual(log, ["get_settings", "get_play_history:7"]);
  assert.deepStrictEqual(r.steps, ["get_settings", "get_play_history", "propose_idea"]);
  assert.strictEqual(r.idea.title, "Sock Ball Toss");
});
suite.test("AG-02 tool results are sent back to the model as tool_result blocks", async () => {
  const { calls } = await runA([[{ tool: "get_settings", id: "tu_a" }], PROPOSE()]);
  const last = calls[1].messages[calls[1].messages.length - 1];
  assert.strictEqual(last.role, "user");
  assert.strictEqual(last.content[0].type, "tool_result");
  assert.strictEqual(last.content[0].tool_use_id, "tu_a");
  assert.match(last.content[0].content, /12-year-old/);
  const asst = calls[1].messages[calls[1].messages.length - 2];
  assert.strictEqual(asst.content[0].type, "tool_use");
  assert.deepStrictEqual(asst.content[0].input, {});
});
suite.test("AG-03 the request lists the tools; only propose_idea can finish and nothing can change settings", () => {
  const names = L.AGENT_TOOLS.map((t) => t.name);
  assert.deepStrictEqual(names.sort(), ["get_play_history", "get_screen_time", "get_settings", "propose_idea"]);
  assert.ok(!names.some((n) => /set_|change|update|delete|pin|key/.test(n)));
});
suite.test("AG-04 a rejected idea is fixed once, and the model sees the validation errors", async () => {
  const bad = { ...GOOD, setting: "garage" };
  let seen = null;
  const { r, calls } = await runA([PROPOSE(bad), PROPOSE()], { onRetry: (e) => (seen = e) });
  assert.ok(r.ok && r.retried && !r.validFirstTry);
  assert.ok(seen.some((e) => /setting/.test(e)));
  const res = calls[1].messages[calls[1].messages.length - 1].content[0];
  assert.ok(res.is_error);
  assert.match(res.content, /\$\.setting: must be one of/);
});
suite.test("AG-05 an idea rejected over and over ends the run after 6 retries, with the errors", async () => {
  const { r, calls } = await runA([PROPOSE({ ...GOOD, minutes: 999 })]);
  assert.ok(!r.ok);
  assert.strictEqual(calls.length, 7);
  assert.ok(r.errors.some((e) => /minutes/.test(e)));
});
suite.test("AG-12 maxRetries: 1 gives up after one fix attempt", async () => {
  const { r, calls } = await runA([PROPOSE({ ...GOOD, minutes: 999 })], { maxRetries: 1 });
  assert.ok(!r.ok);
  assert.strictEqual(calls.length, 2);
});
suite.test("AG-06 the extra check (idea must fit the break) also applies in agent mode", async () => {
  const extraCheck = (i) => (i.minutes > 5 ? ["$.minutes: must be at most 5 for this break"] : []);
  const { r } = await runA([PROPOSE({ ...GOOD, minutes: 10 }), PROPOSE({ ...GOOD, minutes: 5 })], { extraCheck });
  assert.ok(r.ok && r.retried);
});
suite.test("AG-07 an unknown tool or a failing tool gives an error result and the agent carries on", async () => {
  const { r, calls } = await runA([[{ tool: "delete_everything" }, { tool: "get_screen_time" }], PROPOSE()], {
    executors: { get_screen_time: async () => { throw new Error("storage unavailable"); } }
  });
  assert.ok(r.ok);
  const results = calls[1].messages[calls[1].messages.length - 1].content;
  assert.ok(results[0].is_error && /Unknown tool/.test(results[0].content));
  assert.ok(results[1].is_error && /storage unavailable/.test(results[1].content));
});
suite.test("AG-08 the step limit stops an agent that never finishes", async () => {
  const { r, calls } = await runA([[{ tool: "get_settings" }]], { maxSteps: 3 });
  assert.ok(!r.ok);
  assert.strictEqual(calls.length, 3);
  assert.match(r.errors[0], /after 3 steps/);
});
suite.test("AG-09 an agent that only chats is nudged once to call propose_idea", async () => {
  const { r, calls } = await runA([[{ text: "I think tag is fun!" }], PROPOSE()]);
  assert.ok(r.ok);
  assert.match(calls[1].messages[calls[1].messages.length - 1].content, /propose_idea/);
  const gaveUp = await runA([[{ text: "chat" }]]);
  assert.ok(!gaveUp.r.ok);
  assert.strictEqual(gaveUp.calls.length, 2);
});
suite.test("AG-10 the tool input streams in pieces and usage and cost add up across steps", async () => {
  const pieces = [];
  const { r } = await runA([[{ tool: "get_settings" }], PROPOSE()], { onText: (p) => pieces.push(p) });
  assert.ok(pieces.length > 5);
  assert.deepStrictEqual(r.usage, { input_tokens: 200, output_tokens: 100 });
  assert.ok(r.costUsd > 0);
});
suite.test("AG-11 onStep reports each tool the agent uses", async () => {
  const steps = [];
  await runA([[{ tool: "get_screen_time" }], PROPOSE()], { onStep: (s) => steps.push(s.name) });
  assert.deepStrictEqual(steps, ["get_screen_time", "propose_idea"]);
});

suite.run().then((failed) => process.exit(failed ? 1 : 0));
