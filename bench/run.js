// Benchmark: runs the baseline task set on two Claude models and writes a results table.
//   npm run bench                         (needs ANTHROPIC_API_KEY, from .env or the environment)
//   node bench/run.js --models claude-haiku-5-5,claude-sonnet-5-5 --runs 1
//   node bench/run.js --mock              (offline harness check with a FAKE model: numbers are NOT results)
const fs = require("fs");
const path = require("path");
const L = require("../play-break-buddy/llm.js");
const { tasks, taskErrors } = require("./tasks");

// tiny .env reader (no dependency); real environment variables win
try {
  for (const line of fs.readFileSync(path.resolve(__dirname, "../.env"), "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
} catch (_) {}

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > -1 ? process.argv[i + 1] : d; };
const MOCK = process.argv.includes("--mock");
const models = arg("models", "claude-haiku-5-5,claude-sonnet-5-5").split(",");
const runs = parseInt(arg("runs", "1"), 10);
const KEY = process.env.ANTHROPIC_API_KEY;
if (!MOCK && !KEY) { console.error("No ANTHROPIC_API_KEY. Put it in .env (see .env.example) or run with --mock."); process.exit(1); }

// A fake model for --mock: streams a valid idea after a short delay, and breaks every 5th reply on purpose.
let mockN = 0;
function mockFetch(_url, init) {
  const body = JSON.parse(init.body);
  const n = ++mockN, retry = body.messages.length > 1;
  const idea = { title: "Mock Game", emoji: "🎲", setting: /outdoor/.test(body.messages[0].content) ? "outdoor" : "indoor", players: 2, minutes: 5,
    equipment: [], steps: ["Do a thing.", "Do another."], safety_tip: "Be careful please." };
  const reply = !retry && n % 5 === 0 ? "oops not json" : JSON.stringify(idea);
  const enc = new TextEncoder(); let i = 0;
  const parts = [`data: ${JSON.stringify({ type: "message_start", message: { usage: { input_tokens: 300 } } })}\n\n`,
    ...reply.match(/.{1,12}/g).map((t) => `data: ${JSON.stringify({ type: "content_block_delta", delta: { type: "text_delta", text: t } })}\n\n`),
    `data: ${JSON.stringify({ type: "message_delta", usage: { output_tokens: 90 } })}\n\n`];
  return Promise.resolve({ ok: true, status: 200, body: { getReader: () => ({ read: async () => {
    if (i >= parts.length) return { done: true };
    await new Promise((r) => setTimeout(r, 20)); return { done: false, value: enc.encode(parts[i++]) };
  } }) } });
}

const pct = (n, d) => (d ? Math.round((100 * n) / d) : 0) + "%";
const sorted = (a) => [...a].sort((x, y) => x - y);
const median = (a) => { const s = sorted(a); return s.length ? s[Math.floor((s.length - 1) / 2)] : 0; };
const p95 = (a) => { const s = sorted(a); return s.length ? s[Math.min(s.length - 1, Math.ceil(0.95 * s.length) - 1)] : 0; };
const sec = (ms) => (ms / 1000).toFixed(2) + " s";
const usd = (x) => "$" + x.toFixed(5);

(async () => {
  const rows = [], detail = [];
  for (const model of models) {
    const recs = [];
    for (let r = 1; r <= runs; r++) {
      for (const t of tasks) {
        const rec = { model, task: t.id, run: r };
        try {
          const res = await L.generateIdea({
            key: KEY || "mock", model, ctx: t.ctx, fetchImpl: MOCK ? mockFetch : undefined,
            extraCheck: (i) => (i.minutes > t.ctx.breakMinutes ? [`$.minutes: must be at most ${t.ctx.breakMinutes} for this break`] : [])
          });
          const te = res.ok ? taskErrors(res.idea, t.ctx) : [];
          Object.assign(rec, {
            validFirstTry: res.validFirstTry, validAfterRetry: res.ok, retried: res.retried,
            success: res.ok && te.length === 0, taskErrors: te, schemaErrors: res.ok ? [] : res.errors,
            latencyMs: res.latencyMs, ttftMs: res.ttftMs, inTok: res.usage.input_tokens, outTok: res.usage.output_tokens,
            costUsd: res.costUsd, idea: res.idea
          });
        } catch (e) {
          Object.assign(rec, { validFirstTry: false, validAfterRetry: false, retried: false, success: false, error: e.message, latencyMs: 0, ttftMs: 0, inTok: 0, outTok: 0, costUsd: 0 });
        }
        recs.push(rec); detail.push(rec);
        process.stdout.write(rec.success ? "." : rec.error ? "E" : "x");
      }
    }
    const ok = recs.filter((r) => !r.error);
    rows.push({
      model, n: recs.length,
      success: pct(recs.filter((r) => r.success).length, recs.length),
      validFirst: pct(recs.filter((r) => r.validFirstTry).length, recs.length),
      validAfter: pct(recs.filter((r) => r.validAfterRetry).length, recs.length),
      retries: recs.filter((r) => r.retried).length, errors: recs.length - ok.length,
      medLat: sec(median(ok.map((r) => r.latencyMs))), p95Lat: sec(p95(ok.map((r) => r.latencyMs))),
      medTtft: sec(median(ok.map((r) => r.ttftMs))),
      costPer: usd(ok.length ? ok.reduce((n, r) => n + r.costUsd, 0) / ok.length : 0),
      costTotal: usd(recs.reduce((n, r) => n + (r.costUsd || 0), 0))
    });
    console.log(` ${model} done`);
  }

  const date = new Date().toISOString().slice(0, 10);
  const table = [
    "| Model | Tasks | Success | Valid JSON (1st try) | Valid JSON (after retry) | Retries used | Median latency | p95 latency | Median time to first token | Cost per task | Total cost |",
    "|---|---|---|---|---|---|---|---|---|---|---|",
    ...rows.map((r) => `| ${r.model} | ${r.n} | ${r.success} | ${r.validFirst} | ${r.validAfter} | ${r.retries} | ${r.medLat} | ${r.p95Lat} | ${r.medTtft} | ${r.costPer} | ${r.costTotal} |`)
  ].join("\n");
  const fails = detail.filter((r) => !r.success).map((r) =>
    `- ${r.model} ${r.task} run ${r.run}: ${r.error ? "API error: " + r.error : [...(r.schemaErrors || []), ...(r.taskErrors || [])].join("; ")}`);
  const md = [
    MOCK ? "# MOCK RUN: fake model, harness check only. These numbers are NOT results.\n" : "# Benchmark results\n",
    `Date: ${date} · ${tasks.length} tasks × ${runs} run(s) per model · one request at a time (so latency is not affected by load)\n`,
    table, "",
    "**Success** = valid against the JSON Schema (after at most one retry) **and** the idea respects the request (place, number of players, break length, available equipment, simple steps for the 5-year-old, no repeated idea). **Latency** = whole request including a retry if one was needed. **Cost** = tokens × list price (Haiku 5.5: $0.10 in / $0.50 out per million; Sonnet 5.5: $2 in / $10 out).\n",
    fails.length ? "## Tasks that did not succeed\n" + fails.join("\n") + "\n" : "All tasks succeeded.\n"
  ].join("\n");
  const out = path.resolve(__dirname, "results");
  fs.mkdirSync(out, { recursive: true });
  const tag = MOCK ? "mock" : "results";
  fs.writeFileSync(path.join(out, MOCK ? "results.mock.md" : "results.md"), md);
  fs.writeFileSync(path.join(out, MOCK ? "results.mock.json" : "results.json"), JSON.stringify({ date, models, runs, rows, detail }, null, 2));
  console.log("\n" + table + "\n\nWrote bench/results/" + (MOCK ? "results.mock.md" : "results.md"));
})();
