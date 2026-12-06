# Play Break Buddy 🦊

A Chrome extension that nudges kids (around 12 and 5 years old) to step away from the screen and play physically with friends.

## How it works

1. **Screen-time timer.** The extension counts minutes while the child is actively using Chrome. Idle time and time when Chrome isn't in focus are not counted.
2. **Play break.** When the limit is reached, a friendly fox covers every web page with a countdown and a play idea. Videos are paused and a notification appears.
3. **Check-in.** When the break ends, the child picks what they played and earns a ⭐. Playing with a friend earns 2 ⭐.
4. **Rewards.** The popup shows total stars, a daily play streak and the number of breaks today.
5. **Grown-up controls.** Time limits, break length, which child is using the computer, the PIN and a star reset all sit behind a PIN (default `1234`). A grown-up can also end a break early with the PIN.

| | Big kid (≈12) | Little kid (≈5) |
|---|---|---|
| Default screen time | 30 min | 15 min |
| Default play break | 15 min | 10 min |
| Break screen | Challenge ideas, text | Big emoji and short words, read aloud |

## Install (developer mode)

1. Unzip and open `chrome://extensions`.
2. Turn on **Developer mode**.
3. Click **Load unpacked** and choose the `play-break-buddy` folder.
4. Pin the extension from the puzzle-piece menu.

**Quick demo:** open the popup, go to **Grown-ups**, unlock with `1234`, set screen time to `1` and play break to `1`. You can also click **Take a play break now**.

## Files

| File | Purpose |
|---|---|
| `manifest.json` | MV3 manifest. Permissions: `storage`, `alarms`, `notifications`, `idle` |
| `defaults.js` | Shared default settings, activities, play ideas and helpers |
| `background.js` | Service worker: one-minute timer, starting and finishing breaks, stars and streaks |
| `content.js` | Break screen and check-in overlay, built in a Shadow DOM so page styles can't affect it |
| `popup.*` | Status, stats, check-in and grown-up settings |

## YouTube and videos

- Watching counts as screen time. Any tab playing sound is counted, even if the child isn't touching the mouse or keyboard.
- When a break starts, the extension leaves fullscreen and pauses every video. Any attempt to restart a video during the break (space bar, autoplay) is paused again.
- This only covers YouTube in Chrome on this computer. It can't see the YouTube app on a phone or TV.

## Limitations and ideas for later

- A browser can't see physical play, so the check-in is based on trust. A "grown-up confirms" step could be added.
- The overlay can't appear on `chrome://` pages or the Chrome Web Store. The notification still appears there.
- Ideas for later: unlockable buddies, weather-aware suggestions, a weekly report for parents, and syncing between devices.
