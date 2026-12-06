# Brainstorm: an extension that gets kids playing with friends

**Assignment:** build an extension for kids around **12** and **5** years old that encourages them to stop and play physically with friends for a while.

## What the extension has to handle

- **Two very different users.** A 12-year-old reads, wants independence and pushes back on hard blocks. A 5-year-old can't read much, so the extension needs pictures, sound and a grown-up involved.
- **The browser can't see physical play.** The extension only knows about screen time. It has to rely on a timer, the child saying they played, or a parent confirming it.
- **A nudge, not a punishment.** Coming back should feel fun, not like a lock-out.

## Ideas considered

| # | Idea | What it does |
|---|---|---|
| 1 | **Play Break Buddy** ✅ | After X minutes, a friendly character covers the page. Kids play, check in and earn a star |
| 2 | Play Passport | Each real play break earns a stamp, and full pages unlock characters |
| 3 | Friend Challenge Cards | The break screen shows a random game to play with a friend |
| 4 | Screen-Time Garden | A virtual plant grows with play breaks and droops with too much screen time |
| 5 | Parent Pact | A parent sets the rules behind a PIN and confirms each break |
| 6 | Weather-aware nudges | Suggests "go outside" when sunny and indoor games when it rains |

## Chosen scope: Play Break Buddy, with parts of 2, 3 and 5

**Must-haves (all built):**
- Big-kid and little-kid profiles, each with its own screen-time limit and break length
- A timer using `chrome.alarms` and `chrome.storage`
- A full-page break screen with a countdown and a play idea (pictures and speech for the 5-year-old)
- A check-in after the break: pick what you played and earn ⭐, with 2⭐ for playing with a friend
- Grown-up settings behind a PIN

**Nice-to-haves:**
- [x] Day streaks
- [x] Friend bonus for social play
- [x] Counting YouTube and video watching, with fullscreen exit and video pause
- [ ] Unlockable buddies or themes
- [ ] Weekly parent report
- [ ] Weather-aware suggestions
- [ ] "YouTube only" mode that counts video sites but leaves homework sites unlimited
