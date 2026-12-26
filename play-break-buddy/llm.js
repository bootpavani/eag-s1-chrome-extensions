// Play Break Buddy: AI play ideas.
// One small module used by the extension (importScripts) and by the Node tests/benchmark (require).
// Features: Claude streaming, a JSON Schema for the reply, validation of every reply, and ONE retry
// that shows the model its own reply plus the validation errors.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PBB_LLM = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const API_URL = "https://api.anthropic.com/v1/messages";
  const MAX_RETRIES = 6; // how many times a rejected reply may be retried (each retry shows the model the errors)

  // USD per million tokens (standard rates, prompts under 100K tokens).
  // Source: platform.claude.com/docs/en/about-claude/pricing
  const PRICES = {
    "claude-haiku-5-5": { in: 0.10, out: 0.50 },
    "claude-sonnet-5-5": { in: 2.0, out: 10.0 }
  };

  // ---- The JSON Schema every reply must follow ----
  const IDEA_SCHEMA = {
    type: "object",
    additionalProperties: false,
    required: ["title", "emoji", "setting", "players", "minutes", "equipment", "steps", "safety_tip"],
    properties: {
      title: { type: "string", minLength: 3, maxLength: 50 },
      emoji: { type: "string", minLength: 1, maxLength: 8 },
      setting: { type: "string", enum: ["indoor", "outdoor"] },
      players: { type: "integer", minimum: 2, maximum: 10 },
      minutes: { type: "integer", minimum: 5, maximum: 60 },
      equipment: { type: "array", maxItems: 4, items: { type: "string", minLength: 2, maxLength: 30 } },
      steps: { type: "array", minItems: 2, maxItems: 4, items: { type: "string", minLength: 5, maxLength: 120 } },
      safety_tip: { type: "string", minLength: 5, maxLength: 120 }
    }
  };

  // ---- A small JSON Schema validator (the subset used above). Returns a list of readable errors. ----
  function validate(schema, value, path = "$") {
    const errs = [];
    const t = schema.type;
    const typeOk = {
      object: (v) => v !== null && typeof v === "object" && !Array.isArray(v),
      array: Array.isArray,
      string: (v) => typeof v === "string",
      integer: Number.isInteger,
      number: (v) => typeof v === "number" && Number.isFinite(v),
      boolean: (v) => typeof v === "boolean"
    };
    if (t && !typeOk[t](value)) {
      errs.push(`${path}: expected ${t}, got ${value === null ? "null" : Array.isArray(value) ? "array" : typeof value}`);
      return errs;
    }
    if (schema.enum && !schema.enum.includes(value)) errs.push(`${path}: must be one of ${schema.enum.map((x) => JSON.stringify(x)).join(", ")}`);
    if (t === "string") {
      if (schema.minLength != null && value.length < schema.minLength) errs.push(`${path}: shorter than ${schema.minLength} characters`);
      if (schema.maxLength != null && value.length > schema.maxLength) errs.push(`${path}: longer than ${schema.maxLength} characters`);
    }
    if (t === "integer" || t === "number") {
      if (schema.minimum != null && value < schema.minimum) errs.push(`${path}: must be at least ${schema.minimum}`);
      if (schema.maximum != null && value > schema.maximum) errs.push(`${path}: must be at most ${schema.maximum}`);
    }
    if (t === "array") {
      if (schema.minItems != null && value.length < schema.minItems) errs.push(`${path}: needs at least ${schema.minItems} items`);
      if (schema.maxItems != null && value.length > schema.maxItems) errs.push(`${path}: needs at most ${schema.maxItems} items`);
      if (schema.items) value.forEach((v, i) => errs.push(...validate(schema.items, v, `${path}[${i}]`)));
    }
    if (t === "object") {
      for (const k of schema.required || []) if (!(k in value)) errs.push(`${path}: missing required field "${k}"`);
      const props = schema.properties || {};
      for (const [k, v] of Object.entries(value)) {
        if (props[k]) errs.push(...validate(props[k], v, `${path}.${k}`));
        else if (schema.additionalProperties === false) errs.push(`${path}: unexpected field "${k}"`);
      }
    }
    return errs;
  }

  // Models sometimes wrap JSON in ```json fences or add a sentence. Pull out the first {...} block.
  function extractJson(text) {
    let s = String(text).trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
    const a = s.indexOf("{"), b = s.lastIndexOf("}");
    if (a === -1 || b <= a) throw new Error("no JSON object found in the reply");
    return JSON.parse(s.slice(a, b + 1)); // throws a readable SyntaxError if it is not valid JSON
  }

  // Parse + validate one reply. Returns { ok, idea, errors }.
  function check(text, schema = IDEA_SCHEMA) {
    let obj;
    try { obj = extractJson(text); } catch (e) { return { ok: false, idea: null, errors: [`not valid JSON: ${e.message}`] }; }
    const errors = validate(schema, obj);
    return { ok: errors.length === 0, idea: errors.length ? null : obj, errors };
  }

  // ---- Prompt ----
  const SYSTEM = [
    "You invent short, safe, physical play ideas that kids can do with friends instead of using a screen.",
    "Reply with ONE JSON object and nothing else: no markdown, no code fences, no commentary.",
    "The JSON must follow this JSON Schema exactly:",
    JSON.stringify(IDEA_SCHEMA)
  ].join("\n");

  // ctx: { profile: "big"|"little", setting: "indoor"|"outdoor"|"any", friends: number, breakMinutes: number, equipment: string, avoid?: string[] }
  function buildUserPrompt(ctx) {
    const kid = ctx.profile === "little"
      ? "a 5-year-old who cannot read well: use very simple words, short steps, at most 3 steps"
      : "a 12-year-old: a fun challenge with simple rules and a way to keep score or compete";
    const place = ctx.setting === "any" ? "indoors or outdoors, your choice" : `${ctx.setting} only`;
    return [
      `Invent one play idea for ${kid}.`,
      `Place: ${place}.`,
      `Friends available: ${ctx.friends} (so players is ${ctx.friends + 1} at most, counting the child).`,
      `The play break is ${ctx.breakMinutes} minutes long: "minutes" must not be more than that.`,
      `Equipment available: ${ctx.equipment || "none"}. Only list equipment from that list.`,
      ctx.avoid && ctx.avoid.length ? `Do not repeat these ideas: ${ctx.avoid.join(", ")}.` : ""
    ].filter(Boolean).join("\n");
  }

  // ---- Streaming call to the Claude Messages API ----
  // Calls onText(piece, fullTextSoFar) for every piece of text as it arrives.
  async function streamClaude({ key, model, system, messages, tools, onText, signal, fetchImpl, maxTokens = 500, url = API_URL }) {
    const doFetch = fetchImpl || ((...a) => fetch(...a));
    const t0 = Date.now();
    const res = await doFetch(url, {
      method: "POST",
      signal,
      headers: {
        "content-type": "application/json",
        "x-api-key": key,
        "anthropic-version": "2023-06-01",
        "anthropic-dangerous-direct-browser-access": "true"
      },
      body: JSON.stringify({ model, max_tokens: maxTokens, stream: true, system, messages, ...(tools ? { tools } : {}) })
    });
    if (!res.ok) {
      let detail = "";
      try { const j = JSON.parse(await res.text()); detail = (j.error && j.error.message) || ""; } catch (_) {}
      const err = new Error(`Claude API error ${res.status}${detail ? ": " + detail : ""}`);
      err.status = res.status;
      throw err;
    }
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = "", text = "", ttft = null;
    const usage = { input_tokens: 0, output_tokens: 0 };
    const blocks = []; let stopReason = null;
    const handle = (line) => {
      if (!line.startsWith("data:")) return;
      const data = line.slice(5).trim();
      if (!data || data === "[DONE]") return;
      let ev;
      try { ev = JSON.parse(data); } catch (_) { return; }
      const idx = ev.index == null ? 0 : ev.index;
      if (ev.type === "message_start" && ev.message && ev.message.usage) usage.input_tokens = ev.message.usage.input_tokens || 0;
      else if (ev.type === "content_block_start" && ev.content_block) {
        const cb = ev.content_block;
        blocks[idx] = cb.type === "tool_use" ? { type: "tool_use", id: cb.id, name: cb.name, _json: "" } : { type: "text", text: "" };
      } else if (ev.type === "content_block_delta" && ev.delta && ev.delta.type === "text_delta") {
        if (ttft === null) ttft = Date.now() - t0;
        text += ev.delta.text;
        if (!blocks[idx]) blocks[idx] = { type: "text", text: "" };
        blocks[idx].text += ev.delta.text;
        if (onText) onText(ev.delta.text, text);
      } else if (ev.type === "content_block_delta" && ev.delta && ev.delta.type === "input_json_delta" && blocks[idx]) {
        if (ttft === null) ttft = Date.now() - t0;
        blocks[idx]._json += ev.delta.partial_json;
        if (onText) onText(ev.delta.partial_json, blocks[idx]._json); // the tool input streams too
      } else if (ev.type === "message_delta") {
        if (ev.usage) usage.output_tokens = ev.usage.output_tokens || usage.output_tokens;
        if (ev.delta && ev.delta.stop_reason) stopReason = ev.delta.stop_reason;
      } else if (ev.type === "error") throw new Error(`Claude stream error: ${(ev.error && ev.error.message) || "unknown"}`);
    };
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let nl;
      while ((nl = buf.indexOf("\n")) !== -1) { handle(buf.slice(0, nl).replace(/\r$/, "")); buf = buf.slice(nl + 1); }
    }
    if (buf.trim()) handle(buf.trim());
    const content = blocks.filter(Boolean).map((bl) => {
      if (bl.type === "text") return bl.text ? { type: "text", text: bl.text } : null;
      let input = {}; try { input = bl._json ? JSON.parse(bl._json) : {}; } catch (_) { input = { _unparsable: bl._json }; }
      return { type: "tool_use", id: bl.id, name: bl.name, input };
    }).filter(Boolean);
    return { text, content, stopReason, usage, ttftMs: ttft, totalMs: Date.now() - t0 };
  }

  function costUsd(model, usage) {
    const p = PRICES[model];
    if (!p) return null;
    return (usage.input_tokens * p.in + usage.output_tokens * p.out) / 1e6;
  }

  // ---- The whole flow: stream -> validate -> (retry once with the error) -> result ----
  // onText(piece, full, attemptNumber) fires while text arrives. onRetry(errors) fires before the retry.
  async function generateIdea({ key, model = "claude-haiku-5-5", ctx, onText, onRetry, signal, fetchImpl, url, extraCheck, maxRetries = MAX_RETRIES }) {
    const started = Date.now();
    const messages = [{ role: "user", content: buildUserPrompt(ctx) }];
    const attempts = [];
    const total = { input_tokens: 0, output_tokens: 0 };
    let result = { ok: false, idea: null, errors: ["no attempt made"] };

    for (let n = 1; n <= 1 + maxRetries; n++) {
      const r = await streamClaude({
        key, model, system: SYSTEM, messages, signal, fetchImpl, url,
        onText: onText ? (piece, full) => onText(piece, full, n) : undefined
      });
      total.input_tokens += r.usage.input_tokens;
      total.output_tokens += r.usage.output_tokens;
      result = check(r.text);
      if (result.ok && extraCheck) {
        const extra = extraCheck(result.idea) || [];
        if (extra.length) result = { ok: false, idea: null, errors: extra };
      }
      attempts.push({ n, valid: result.ok, errors: result.errors, ttftMs: r.ttftMs, totalMs: r.totalMs, usage: r.usage, text: r.text });
      if (result.ok) break;
      if (n <= maxRetries) {
        if (onRetry) onRetry(result.errors);
        // Retry (up to maxRetries times): show the model its own reply and exactly what was wrong with it.
        messages.push({ role: "assistant", content: r.text.trim() || "(empty reply)" });
        messages.push({
          role: "user",
          content: `Your reply was rejected. Validation errors:\n- ${result.errors.join("\n- ")}\nReply again with ONE corrected JSON object that follows the schema. JSON only.`
        });
      }
    }
    return {
      ok: result.ok,
      idea: result.idea,
      errors: result.ok ? [] : result.errors,
      attempts,
      retried: attempts.length > 1,
      validFirstTry: attempts[0].valid,
      usage: total,
      costUsd: costUsd(model, total),
      latencyMs: Date.now() - started,
      ttftMs: attempts[0].ttftMs,
      model
    };
  }


  // ---------------- Agent mode ----------------
  // Claude is given tools and decides what to look at. Read tools are free; the only way to finish is
  // propose_idea, whose input is checked against IDEA_SCHEMA (a rejected idea can be fixed up to MAX_RETRIES times).
  const NOARGS = { type: "object", properties: {}, additionalProperties: false };
  const AGENT_TOOLS = [
    { name: "get_settings", description: "The child's age group, screen-time limit, break length, how many friends are around, where they can play and what equipment they have.", input_schema: NOARGS },
    { name: "get_screen_time", description: "Minutes of screen time used in this session and how many play breaks were already taken today.", input_schema: NOARGS },
    { name: "get_play_history", description: "Games the child played on recent days (activity, day, whether with a friend), plus stars and the day streak. Use it to avoid repeating a game.",
      input_schema: { type: "object", properties: { days: { type: "integer", minimum: 1, maximum: 30 } }, additionalProperties: false } },
    { name: "propose_idea", description: "FINISH by proposing the play idea. Must follow the schema exactly.", input_schema: IDEA_SCHEMA }
  ];
  const AGENT_SYSTEM = [
    "You are Buddy, a helpful agent inside a kids' play-break extension. A play break has just started.",
    "Goal: choose ONE safe, physical play idea that gets this child playing with friends, and that suits them today.",
    "Use the tools to look at the child's settings, screen time and play history first (only what you need), then finish by calling propose_idea.",
    "Do not repeat a game from the recent history. The idea must fit the break length and use only the equipment they have.",
    "You can only read information and propose an idea; you cannot change any settings."
  ].join("\n");

  // executors: { get_settings(), get_screen_time(), get_play_history({days}) } -> plain objects
  async function runAgent({ key, model = "claude-haiku-5-5", executors, onText, onStep, onRetry, signal, fetchImpl, url, extraCheck, maxRetries = MAX_RETRIES, maxSteps = 6 + MAX_RETRIES }) {
    const started = Date.now();
    const messages = [{ role: "user", content: "A play break just started. Pick the best play idea for this child. Look things up with the tools, then call propose_idea." }];
    const total = { input_tokens: 0, output_tokens: 0 };
    const steps = []; let rejections = 0, idea = null, errors = [], ttft = null, nudged = false;

    for (let n = 1; n <= maxSteps && !idea; n++) {
      const r = await streamClaude({ key, model, system: AGENT_SYSTEM, messages, tools: AGENT_TOOLS, signal, fetchImpl, url, maxTokens: 700, onText });
      total.input_tokens += r.usage.input_tokens; total.output_tokens += r.usage.output_tokens;
      if (ttft === null) ttft = r.ttftMs;
      messages.push({ role: "assistant", content: r.content.length ? r.content : [{ type: "text", text: "(no reply)" }] });
      const uses = r.content.filter((c) => c.type === "tool_use");
      if (!uses.length) {
        if (nudged) { errors = ["the agent finished without calling propose_idea"]; break; }
        nudged = true;
        messages.push({ role: "user", content: "Finish by calling propose_idea." });
        continue;
      }
      const results = [];
      for (const u of uses) {
        steps.push(u.name);
        if (onStep) onStep({ name: u.name, input: u.input });
        if (idea) { results.push({ type: "tool_result", tool_use_id: u.id, content: "Already finished.", is_error: true }); continue; }
        if (u.name === "propose_idea") {
          let errs = validate(IDEA_SCHEMA, u.input);
          if (!errs.length && extraCheck) errs = extraCheck(u.input) || [];
          if (!errs.length) { idea = u.input; results.push({ type: "tool_result", tool_use_id: u.id, content: "Accepted." }); continue; }
          rejections++; errors = errs;
          if (onRetry) onRetry(errs);
          results.push({ type: "tool_result", tool_use_id: u.id, is_error: true,
            content: rejections > maxRetries ? "Rejected again." : `Rejected. Validation errors:\n- ${errs.join("\n- ")}\nCall propose_idea again with a corrected idea.` });
          continue;
        }
        const fn = executors && executors[u.name];
        if (!fn) { results.push({ type: "tool_result", tool_use_id: u.id, is_error: true, content: `Unknown tool "${u.name}"` }); continue; }
        try { results.push({ type: "tool_result", tool_use_id: u.id, content: JSON.stringify(await fn(u.input || {})) }); }
        catch (e) { results.push({ type: "tool_result", tool_use_id: u.id, is_error: true, content: String(e.message || e) }); }
      }
      if (idea || rejections > maxRetries) break; // done, or the retries were used up
      messages.push({ role: "user", content: results });
    }
    if (!idea && !errors.length) errors = [`no idea after ${maxSteps} steps`];
    return {
      ok: !!idea, idea, errors: idea ? [] : errors, steps, retried: rejections > 0, validFirstTry: !!idea && rejections === 0,
      usage: total, costUsd: costUsd(model, total), latencyMs: Date.now() - started, ttftMs: ttft, model, agent: true
    };
  }

  return { MAX_RETRIES, AGENT_TOOLS, runAgent, API_URL, PRICES, IDEA_SCHEMA, SYSTEM, validate, extractJson, check, buildUserPrompt, streamClaude, costUsd, generateIdea };
});
