// The baseline task set: 12 requests the extension really makes (age x place x friends x break length x equipment).
// A task is a SUCCESS only if the reply is valid against the schema (after at most one retry)
// AND the idea respects what was asked. `taskErrors` is that second check.
const tasks = [
  { id: "T01", ctx: { profile: "big", setting: "outdoor", friends: 3, breakMinutes: 15, equipment: "a football, cones" } },
  { id: "T02", ctx: { profile: "big", setting: "indoor", friends: 2, breakMinutes: 15, equipment: "none" } },
  { id: "T03", ctx: { profile: "big", setting: "any", friends: 1, breakMinutes: 10, equipment: "a skipping rope" } },
  { id: "T04", ctx: { profile: "big", setting: "outdoor", friends: 6, breakMinutes: 30, equipment: "a cricket bat, a tennis ball, stumps" } },
  { id: "T05", ctx: { profile: "big", setting: "indoor", friends: 4, breakMinutes: 20, equipment: "cushions, a deck of cards" } },
  { id: "T06", ctx: { profile: "big", setting: "any", friends: 2, breakMinutes: 15, equipment: "chalk, a ball", avoid: ["Hopscotch", "Tag"] } },
  { id: "T07", ctx: { profile: "little", setting: "outdoor", friends: 2, breakMinutes: 10, equipment: "a ball" } },
  { id: "T08", ctx: { profile: "little", setting: "indoor", friends: 1, breakMinutes: 10, equipment: "none" } },
  { id: "T09", ctx: { profile: "little", setting: "any", friends: 3, breakMinutes: 10, equipment: "chalk" } },
  { id: "T10", ctx: { profile: "little", setting: "indoor", friends: 2, breakMinutes: 5, equipment: "soft toys" } },
  { id: "T11", ctx: { profile: "little", setting: "outdoor", friends: 4, breakMinutes: 15, equipment: "none" } },
  { id: "T12", ctx: { profile: "little", setting: "any", friends: 1, breakMinutes: 10, equipment: "a bucket, bean bags", avoid: ["Hide and seek"] } }
];

function taskErrors(idea, ctx) {
  const e = [];
  if (ctx.setting !== "any" && idea.setting !== ctx.setting) e.push(`setting is ${idea.setting}, wanted ${ctx.setting}`);
  if (idea.players > ctx.friends + 1) e.push(`${idea.players} players but only ${ctx.friends + 1} are there`);
  if (idea.minutes > ctx.breakMinutes) e.push(`${idea.minutes} min is longer than the ${ctx.breakMinutes}-min break`);
  const have = (ctx.equipment || "none").toLowerCase();
  if (have === "none" && idea.equipment.length) e.push(`needs equipment (${idea.equipment.join(", ")}) but none is available`);
  else if (have !== "none") {
    const words = have.split(/[^a-z]+/).filter((w) => w.length > 2 && !["and", "the", "some"].includes(w));
    for (const item of idea.equipment) {
      const it = item.toLowerCase();
      if (!words.some((w) => it.includes(w.replace(/s$/, "")))) e.push(`"${item}" is not in the available equipment`);
    }
  }
  if (ctx.profile === "little") {
    if (idea.steps.length > 3) e.push(`${idea.steps.length} steps (max 3 for a 5-year-old)`);
    const avg = idea.steps.reduce((n, s) => n + s.length, 0) / idea.steps.length;
    if (avg > 70) e.push(`steps are too long for a 5-year-old (avg ${Math.round(avg)} characters)`);
  }
  for (const a of ctx.avoid || []) if (idea.title.toLowerCase().includes(a.toLowerCase())) e.push(`repeats "${a}"`);
  return e;
}

module.exports = { tasks, taskErrors };
