// Shared helpers for the extension tests: launch Chromium with an extension, and a tiny test runner.
const { chromium } = require("playwright");

async function launchWithExtension(extDir, extraArgs = []) {
  const ctx = await chromium.launchPersistentContext("", {
    headless: true,
    channel: "chromium", // the new headless mode, which supports extensions
    viewport: { width: 1280, height: 720 },
    args: [`--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`, ...extraArgs]
  });
  let [sw] = ctx.serviceWorkers();
  if (!sw) sw = await ctx.waitForEvent("serviceworker");
  const id = sw.url().split("/")[2];
  return { ctx, sw, id };
}

// Minimal runner: tests keep running after a failure, and a summary is printed at the end.
function createSuite(title) {
  const tests = [];
  let beforeEach = async () => {};
  return {
    test: (name, fn) => tests.push([name, fn]),
    beforeEach: (fn) => { beforeEach = fn; },
    async run() {
      console.log(`\n${title}`);
      let passed = 0, failed = 0;
      for (const [name, fn] of tests) {
        try {
          await beforeEach();
          await fn();
          passed++;
          console.log(`  ✓ ${name}`);
        } catch (e) {
          failed++;
          console.log(`  ✗ ${name}\n      ${e.message.split("\n")[0]}`);
        }
      }
      console.log(`\n  ${passed} passed, ${failed} failed`);
      return failed;
    }
  };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

module.exports = { launchWithExtension, createSuite, sleep };
