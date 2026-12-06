# What else to save and practise

## Worth keeping in this repo

| What | Where | Why |
|---|---|---|
| Extension source code | `theme-toggle/`, `play-break-buddy/` | The projects themselves |
| Demo video and screenshots | `media/` | For your portfolio, assignment submission or YouTube |
| Automated tests and test cases | `tests/`, `docs/test-cases.md` | Show the code works, and catch breakage when you change it |
| Demo-video build scripts | `tools/demo-video/` | Regenerate the video after changing the UI |
| Brainstorm and scope | `docs/brainstorm-play-break-buddy.md` | Shows your design thinking, not just code |
| Prompts | `docs/prompts.md` | Reuse what worked on the next assignment |
| Learnings | `docs/learnings.md` | Your own cheat sheet. Keep adding to it |
| Assignment write-up or feedback | `docs/` | Add your submission text and any grader comments |

**Don't commit:** `.zip` files (rebuild them from the folders), `node_modules/`, or anything with passwords or API keys.

## Practice exercises (from easy to harder)

1. **Theme Toggle, Sepia mode.** Add a fourth "Sepia" button (`filter: sepia(.6)`). It's a small change across `popup.html`, `content.js` and `theme.css`.
2. **Theme Toggle, auto mode.** Follow the computer's own dark or light setting (`prefers-color-scheme`).
3. **Play Break Buddy, unlockable buddies.** At 10, 25 and 50 stars, unlock 🐼, 🦁 and 🐉 as the break-screen character.
4. **Play Break Buddy, "YouTube only" mode.** Count time only on video sites from a list the parent can edit.
5. **Play Break Buddy, weekly report.** A page that shows stars, breaks and favourite activities for the last 7 days (try a simple bar chart).
6. **Weather-aware suggestions.** Call a free weather API and suggest outdoor games when it's sunny.
7. **Publish one extension.** Pack it and read through the Chrome Web Store developer requirements (privacy policy, screenshots, description).
8. **Set up GitHub Actions.** Run `npm test` automatically on every push.

## Git habits to practise

- Commit small and often, with clear messages, for example `play-break-buddy: add sepia mode`.
- Try a branch for each exercise (`git switch -c sepia-mode`), then merge it when it works.
- Tag releases (`git tag theme-toggle-v1.1`) when you finish a version.
