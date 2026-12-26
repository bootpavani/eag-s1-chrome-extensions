const $ = (id) => document.getElementById(id);
let ticker = null;

async function render() {
  const { settings, state } = await pbbGet();
  const little = settings.profile === "little";
  const p = settings.profiles[settings.profile];
  const today = state.today === pbbDay();

  $("mode").textContent = little ? "👧 Little kid mode" : "🧒 Big kid mode";
  $("stars").textContent = state.stars;
  $("streak").textContent = pbbStreak(state);
  $("breaks").textContent = today ? state.todayBreaks.length : 0;

  clearInterval(ticker);
  const onBreak = state.breakUntil && state.breakUntil > Date.now();
  $("playNow").disabled = onBreak || state.needsCheckin;
  $("checkin").hidden = !state.needsCheckin;

  if (onBreak) {
    const draw = () => {
      const s = Math.max(0, Math.ceil((state.breakUntil - Date.now()) / 1000));
      $("status").innerHTML = `<div class="big">On a play break 🎉</div>
        <div class="count">${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}</div>
        <div class="small">Go play! Buddy will welcome you back.</div>`;
    };
    draw();
    ticker = setInterval(draw, 1000);
  } else if (state.needsCheckin) {
    $("status").innerHTML = `<div class="big">Break finished! ⭐</div><div class="small">Check in below to earn your star.</div>`;
  } else {
    const used = Math.floor(state.usedSec / 60);
    const left = Math.max(0, p.limit - used);
    const pct = Math.min(100, (state.usedSec / (p.limit * 60)) * 100);
    $("status").innerHTML = `<div class="big">${left} min until play time</div>
      <div class="bar"><div style="width:${pct}%"></div></div>
      <div class="small">${used} of ${p.limit} min screen time · then ${p.brk} min of play</div>`;
  }

  $("acts").innerHTML = PBB_ACTIVITIES[settings.profile]
    .map(([e, n]) => `<button data-a="${n}"><span>${e}</span>${n}</button>`).join("");
}

$("acts").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  chrome.runtime.sendMessage({ type: "checkin", activity: b.dataset.a, friend: $("friend").checked }, render);
});

$("playNow").onclick = () => chrome.runtime.sendMessage({ type: "startBreak" }, render);

// ---- Grown-up settings ----
async function unlock() {
  const { settings } = await pbbGet();
  if ($("pin").value !== settings.pin) { $("pinErr").textContent = "That PIN isn't right."; return; }
  $("pinErr").textContent = "";
  $("lock").hidden = true;
  $("settings").hidden = false;
  $("profile").value = settings.profile;
  $("bigLimit").value = settings.profiles.big.limit;
  $("bigBrk").value = settings.profiles.big.brk;
  $("littleLimit").value = settings.profiles.little.limit;
  $("littleBrk").value = settings.profiles.little.brk;
  const ai = settings.ai;
  $("aiOn").checked = ai.enabled;
  $("aiAgent").checked = ai.agent;
  $("aiModel").value = ai.model;
  $("aiSetting").value = ai.setting;
  $("aiFriends").value = ai.friends;
  $("aiEquip").value = ai.equipment;
  $("aiState").textContent = ai.key ? "A key is saved on this computer." : "No key saved yet.";
}
$("unlock").onclick = unlock;
$("pin").onkeydown = (e) => { if (e.key === "Enter") unlock(); };

const num = (id, fallback) => {
  const v = parseInt($(id).value, 10);
  return Number.isFinite(v) && v > 0 ? v : fallback;
};

$("settings").onsubmit = async (e) => {
  e.preventDefault();
  const { settings } = await pbbGet();
  const newPin = $("newPin").value.trim();
  const next = {
    profile: $("profile").value,
    pin: newPin || settings.pin,
    ai: {
      enabled: $("aiOn").checked,
      agent: $("aiAgent").checked,
      key: $("aiKey").value.trim() || settings.ai.key,
      model: $("aiModel").value,
      setting: $("aiSetting").value,
      friends: num("aiFriends", 2),
      equipment: $("aiEquip").value.trim()
    },
    profiles: {
      big: { limit: num("bigLimit", 30), brk: num("bigBrk", 15) },
      little: { limit: num("littleLimit", 15), brk: num("littleBrk", 10) }
    }
  };
  await chrome.storage.local.set({ settings: next });
  $("newPin").value = "";
  $("aiKey").value = "";
  $("aiState").textContent = next.ai.key ? "A key is saved on this computer." : "No key saved yet.";
  $("saved").textContent = "Saved ✓";
  setTimeout(() => ($("saved").textContent = ""), 1500);
  render();
};

$("reset").onclick = async () => {
  if (!confirm("Reset stars and streak to zero?")) return;
  const { state } = await pbbGet();
  Object.assign(state, { stars: 0, streak: 0, lastPlayDay: "", todayBreaks: [] });
  await chrome.storage.local.set({ state });
  render();
};

chrome.storage.onChanged.addListener(render);
render();
