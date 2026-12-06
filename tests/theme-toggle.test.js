// Automated tests for Theme Toggle. IDs match docs/test-cases.md.
// Run from the repo root:  npm install  &&  npm run test:theme
const path = require("path");
const assert = require("assert");
const { launchWithExtension, createSuite, sleep } = require("./helpers");

const EXT = path.resolve(__dirname, "../theme-toggle");
const IMG = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="red"/></svg>');
const page = (style, extra = "") =>
  `<!doctype html><meta charset="utf-8"><body style="${style}"><h1>Hello</h1>${extra}</body>`;
const SITES = {
  "light.example": page("background:#ffffff"),
  "dark.example": page("background:#111111;color:#eee"),
  "plain.example": page(""), // no background set at all
  "img.example": page("background:#ffffff", `<img id="pic" src="${IMG}">`)
};

(async () => {
  const { ctx, sw, id } = await launchWithExtension(EXT);
  for (const [host, body] of Object.entries(SITES)) {
    await ctx.route(`https://${host}/**`, (r) => r.fulfill({ contentType: "text/html; charset=utf-8", body }));
  }
  const p = await ctx.newPage();
  const setSync = (data) => sw.evaluate((d) => chrome.storage.sync.set(d), data);
  const getSync = () => sw.evaluate(() => chrome.storage.sync.get(null));
  const hasClass = (c) => p.evaluate((c) => document.documentElement.classList.contains(c), c);
  const open = async (host) => { await p.goto(`https://${host}/`); await sleep(400); };

  const suite = createSuite("Theme Toggle");
  suite.beforeEach(async () => { await sw.evaluate(() => chrome.storage.sync.clear()); });

  // --- Theme logic ---
  const matrix = [
    ["TT-01", "light", "dark", true],
    ["TT-02", "light", "light", false],
    ["TT-03", "dark", "light", true],
    ["TT-04", "dark", "dark", false],
    ["TT-05", "light", "off", false]
  ];
  for (const [tid, site, mode, expected] of matrix) {
    suite.test(`${tid} ${site} page in ${mode} mode is ${expected ? "inverted" : "unchanged"}`, async () => {
      await setSync({ global: mode, sites: {} });
      await open(`${site}.example`);
      assert.strictEqual(await hasClass("tt-invert"), expected);
    });
  }

  suite.test("TT-06 per-site setting overrides the global default", async () => {
    await setSync({ global: "off", sites: { "light.example": "dark" } });
    await open("light.example");
    assert.ok(await hasClass("tt-invert"));
  });

  suite.test("TT-07 'Default' (no per-site entry) falls back to the global setting", async () => {
    await setSync({ global: "dark", sites: { "other.example": "off" } });
    await open("light.example");
    assert.ok(await hasClass("tt-invert"));
  });

  suite.test("TT-08 changing the setting updates an open page without reloading", async () => {
    await setSync({ global: "off", sites: {} });
    await open("light.example");
    assert.ok(!(await hasClass("tt-invert")));
    await setSync({ global: "dark" });
    await sleep(300);
    assert.ok(await hasClass("tt-invert"), "should turn dark live");
    await setSync({ global: "off" });
    await sleep(300);
    assert.ok(!(await hasClass("tt-invert")), "should turn back off live");
  });

  suite.test("TT-09 images are inverted back so they keep their real colours", async () => {
    await setSync({ global: "dark", sites: {} });
    await open("img.example");
    const filter = await p.evaluate(() => getComputedStyle(document.getElementById("pic")).filter);
    assert.match(filter, /invert\(1\)/);
  });

  suite.test("TT-10 a page with no background colour gets a white base before inverting", async () => {
    await setSync({ global: "dark", sites: {} });
    await open("plain.example");
    assert.ok(await hasClass("tt-invert"));
    assert.ok(await hasClass("tt-nobg"));
  });

  // --- Popup ---
  suite.test("TT-11 popup 'all sites' buttons save the choice and highlight it", async () => {
    const pop = await ctx.newPage();
    await pop.goto(`chrome-extension://${id}/popup.html`);
    await pop.click('#global button[data-mode="light"]');
    await sleep(300);
    assert.strictEqual((await getSync()).global, "light");
    assert.ok(await pop.locator('#global button[data-mode="light"]').evaluate((b) => b.classList.contains("active")));
    await pop.close();
  });

  suite.test("TT-12 popup disables 'this site' buttons on pages extensions can't change", async () => {
    const pop = await ctx.newPage(); // the active tab is the extension page itself, not a website
    await pop.goto(`chrome-extension://${id}/popup.html`);
    await sleep(300);
    assert.ok(await pop.locator("#site").evaluate((e) => e.classList.contains("disabled")));
    assert.ok(await pop.locator("#unsupported").isVisible());
    await pop.close();
  });

  const failed = await suite.run();
  await ctx.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
