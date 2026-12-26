// Play Break Agent: the agent engine. Used by popup.js (browser) and the Node tests (require).
// An LLM loop: the model calls tools, we run them, send the results back, and repeat until it answers.
// Works with OpenAI (chat completions) or Claude (messages). The provider is picked from the key's prefix.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PBA = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const MAX_RETRIES = 6;   // retries for a failed API call, and for tool arguments the model got wrong
  const MAX_STEPS = 10;    // model calls per run, so a confused model can't loop forever

  // ---------------- Tools (names and rules match the README) ----------------
  const TOOLS = [
    { name: "get_break_context", description: "Reads the title of the user's active browser tab and the local time. Call this first.",
      parameters: { type: "object", properties: {}, additionalProperties: false } },
    { name: "recommend_break_activity", description: "Picks a break activity that fits the break length and the user's energy.",
      parameters: { type: "object", additionalProperties: false, required: ["duration_minutes", "energy_level"],
        properties: { duration_minutes: { type: "integer", minimum: 2, maximum: 30 }, energy_level: { type: "string", enum: ["low", "medium", "high"] } } } },
    { name: "start_break_timer", description: "Starts a real break timer (a Chrome alarm) for the chosen activity and saves it.",
      parameters: { type: "object", additionalProperties: false, required: ["activity", "duration_minutes"],
        properties: { activity: { type: "string", minLength: 3, maxLength: 80 }, duration_minutes: { type: "integer", minimum: 2, maximum: 30 } } } }
  ];

  const ACTIVITIES = {
    low:    [[5, "Close your eyes and take 10 slow breaths"], [10, "Gentle stretching and a glass of water"], [20, "Short walk around the block"], [30, "Nap or quiet time away from screens"]],
    medium: [[5, "Walk to the window and look at something far away"], [10, "Quick walk and some shoulder rolls"], [20, "Play catch or tidy up while listening to music"], [30, "Cook something simple or do a longer walk"]],
    high:   [[5, "20 jumping jacks and a stretch"], [10, "Skipping or a fast stair climb"], [20, "Shoot hoops, cycle or play a quick game with a friend"], [30, "Go for a run or play a full sport with friends"]]
  };

  // ---------------- Small JSON Schema checker (the subset used above) ----------------
  function validate(schema, v, path = "$") {
    const e = [];
    const type = schema.type;
    const ok = { object: (x) => x && typeof x === "object" && !Array.isArray(x), string: (x) => typeof x === "string", integer: Number.isInteger }[type];
    if (ok && !ok(v)) return [`${path}: expected ${type}`];
    if (schema.enum && !schema.enum.includes(v)) e.push(`${path}: must be one of ${schema.enum.join(", ")}`);
    if (type === "integer") { if (v < schema.minimum) e.push(`${path}: must be at least ${schema.minimum}`); if (v > schema.maximum) e.push(`${path}: must be at most ${schema.maximum}`); }
    if (type === "string") { if (v.length < (schema.minLength || 0)) e.push(`${path}: too short`); if (v.length > (schema.maxLength || 1e9)) e.push(`${path}: too long`); }
    if (type === "object") {
      for (const k of schema.required || []) if (!(k in v)) e.push(`${path}: missing required "${k}"`);
      for (const [k, x] of Object.entries(v)) {
        if (schema.properties && schema.properties[k]) e.push(...validate(schema.properties[k], x, `${path}.${k}`));
        else if (schema.additionalProperties === false) e.push(`${path}: unexpected "${k}"`);
      }
    }
    return e;
  }

  // env: { getActiveTabTitle(), now(), createAlarm(name, minutes), save(obj) }  (real ones in popup.js, fakes in tests)
  function makeExecutors(env) {
    return {
      async get_break_context() {
        const d = env.now(); const h = d.getHours();
        return { active_tab_title: (await env.getActiveTabTitle()) || "(unknown)", local_time: d.toTimeString().slice(0, 5),
          part_of_day: h < 5 ? "night" : h < 12 ? "morning" : h < 17 ? "afternoon" : h < 21 ? "evening" : "night" };
      },
      async recommend_break_activity({ duration_minutes, energy_level }) {
        const list = ACTIVITIES[energy_level];
        const pick = list.find(([max]) => duration_minutes <= max) || list[list.length - 1];
        return { activity: pick[1], duration_minutes, energy_level };
      },
      async start_break_timer({ activity, duration_minutes }) {
        const startedAt = env.now().getTime();
        await env.createAlarm("playbreak", duration_minutes);
        await env.save({ activeBreak: { activity, duration_minutes, startedAt, endsAt: startedAt + duration_minutes * 60000 } });
        return { started: true, activity, duration_minutes, ends_in_minutes: duration_minutes };
      }
    };
  }

  // ---------------- Retrying API calls ----------------
  // Retries network errors, 429 and 5xx up to `retries` times with growing waits. Wrong keys (401) and bad requests (400) are not retried.
  async function withRetry(fn, { retries = MAX_RETRIES, baseMs = 500, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), onRetry } = {}) {
    for (let attempt = 0; ; attempt++) {
      try { return await fn(); }
      catch (e) {
        if (!e.retryable || attempt >= retries) { e.attempts = attempt + 1; throw e; }
        const waitMs = Math.min(8000, baseMs * 2 ** attempt);
        if (onRetry) onRetry({ attempt: attempt + 1, of: retries, error: e.message, waitMs });
        await sleep(waitMs);
      }
    }
  }

  async function post(fetchImpl, url, headers, body) {
    let res;
    try { res = await fetchImpl(url, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) }); }
    catch (e) { const err = new Error(`Network error: ${e.message}`); err.retryable = true; throw err; }
    if (!res.ok) {
      let msg = ""; try { const j = JSON.parse(await res.text()); msg = (j.error && j.error.message) || ""; } catch (_) {}
      const err = new Error(`API error ${res.status}${msg ? ": " + msg : ""}`);
      err.status = res.status; err.retryable = res.status === 429 || res.status >= 500; throw err;
    }
    return res.json();
  }

  // ---------------- Provider adapters: same loop, two message formats ----------------
  const SYSTEM = "You are Play Break Agent. The user wants a break. Use your tools: first get_break_context, then recommend_break_activity with a duration and energy level that fit what they said, and start_break_timer ONLY if they asked for a timer. Finish with a short, friendly answer (2 to 3 sentences) saying what you chose.";

  const adapters = {
    openai: {
      url: "https://api.openai.com/v1/chat/completions", defaultModel: "gpt-4o-mini",
      init: (q) => [{ role: "system", content: SYSTEM }, { role: "user", content: q }],
      request: (model, messages) => ({ model, messages, tools: TOOLS.map((t) => ({ type: "function", function: t })) }),
      headers: (key) => ({ authorization: `Bearer ${key}` }),
      parse(data) {
        const m = data.choices[0].message;
        return { text: m.content || "", assistant: m, usage: { in: data.usage?.prompt_tokens || 0, out: data.usage?.completion_tokens || 0 },
          calls: (m.tool_calls || []).map((c) => { let input, bad; try { input = JSON.parse(c.function.arguments || "{}"); } catch (e) { bad = `arguments are not valid JSON: ${e.message}`; } return { id: c.id, name: c.function.name, input, bad }; }) };
      },
      results: (rs) => rs.map((r) => ({ role: "tool", tool_call_id: r.id, content: r.content })), // one message each
      push: (messages, assistant, results) => { messages.push(assistant); messages.push(...results); }
    },
    claude: {
      url: "https://api.anthropic.com/v1/messages", defaultModel: "claude-sonnet-5-5",
      init: (q) => [{ role: "user", content: q }],
      request: (model, messages) => ({ model, max_tokens: 700, system: SYSTEM, messages, tools: TOOLS.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters })) }),
      headers: (key) => ({ "x-api-key": key, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true" }),
      parse(data) {
        const text = data.content.filter((c) => c.type === "text").map((c) => c.text).join("");
        return { text, assistant: { role: "assistant", content: data.content }, usage: { in: data.usage?.input_tokens || 0, out: data.usage?.output_tokens || 0 },
          calls: data.content.filter((c) => c.type === "tool_use").map((c) => ({ id: c.id, name: c.name, input: c.input })) };
      },
      results: (rs) => rs.map((r) => ({ type: "tool_result", tool_use_id: r.id, content: r.content, is_error: r.is_error })),
      push: (messages, assistant, results) => { messages.push(assistant); messages.push({ role: "user", content: results }); }
    }
  };
  const providerFor = (key) => (/^sk-ant-/.test(key || "") ? "claude" : "openai");
  const wrongKey = (key) => (/^AIza/.test(key || "") ? "That looks like a Gemini key. This plugin uses Claude Sonnet: paste an Anthropic key (it starts with sk-ant-)." : "");

  // ---------------- No-AI mode: call the functions directly (no key, no network, no cost) ----------------
  // Reads the minutes, the energy and "timer" from the sentence with simple rules, then calls the same three tools in the same order.
  function parseQuery(q) {
    q = (q || "").toLowerCase();
    const m = q.match(/(\d+)\s*(?:-|\s)?\s*(?:min|minute|minutes|mins)\b/);
    const duration_minutes = Math.min(30, Math.max(2, m ? parseInt(m[1], 10) : 5));
    const energy_level = /tired|sleepy|exhaust|drain|low energy|calm|relax|quiet|eyes/.test(q) ? "low"
      : /energetic|high energy|active|jump|run|sport|workout|pumped/.test(q) ? "high" : "medium";
    return { duration_minutes, energy_level, wantsTimer: /timer|alarm|remind|start/.test(q) };
  }
  async function runLocal({ query, executors, onEvent = () => {} }) {
    const logs = [], steps = [];
    const call = async (name, input) => {
      onEvent({ type: "call", name, input }); steps.push(name);
      const errs = validate(TOOLS.find((t) => t.name === name).parameters, input);
      let content, is_error = false;
      if (errs.length) { is_error = true; content = `Invalid call: ${errs.join("; ")}`; }
      else { try { content = JSON.stringify(await executors[name](input)); } catch (e) { is_error = true; content = `Tool failed: ${e.message}`; } }
      logs.push({ type: "tool", mode: "local", name, input, result: content, is_error });
      onEvent({ type: "result", name, content, is_error });
      return is_error ? null : JSON.parse(content);
    };
    const { duration_minutes, energy_level, wantsTimer } = parseQuery(query);
    const ctx = await call("get_break_context", {});
    const rec = await call("recommend_break_activity", { duration_minutes, energy_level });
    if (!rec) return { ok: false, answer: null, steps, logs, error: "could not recommend an activity" };
    if (wantsTimer) await call("start_break_timer", { activity: rec.activity, duration_minutes });
    const answer = `${ctx && ctx.part_of_day === "night" ? "It's late, so go easy. " : ""}Take ${duration_minutes} minutes: ${rec.activity}.${wantsTimer ? " Your timer is running." : ""}`;
    onEvent({ type: "final", text: answer });
    return { ok: true, answer, steps, logs, local: true };
  }

  // ---------------- The agent loop ----------------
  // events: onEvent({type:"call"|"result"|"retry"|"final"|"error", ...}) feeds the visible reasoning chain.
  // Returns { ok, answer, steps, logs } where logs is every request/response (key never included).
  async function runAgent({ key, query, model, executors, fetchImpl, onEvent = () => {}, sleep, baseMs, retries = MAX_RETRIES, maxSteps = MAX_STEPS }) {
    const bad = wrongKey(key);
    if (bad) return { ok: false, error: bad, answer: "", steps: 0, logs: [] };
    const provider = providerFor(key), ad = adapters[provider];
    model = model || ad.defaultModel;
    const doFetch = fetchImpl || ((...a) => fetch(...a));
    const messages = ad.init(query);
    const logs = [], steps = []; let badArgs = 0;
    for (let step = 1; step <= maxSteps; step++) {
      const body = ad.request(model, messages);
      let data;
      try {
        data = await withRetry(() => post(doFetch, ad.url, ad.headers(key), body), {
          retries, sleep, baseMs, onRetry: (r) => { logs.push({ step, type: "retry", ...r }); onEvent({ type: "retry", ...r }); }
        });
      } catch (e) {
        logs.push({ step, type: "api_error", error: e.message, attempts: e.attempts });
        onEvent({ type: "error", message: `${e.message}${e.attempts > 1 ? ` (after ${e.attempts} tries)` : ""}` });
        return { ok: false, answer: null, steps, logs, error: e.message };
      }
      const r = ad.parse(data);
      logs.push({ step, type: "llm", provider, model, request_messages: messages.length, tool_calls: r.calls.map((c) => c.name), text: r.text, usage: r.usage });
      if (!r.calls.length) { onEvent({ type: "final", text: r.text }); return { ok: true, answer: r.text, steps, logs }; }
      const results = [];
      for (const c of r.calls) {
        onEvent({ type: "call", name: c.name, input: c.input });
        steps.push(c.name);
        let content, is_error = false;
        const tool = TOOLS.find((t) => t.name === c.name);
        const errs = c.bad ? [c.bad] : !tool ? [`unknown tool "${c.name}"`] : validate(tool.parameters, c.input);
        if (errs.length) {
          is_error = true; badArgs++;
          content = `Invalid call: ${errs.join("; ")}. Fix it and call the tool again.`;
        } else {
          try { content = JSON.stringify(await executors[c.name](c.input)); }
          catch (e) { is_error = true; content = `Tool failed: ${e.message}`; }
        }
        logs.push({ step, type: "tool", name: c.name, input: c.input, result: content, is_error });
        onEvent({ type: "result", name: c.name, content, is_error });
        results.push({ id: c.id, content, is_error });
      }
      if (badArgs > retries) { onEvent({ type: "error", message: `The model kept sending invalid tool calls (${badArgs} times). Stopped.` }); return { ok: false, answer: null, steps, logs, error: "too many invalid tool calls" }; }
      ad.push(messages, r.assistant, ad.results(results));
    }
    onEvent({ type: "error", message: `No final answer after ${maxSteps} steps.` });
    return { ok: false, answer: null, steps, logs, error: "step limit" };
  }

  return { parseQuery, runLocal, wrongKey, MAX_RETRIES, MAX_STEPS, TOOLS, ACTIVITIES, validate, makeExecutors, withRetry, runAgent, providerFor, adapters };
});
