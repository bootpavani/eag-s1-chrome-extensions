// End-to-end test: loads the real Theme Toggle extension and checks Dark / Light / Off on light and dark pages.
// Run from the repo root:  npm install  &&  npm test
const path = require("path");
const assert = require("assert");
const { chromium } = require("playwright");

const EXT = path.resolve(__dirname, "../theme-toggle");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const ctx = await chromium.launchPersistentContext("", {
    headless: true,
    channel: "chromium",
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`]
  });
  let [sw] = ctx.serviceWorkers();
  if (!sw) sw = await ctx.waitForEvent("serviceworker");

  const page = (bg) => `<!doctype html><meta charset="utf-8"><body style="background:${bg}"><h1>Hello</h1></body>`;
  await ctx.route("https://light.example/**", (r) => r.fulfill({ contentType: "text/html", body: page("#ffffff") }));
  await ctx.route("https://dark.example/**", (r) => r.fulfill({ contentType: "text/html", body: page("#111111") }));

  const setGlobal = (mode) => sw.evaluate((m) => chrome.storage.sync.set({ global: m, sites: {} }), mode);
  const p = await ctx.newPage();
  const inverted = () => p.evaluate(() => document.documentElement.classList.contains("tt-invert"));

  const cases = [
    ["light", "dark", true],   // light page + Dark  -> invert
    ["light", "light", false], // light page + Light -> leave alone
    ["dark", "light", true],   // dark page  + Light -> invert
    ["dark", "dark", false],   // dark page  + Dark  -> leave alone
    ["light", "off", false]    // Off never changes the page
  ];
  for (const [site, mode, expected] of cases) {
    await setGlobal(mode);
    await p.goto(`https://${site}.example/`);
    await sleep(500);
    assert.strictEqual(await inverted(), expected, `${site} page in ${mode} mode`);
    console.log(`✓ ${site} page, ${mode} mode -> ${expected ? "inverted" : "unchanged"}`);
  }

  // Per-site setting overrides the global one
  await sw.evaluate(() => chrome.storage.sync.set({ global: "off", sites: { "light.example": "dark" } }));
  await p.goto("https://light.example/");
  await sleep(500);
  assert.strictEqual(await inverted(), true, "per-site Dark should win over global Off");
  console.log("✓ per-site setting overrides the global default");

  await ctx.close();
  console.log("\nAll Theme Toggle tests passed.");
})().catch((e) => { console.error("✗", e.message); process.exit(1); });
