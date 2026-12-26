// Shared defaults and helpers (used by background, popup and content script).
const PBB_DEFAULTS = {
  settings: {
    profile: "big", // "big" = 12-year-old, "little" = 5-year-old
    pin: "1234",
    ai: { enabled: false, agent: false, key: "", model: "claude-haiku-5-5", setting: "any", friends: 2, equipment: "a ball, a skipping rope, chalk" },
    profiles: {
      big: { limit: 30, brk: 15 },    // minutes of screen time, then minutes of play
      little: { limit: 15, brk: 10 }
    }
  },
  state: {
    usedSec: 0,          // screen time counted since the last break
    breakUntil: 0,       // timestamp when the current break ends (0 = no break)
    needsCheckin: false, // break finished, waiting for "what did you play?"
    stars: 0,
    streak: 0,
    lastPlayDay: "",
    today: "",
    todayBreaks: [],     // [{ t, activity, friend }]
    history: []          // last 60 check-ins across days: [{ day, activity, friend }]
  }
};

const PBB_ACTIVITIES = {
  big: [
    ["⚽", "Football"], ["🏏", "Cricket"], ["🚲", "Cycling"], ["🏃", "Tag / race"],
    ["🏸", "Badminton"], ["🙈", "Hide & seek"], ["🪢", "Skipping"], ["🏀", "Basketball"]
  ],
  little: [
    ["🙈", "Hide & seek"], ["🏃", "Running"], ["⚽", "Ball"],
    ["🛝", "Playground"], ["💃", "Dancing"], ["🧱", "Building"]
  ]
};

const PBB_IDEAS = {
  big: [
    "Challenge: play catch 20 times in a row without dropping the ball.",
    "Race a friend to the end of the street and back. Best of 3!",
    "Invent a brand-new game with a friend and give it a name.",
    "Quick cricket match: first to hit 3 boundaries wins.",
    "Cycle around the block twice with a friend.",
    "Skipping challenge: how many can you do in a row?",
    "Teach a younger kid a game you love."
  ],
  little: [
    "🙈 Play hide and seek!",
    "⚽ Kick a ball with a friend!",
    "🏃 Run and catch!",
    "🛝 Go to the slide!",
    "💃 Dance with a friend!"
  ]
};

function pbbDay(d = new Date()) {
  return d.toLocaleDateString("en-CA"); // YYYY-MM-DD in local time
}

async function pbbGet() {
  const d = await chrome.storage.local.get(["settings", "state"]);
  const s = d.settings || {};
  return {
    settings: {
      ...PBB_DEFAULTS.settings,
      ...s,
      ai: { ...PBB_DEFAULTS.settings.ai, ...(s.ai || {}) },
      profiles: {
        big: { ...PBB_DEFAULTS.settings.profiles.big, ...(s.profiles || {}).big },
        little: { ...PBB_DEFAULTS.settings.profiles.little, ...(s.profiles || {}).little }
      }
    },
    state: { ...PBB_DEFAULTS.state, ...(d.state || {}) }
  };
}

function pbbStreak(state) {
  // A streak only counts if the last play day was today or yesterday.
  const y = new Date(); y.setDate(y.getDate() - 1);
  return state.lastPlayDay === pbbDay() || state.lastPlayDay === pbbDay(y) ? state.streak : 0;
}
