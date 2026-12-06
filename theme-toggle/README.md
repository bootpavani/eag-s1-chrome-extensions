# Theme Toggle 🌓

A Chrome extension that switches any web page between **Dark**, **Light** or **Off** (the original look).

![Before and after](../media/theme-toggle-before-after.png)

## Features

- **Dark:** turns light pages dark. Pages that are already dark are left alone.
- **Light:** turns dark pages light. Pages that are already light are left alone.
- **Off:** shows the page exactly as the site designed it.
- **Per-site and global settings:** set a default for every site, then override it for individual sites.
- **Keyboard shortcut:** `Alt+Shift+D` cycles the current site through Dark → Light → Off.
- **Synced settings:** settings are stored with `chrome.storage.sync`, so they follow your Chrome profile to other computers.

## How it works

`content.js` checks the page's real background colour, works out its brightness and decides whether the page needs flipping for the chosen mode. Flipping applies `filter: invert(1) hue-rotate(180deg)` to the whole page. Images, videos, canvases and iframes are inverted a second time so they look normal again.

| File | Purpose |
|---|---|
| `manifest.json` | MV3 manifest. Permissions: `storage`, `activeTab` |
| `content.js` | Detects light or dark pages and applies or removes the theme |
| `theme.css` | The invert filter and the media exceptions |
| `popup.*` | Buttons for this site and for all sites |
| `background.js` | Handles the keyboard shortcut |

## Install

On `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and choose this `theme-toggle` folder (the one that contains `manifest.json`).

## Limitations

- Chrome doesn't let extensions run on `chrome://` pages or the Chrome Web Store.
- Inverting colours is fast and works on every site, but a few brand colours, CSS gradients and emoji come out slightly shifted.
