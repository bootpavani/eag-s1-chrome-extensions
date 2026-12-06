# Learnings: Chrome extensions (Manifest V3)

These are things that came up while building and testing these two extensions. Add your own as you go.

## Extension basics

- **`manifest.json` must sit at the top of the folder you load.** "Manifest file is missing or unreadable" usually means a nested folder: Windows "Extract All" creates `play-break-buddy\play-break-buddy\`.
- **MV3 background scripts are service workers.** They go to sleep when not in use, so timers kept in variables are lost. Use `chrome.alarms` for anything periodic and keep state in `chrome.storage`.
- **`chrome.storage.sync` vs `local`.** `sync` follows the user's Chrome profile but has small quotas, which suits a few settings. `local` is bigger and stays on one computer, which suits counters and logs.
- **`importScripts()`** lets the service worker share a file (`defaults.js`) with the popup and the content script.
- **Content scripts don't run everywhere.** `chrome://` pages, the Chrome Web Store and the New Tab page are off-limits, so use a notification as a fallback.

## Content scripts and pages

- **Isolated worlds.** A content script shares the page's DOM but not its JavaScript objects. A test that replaced `video.pause` in the page didn't affect the extension's own call.
- **Shadow DOM** (`attachShadow({mode: "closed"})`) stops the website's CSS from breaking the overlay, and stops the overlay's CSS from leaking into the site.
- **Fullscreen beats z-index.** A fullscreen video sits in the browser's "top layer" above every element, so call `document.exitFullscreen()` before showing an overlay.
- **Media events don't bubble, but they can be captured.** `document.addEventListener("play", handler, true)` catches every video that starts, including YouTube's.
- **Always set a charset.** A page served without `<meta charset="utf-8">` shows emoji as garbled characters.

## Measuring screen time

- **`chrome.idle` only knows about mouse and keyboard.** Someone watching a video counts as "idle" after a while. Also counting tabs that are playing sound (`chrome.tabs.query({ audible: true })`) fixes this without the `tabs` permission.
- **A browser can't see physical play.** The check-in is based on trust, which is a design choice and not a bug.

## Testing

- **Playwright can load a real extension:** `launchPersistentContext` with `--load-extension` and the new headless mode (`channel: "chromium"`).
- **`page.route()`** serves fake websites, so tests don't depend on the internet.
- **The service worker can be driven directly** with `sw.evaluate(...)`, for example to fast-forward a break instead of waiting 15 minutes.
