// Shows the play-break screen and the "what did you play?" check-in on top of any web page.
(() => {
  if (window.top !== window) return;

  let host = null, root = null, timer = null;
  let screenKey = "";   // which screen is showing, so we don't re-render every minute
  let holding = false;  // keep the reward screen up for a moment
  let onBreak = false;
  let aiPort = null;

  // During a break, any video or audio that tries to start (space bar, YouTube autoplay) is paused again.
  document.addEventListener("play", (e) => { if (onBreak) try { e.target.pause(); } catch (_) {} }, true);
  document.addEventListener("fullscreenchange", () => {
    if (onBreak && document.fullscreenElement) document.exitFullscreen().catch(() => {});
  });

  const CSS = `
    :host { all: initial; }
    .wrap { position: fixed; inset: 0; z-index: 2147483647; display: flex; align-items: center;
      justify-content: center; background: linear-gradient(160deg, #fde68a, #86efac 55%, #67e8f9);
      font-family: "Comic Sans MS", "Chalkboard SE", "Segoe UI", system-ui, sans-serif; color: #1f2937;
      overflow: auto; }
    .card { background: #fff; border-radius: 28px; padding: 28px 32px; width: min(540px, calc(100% - 32px));
      text-align: center; box-shadow: 0 20px 60px rgba(0,0,0,.18); box-sizing: border-box; margin: 16px; }
    .buddy { font-size: 84px; line-height: 1; display: inline-block; animation: bounce 1.2s ease-in-out infinite; }
    @keyframes bounce { 50% { transform: translateY(-12px); } }
    h1 { font-size: 30px; margin: 12px 0 4px; }
    .sub { font-size: 17px; color: #4b5563; margin: 0 0 8px; }
    .time { font-size: 64px; font-weight: 800; color: #16a34a; font-variant-numeric: tabular-nums; margin: 6px 0; }
    .idea { background: #f0fdf4; border: 2px dashed #86efac; border-radius: 16px; padding: 12px 14px;
      font-size: 18px; margin: 12px 0 4px; }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(110px, 1fr)); gap: 10px; margin: 16px 0 10px; }
    .act { border: 2px solid #e5e7eb; background: #fff; border-radius: 16px; padding: 12px 6px; font: inherit;
      font-size: 14px; cursor: pointer; color: inherit; }
    .act span { display: block; font-size: 34px; margin-bottom: 4px; }
    .act:hover { border-color: #22c55e; background: #f0fdf4; transform: translateY(-2px); }
    .friend { display: inline-flex; align-items: center; gap: 8px; font-size: 16px; cursor: pointer;
      background: #fef3c7; padding: 8px 14px; border-radius: 999px; }
    .friend input { width: 20px; height: 20px; }
    .parent { margin-top: 18px; font-size: 12px; color: #6b7280; }
    .link { background: none; border: 0; color: #6b7280; text-decoration: underline; cursor: pointer; font: inherit; }
    .pinrow { display: none; gap: 6px; justify-content: center; margin-top: 8px; }
    .pinrow.show { display: flex; }
    .pinrow input { width: 90px; padding: 6px 8px; border: 1px solid #d1d5db; border-radius: 8px; font: inherit; }
    .pinrow button { padding: 6px 12px; border: 0; border-radius: 8px; background: #374151; color: #fff; cursor: pointer; font: inherit; }
    .err { color: #dc2626; font-size: 12px; min-height: 16px; margin-top: 4px; }
    .reward { font-size: 72px; margin: 8px 0; }
    .aihead { font-size: 14px; color: #15803d; margin-bottom: 6px; }
    .stream { font: 12px/1.4 ui-monospace, Consolas, monospace; color: #4b5563; text-align: left; max-height: 84px;
      overflow: hidden; white-space: pre-wrap; word-break: break-word; }
    .aititle { font-size: 22px; font-weight: 700; }
    .aimeta { font-size: 14px; color: #4b5563; margin: 2px 0 8px; }
    .aisteps { text-align: left; margin: 6px 0 6px 22px; padding: 0; font-size: 16px; }
    .aisteps li { margin: 3px 0; }
    .aitip { font-size: 13px; color: #92400e; background: #fef3c7; border-radius: 10px; padding: 6px 10px; margin-top: 6px; }
    .little .aititle { font-size: 32px; }
    .little .aisteps { font-size: 22px; }
    .little h1 { font-size: 42px; }
    .little .time { font-size: 84px; }
    .little .idea { font-size: 26px; }
    .little .act span { font-size: 54px; }
  `;

  function mount() {
    if (host) return;
    host = document.createElement("div");
    host.id = "play-break-buddy";
    root = host.attachShadow({ mode: "closed" });
    document.documentElement.appendChild(host);
  }

  function unmount() {
    clearInterval(timer);
    if (aiPort) { try { aiPort.disconnect(); } catch (_) {} aiPort = null; }
    if (host) host.remove();
    host = root = null;
    screenKey = "";
  }

  const fmt = (ms) => {
    const s = Math.max(0, Math.ceil(ms / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  };

  function draw(html, little) {
    mount();
    root.innerHTML = `<style>${CSS}</style><div class="wrap ${little ? "little" : ""}"><div class="card">${html}</div></div>`;
  }

  function showBreak(settings, state, fresh) {
    const little = settings.profile === "little";
    const ideas = PBB_IDEAS[settings.profile];
    const idea = ideas[state.breakUntil % ideas.length]; // same idea on every tab
    draw(`
      <div class="buddy">🦊</div>
      <h1>${little ? "Play time! 🎉" : "Time for a play break!"}</h1>
      <p class="sub">${little ? "Go play with your friends!" : "Screens off. Go find your friends 👟"}</p>
      <div class="time" id="time">${fmt(state.breakUntil - Date.now())}</div>
      <div class="idea" id="idea">${idea}</div>
      <div class="parent">
        <button class="link" id="grown">Grown-up: end break early</button>
        <div class="pinrow" id="pinrow"><input id="pin" type="password" inputmode="numeric" placeholder="PIN"><button id="ok">OK</button></div>
        <div class="err" id="err"></div>
      </div>`, little);

    // Leave fullscreen (otherwise a fullscreen video hides the break screen) and pause media.
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    document.querySelectorAll("video, audio").forEach((m) => { try { m.pause(); } catch (_) {} });
    onBreak = true;

    const $ = (id) => root.getElementById(id);
    $("grown").onclick = () => { $("pinrow").classList.add("show"); $("pin").focus(); };
    const tryPin = () => chrome.runtime.sendMessage({ type: "parentEndBreak", pin: $("pin").value }, (r) => {
      if (!r || !r.ok) $("err").textContent = "That PIN isn't right.";
    });
    $("ok").onclick = tryPin;
    $("pin").onkeydown = (e) => { if (e.key === "Enter") tryPin(); };
    startAI(settings, state, $("idea"), idea, little);

    clearInterval(timer);
    timer = setInterval(() => {
      const left = state.breakUntil - Date.now();
      if (!root) return clearInterval(timer);
      $("time").textContent = fmt(left);
      if (left <= 0) { clearInterval(timer); chrome.runtime.sendMessage({ type: "breakDone" }); }
    }, 1000);

    // Say it out loud for the little one, who may not read yet.
    if (fresh && little && document.visibilityState === "visible" && "speechSynthesis" in window) {
      try { speechSynthesis.speak(new SpeechSynthesisUtterance("Play time! Go play with your friends!")); } catch (_) {}
    }
  }

  // Ask the background worker for an AI play idea. The reply streams in as raw text, then the checked
  // idea replaces it. Anything model-written is inserted with textContent, never as HTML.
  function startAI(settings, state, box, fallback, little) {
    if (aiPort) { try { aiPort.disconnect(); } catch (_) {} aiPort = null; }
    if (!(settings.ai && settings.ai.enabled && settings.ai.key)) return;
    box.innerHTML = "";
    const head = document.createElement("div"); head.className = "aihead"; head.textContent = "🤖 Buddy is thinking up a new game…";
    const stream = document.createElement("div"); stream.className = "stream";
    box.append(head, stream);
    const port = chrome.runtime.connect({ name: "ai-idea" });
    aiPort = port;
    port.onMessage.addListener((m) => {
      if (m.type === "text") stream.textContent = m.full;
      else if (m.type === "step") head.textContent = ({ get_settings: "🔍 Buddy is checking the settings…", get_screen_time: "⏱️ Buddy is checking screen time…",
        get_play_history: "📖 Buddy is looking at past games…", propose_idea: "💡 Buddy is writing the idea…" })[m.name] || "🤖 Buddy is working…";
      else if (m.type === "retry") head.textContent = "🤖 Checking the idea… trying once more";
      else if (m.type === "result") renderIdea(box, m.idea, little);
      else if (m.type === "error") box.textContent = fallback; // always fall back to the built-in idea
    });
    port.postMessage({ type: "start", breakUntil: state.breakUntil });
  }

  function renderIdea(box, idea, little) {
    const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    box.innerHTML = "";
    box.append(el("div", "aititle", `${idea.emoji} ${idea.title}`));
    if (!little) {
      const eq = idea.equipment.length ? ` · needs: ${idea.equipment.join(", ")}` : " · no equipment";
      box.append(el("div", "aimeta", `${idea.players} players · ${idea.minutes} min · ${idea.setting}${eq}`));
    }
    const ol = el("ol", "aisteps");
    idea.steps.forEach((s) => ol.append(el("li", null, s)));
    box.append(ol);
    if (!little) box.append(el("div", "aitip", `⚠️ ${idea.safety_tip}`));
  }

  function showCheckin(settings) {
    onBreak = false;
    const little = settings.profile === "little";
    const acts = PBB_ACTIVITIES[settings.profile];
    draw(`
      <div class="buddy">🦊</div>
      <h1>${little ? "Welcome back! 👋" : "Welcome back!"}</h1>
      <p class="sub">${little ? "What did you play?" : "What did you play? Pick one to earn your star ⭐"}</p>
      <div class="grid">${acts.map(([e, n]) => `<button class="act" data-a="${n}"><span>${e}</span>${n}</button>`).join("")}</div>
      <label class="friend"><input type="checkbox" id="friend"> 🧑‍🤝‍🧑 ${little ? "With a friend!" : "I played with a friend (2× stars)"}</label>`, little);

    root.querySelectorAll(".act").forEach((b) => {
      b.onclick = () => {
        const friend = root.getElementById("friend").checked;
        holding = true;
        chrome.runtime.sendMessage({ type: "checkin", activity: b.dataset.a, friend }, (r) => {
          const earned = (r && r.earned) || 0;
          draw(`
            <div class="reward">${"⭐".repeat(Math.max(1, earned))}</div>
            <h1>+${earned} star${earned === 1 ? "" : "s"}!</h1>
            <p class="sub">${friend ? "Playing together is the best! " : ""}Great job, see you next break.</p>`, little);
          setTimeout(() => { holding = false; sync(false); }, 2200);
        });
      };
    });
  }

  async function sync(fresh) {
    if (holding) return;
    const { settings, state } = await pbbGet();
    if (state.breakUntil && state.breakUntil > Date.now()) {
      const key = "break:" + state.breakUntil + settings.profile;
      if (key !== screenKey) { screenKey = key; showBreak(settings, state, fresh); }
    } else if (state.needsCheckin || state.breakUntil) {
      if (state.breakUntil) chrome.runtime.sendMessage({ type: "breakDone" });
      if (screenKey !== "checkin") { screenKey = "checkin"; showCheckin(settings); }
    } else {
      onBreak = false;
      if (host) unmount();
    }
  }

  sync(false);
  chrome.storage.onChanged.addListener(() => sync(true));
  document.addEventListener("visibilitychange", () => { if (!document.hidden) sync(false); });
})();
