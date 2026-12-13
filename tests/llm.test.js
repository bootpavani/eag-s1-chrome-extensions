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
suite.test("LLM-13 it retries only once, then gives up with the errors", async () => {
  const { fetchImpl, calls } = fakeClaude(["nope"]);
  const r = await L.generateIdea({ key: "k", ctx: CTX, fetchImpl });
  assert.strictEqual(calls.length, 2, "never a third call");
  assert.ok(!r.ok);
  assert.strictEqual(r.idea, null);
  assert.ok(r.errors.length > 0);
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

suite.run().then((failed) => process.exit(failed ? 1 : 0));
