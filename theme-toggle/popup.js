const siteSeg = document.getElementById("site");
const globalSeg = document.getElementById("global");
let host = null;

function mark(seg, mode) {
  seg.querySelectorAll("button").forEach((b) =>
    b.classList.toggle("active", b.dataset.mode === mode)
  );
}

async function render() {
  const d = await chrome.storage.sync.get({ global: "off", sites: {} });
  mark(globalSeg, d.global);
  if (host) mark(siteSeg, d.sites[host] || "default");
}

async function init() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab && tab.url && /^https?:/.test(tab.url)) {
    host = new URL(tab.url).hostname;
    document.getElementById("host").textContent = "· " + host;
  } else {
    siteSeg.classList.add("disabled");
    document.getElementById("unsupported").hidden = false;
  }
  render();
}

siteSeg.addEventListener("click", async (e) => {
  const mode = e.target.closest("button")?.dataset.mode;
  if (!mode || !host) return;
  const d = await chrome.storage.sync.get({ sites: {} });
  if (mode === "default") delete d.sites[host];
  else d.sites[host] = mode;
  await chrome.storage.sync.set({ sites: d.sites });
  render();
});

globalSeg.addEventListener("click", async (e) => {
  const mode = e.target.closest("button")?.dataset.mode;
  if (!mode) return;
  await chrome.storage.sync.set({ global: mode });
  render();
});

init();
