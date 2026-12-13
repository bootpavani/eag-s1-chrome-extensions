# Demo video script (about 2 minutes)

Record the screen with any recorder (Windows: Win+G, Mac: Cmd+Shift+5, or OBS). Set screen time to 1 minute and the break to 1 minute first so you don't wait.

| Time | On screen | Say |
|---|---|---|
| 0:00 | Title: Play Break Buddy | "Play Break Buddy nudges kids off the screen to play with friends. For Assignment 1 I added AI play ideas from Claude." |
| 0:10 | Popup → Grown-ups → PIN → AI box: turn on, paste key, choose Haiku, Save | "A grown-up turns it on with their own API key. The key stays on this computer and is only used by the extension's background worker." |
| 0:30 | Click "Take a play break now" | "When a break starts, Buddy asks Claude Haiku for a game that fits." |
| 0:35 | Break screen: raw text streaming, then the card | "This is streaming: the reply appears as it arrives. When it is complete, it is checked against a JSON schema, then shown as a card." |
| 0:55 | Little-kid mode break screen | "For the 5-year-old: three short steps, big text." |
| 1:10 | `tests/llm.test.js` retry test, or run `npm test` | "Every reply is validated. If it fails, Claude gets its own reply and the error, and retries once. Otherwise the built-in idea is used." |
| 1:30 | `bench/results/results.md` table | "I ran 12 tasks on Haiku 5.5 and Sonnet 5.5. Here are success, valid-JSON rate, latency and cost." (read the real numbers) |
| 1:50 | GitHub repo page | "Code, tests and results are in my GitHub repository. Thanks for watching." |

Upload to YouTube (Unlisted is fine unless your course says Public), then paste the link on the LMS.
