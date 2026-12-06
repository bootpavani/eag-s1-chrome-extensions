const ORDER = ["dark", "light", "off"];

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== "cycle-theme") return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.url || !/^https?:/.test(tab.url)) return;
  const host = new URL(tab.url).hostname;

  const d = await chrome.storage.sync.get({ global: "off", sites: {} });
  const current = d.sites[host] || d.global;
  const next = ORDER[(ORDER.indexOf(current) + 1) % ORDER.length];
  d.sites[host] = next;
  await chrome.storage.sync.set({ sites: d.sites });
});
