importScripts("defaults.js", "llm.js");

function setup() {
  chrome.alarms.create("tick", { periodInMinutes: 1 });
}
chrome.runtime.onInstalled.addListener(setup);
chrome.runtime.onStartup.addListener(setup);

chrome.alarms.onAlarm.addListener((a) => {
  if (a.name === "tick") tick();
  if (a.name === "breakEnd") finishBreak();
});

const saveState = (state) => chrome.storage.local.set({ state });

function newDay(state) {
  const day = pbbDay();
  if (state.today !== day) {
    state.today = day;
    state.todayBreaks = [];
    state.usedSec = 0;
  }
}

// Runs every minute: counts screen time while the child is actively using Chrome.
async function tick() {
  const { settings, state } = await pbbGet();
  newDay(state);

  if (state.breakUntil && Date.now() >= state.breakUntil) return finishBreak();
  if (state.breakUntil || state.needsCheckin) return saveState(state);

  const idle = await chrome.idle.queryState(120);
  const win = await chrome.windows.getLastFocused().catch(() => null);
  // Count it if they're using Chrome, OR if a tab is playing sound (e.g. watching YouTube
  // without touching the mouse, which Chrome would otherwise treat as "idle").
  const audible = await chrome.tabs.query({ audible: true }).catch(() => []);
  const using = idle === "active" && win && win.focused;
  if (using || audible.length > 0) state.usedSec += 60;

  const p = settings.profiles[settings.profile];
  if (state.usedSec >= p.limit * 60) startBreak(state, settings);
  return saveState(state);
}

function startBreak(state, settings) {
  const p = settings.profiles[settings.profile];
  state.breakUntil = Date.now() + p.brk * 60000;
  state.usedSec = 0;
  state.needsCheckin = false;
  chrome.alarms.create("breakEnd", { when: state.breakUntil });
  chrome.notifications.create("pbb-break", {
    type: "basic",
    iconUrl: "icons/icon128.png",
    title: "Play Break Buddy",
    message: settings.profile === "little"
      ? "Play time! Go play with your friends! 🎉"
      : `Time for a ${p.brk}-minute play break. Go find your friends! 👟`,
    priority: 2
  });
}

async function finishBreak() {
  const { state } = await pbbGet();
  if (!state.breakUntil) return;
  state.breakUntil = 0;
  state.needsCheckin = true;
  await saveState(state);
  chrome.notifications.create("pbb-back", {
    type: "basic",
    iconUrl: "icons/icon128.png",
    title: "Welcome back! ⭐",
    message: "Tell Buddy what you played to earn your star.",
    priority: 1
  });
}

async function checkin(activity, friend) {
  const { state } = await pbbGet();
  if (!state.needsCheckin) return { earned: 0 };
  newDay(state);
  const earned = friend ? 2 : 1;
  state.stars += earned;
  state.needsCheckin = false;
  state.todayBreaks.push({ t: Date.now(), activity, friend: !!friend });
  state.history = [...(state.history || []), { day: pbbDay(), activity, friend: !!friend }].slice(-60);

  const today = pbbDay();
  if (state.lastPlayDay !== today) {
    state.streak = pbbStreak(state) + 1;
    state.lastPlayDay = today;
  }
  await saveState(state);
  return { earned, stars: state.stars };
}

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  (async () => {
    const { settings, state } = await pbbGet();
    switch (msg.type) {
      case "startBreak":
        newDay(state);
        startBreak(state, settings);
        await saveState(state);
        return reply({ ok: true });
      case "breakDone":
        await finishBreak();
        return reply({ ok: true });
      case "checkin":
        return reply(await checkin(msg.activity, msg.friend));
      case "parentEndBreak":
        if (msg.pin !== settings.pin) return reply({ ok: false });
        state.breakUntil = 0;
        state.needsCheckin = false;
        state.usedSec = 0;
        chrome.alarms.clear("breakEnd");
        await saveState(state);
        return reply({ ok: true });
      default:
        reply({ ok: false });
    }
  })();
  return true; // keep the channel open for the async reply
});

// ---------------- AI play ideas ----------------
// The content script never sees the API key: it opens a port, and this worker calls Claude and
// streams the text back. One call per break, shared by every open tab.
const aiJobs = new Map(); // breakUntil -> { text, result, error, ports:Set }

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== "ai-idea") return;
  port.onMessage.addListener((msg) => { if (msg.type === "start") startAiJob(port, msg.breakUntil); });
});

async function startAiJob(port, breakUntil) {
  const send = (m) => { try { port.postMessage(m); } catch (_) {} };
  let job = aiJobs.get(breakUntil);
  if (job) { // another tab already started it: replay what we have, then follow along
    if (job.text) send({ type: "text", full: job.text });
    if (job.result) return send({ type: "result", idea: job.result.idea, retried: job.result.retried });
    if (job.error) return send({ type: "error", message: job.error });
    job.ports.add(port);
    port.onDisconnect.addListener(() => job.ports.delete(port));
    return;
  }
  // Register the job BEFORE any await, so a second tab asking at the same moment joins this one.
  job = { text: "", result: null, error: null, ports: new Set([port]) };
  aiJobs.set(breakUntil, job);
  for (const k of aiJobs.keys()) if (k !== breakUntil) aiJobs.delete(k); // keep only the current break
  port.onDisconnect.addListener(() => job.ports.delete(port));
  const all = (m) => job.ports.forEach((p) => { try { p.postMessage(m); } catch (_) {} });

  const { settings } = await pbbGet();
  if (!settings.ai.enabled || !settings.ai.key) {
    job.error = "AI ideas are off";
    return all({ type: "error", message: job.error });
  }

  const p = settings.profiles[settings.profile];
  const ai = settings.ai;
  const ctx = { profile: settings.profile, setting: ai.setting, friends: ai.friends, breakMinutes: p.brk, equipment: ai.equipment };
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 30000);
  try {
    const r = await (ai.agent ? PBB_LLM.runAgent : PBB_LLM.generateIdea)({
      key: ai.key, model: ai.model, ctx, signal: ac.signal,
      executors: aiExecutors(), onStep: (s) => all({ type: "step", name: s.name }),
      extraCheck: (i) => (i.minutes > p.brk ? [`$.minutes: must be at most ${p.brk} for this break`] : []),
      onText: (_piece, full, attempt) => { job.text = full; all({ type: "text", full, attempt }); },
      onRetry: (errors) => all({ type: "retry", errors })
    });
    if (r.ok) { job.result = r; all({ type: "result", idea: r.idea, retried: r.retried }); }
    else { job.error = "The AI idea didn't pass the checks"; all({ type: "error", message: job.error }); }
  } catch (e) {
    job.error = e.name === "AbortError" ? "The AI took too long" : e.message;
    all({ type: "error", message: job.error });
  } finally { clearTimeout(timer); }
}

// Read-only tools the agent may call. None of them returns the API key or the PIN.
function aiExecutors() {
  return {
    async get_settings() {
      const { settings: s } = await pbbGet(); const p = s.profiles[s.profile];
      return { age_group: s.profile === "little" ? "5-year-old" : "12-year-old", screen_limit_minutes: p.limit, break_minutes: p.brk,
        friends_around: s.ai.friends, place: s.ai.setting, equipment: s.ai.equipment || "none" };
    },
    async get_screen_time() {
      const { state } = await pbbGet();
      return { minutes_used_this_session: Math.floor(state.usedSec / 60), breaks_today: (state.todayBreaks || []).length };
    },
    async get_play_history({ days } = {}) {
      const { state } = await pbbGet(); const n = Math.min(30, Math.max(1, days || 7));
      const cutoff = new Date(); cutoff.setDate(cutoff.getDate() - n);
      const recent = (state.history || []).filter((h) => h.day >= pbbDay(cutoff));
      return { recent, stars: state.stars, streak_days: pbbStreak(state) };
    }
  };
}
