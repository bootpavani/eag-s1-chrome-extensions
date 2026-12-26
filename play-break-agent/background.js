// When the break timer (a Chrome alarm) rings, show a notification and clear the active break.
chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== "playbreak") return;
  const { activeBreak } = await chrome.storage.local.get("activeBreak");
  chrome.notifications.create("playbreak-done", {
    type: "basic",
    iconUrl: "icon.png",
    title: "Break over! ⏰",
    message: activeBreak ? `Your ${activeBreak.duration_minutes}-minute break (${activeBreak.activity}) is done.` : "Your break is done.",
    priority: 2
  });
  await chrome.storage.local.remove("activeBreak");
});
