(() => {
  const host = location.hostname;
  const root = document.documentElement;
  let mode = "off";

  function luminance(color) {
    const m = color.match(/[\d.]+/g);
    if (!m) return null;
    const [r, g, b, a = 1] = m.map(Number);
    if (a < 0.1) return null; // transparent
    return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  }

  // Check the page's *original* background (with our classes removed).
  function pageIsDark() {
    const had = root.className;
    root.classList.remove("tt-invert", "tt-nobg");
    let dark = false;
    let rootTransparent = true;
    for (const el of [document.body, root]) {
      if (!el) continue;
      const l = luminance(getComputedStyle(el).backgroundColor);
      if (el === root && l !== null) rootTransparent = false;
      if (l !== null) { dark = l < 0.5; break; }
    }
    root.className = had;
    return { dark, rootTransparent };
  }

  function apply() {
    if (mode === "off") {
      root.classList.remove("tt-invert", "tt-nobg");
      return;
    }
    let invert;
    let nobg = true;
    if (!document.body) {
      // Before the body exists: assume a light page (most are) to avoid a flash.
      invert = mode === "dark";
    } else {
      const info = pageIsDark();
      nobg = info.rootTransparent;
      invert = mode === "dark" ? !info.dark : info.dark;
    }
    root.classList.toggle("tt-invert", invert);
    root.classList.toggle("tt-nobg", invert && nobg);
  }

  function load() {
    chrome.storage.sync.get({ global: "off", sites: {} }, (d) => {
      mode = d.sites[host] || d.global;
      apply();
    });
  }

  load();
  chrome.storage.onChanged.addListener(load);
  document.addEventListener("DOMContentLoaded", apply);
  window.addEventListener("load", apply);
})();
