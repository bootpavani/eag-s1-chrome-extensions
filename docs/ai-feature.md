# AI play ideas (Assignment 1)

During a play break, Play Break Buddy can ask **Claude** for a fresh play idea that fits the child, the place, the friends around and the length of the break.

| Requirement | How it is done | Where |
|---|---|---|
| 1. Connect to Claude Haiku (or Gemini Flash) | Calls the Claude Messages API with `claude-haiku-5-5` (Sonnet 5.5 is also selectable). The key is entered by a grown-up behind the PIN | `play-break-buddy/llm.js`, `background.js` |
| 2. Streaming | `stream: true`. The server-sent events are parsed as they arrive and the text appears on the break screen while it is still being written | `streamClaude()`, `content.js` |
| 3. JSON that follows a schema, validated every time, retry with the error | The prompt contains a JSON Schema. Every reply is parsed and validated. If it fails, the model gets its own reply plus the exact error list and tries again, **up to 6 retries** (set to 1 to match the original brief with `maxRetries: 1`) | `IDEA_SCHEMA`, `validate()`, `generateIdea()` |
| 4. Run the baseline task set on two models | 12 tasks on Haiku 5.5 and Sonnet 5.5, recording success, valid-JSON rate, latency and cost | `bench/`, results in `bench/results/results.md` |
| 5. Video and results table | Script in `docs/video-script.md`. Table in `bench/results/results.md` after running the benchmark | |

## The schema

```json
{
  "title": "Sock Ball Toss",   "emoji": "🧦",
  "setting": "indoor",          "players": 3,   "minutes": 10,
  "equipment": ["rolled socks"],
  "steps": ["Make a target with a bucket.", "Take turns tossing from the line."],
  "safety_tip": "Clear the floor of toys first."
}
```

All fields are required, no extra fields are allowed, `setting` is `indoor` or `outdoor`, `players` is 2 to 10, `minutes` is 5 to 60, `steps` has 2 to 4 items. The full schema is `IDEA_SCHEMA` in `llm.js`. The extension also rejects ideas longer than the current break, and sends that error back in the retry.

## How a reply is handled

```
break starts → content script opens a port → background worker calls Claude (streaming)
   → text streams to the break screen
   → reply parsed + checked against the schema
        valid   → shown as a card
        invalid → retry (up to 6x): the model sees its own reply and the errors → check again
                    valid   → shown as a card
                    still invalid → the built-in play idea is shown instead
```

Safety and cost choices:
- **The key never reaches web pages.** Only the background worker uses it. It is stored in `chrome.storage.local` on that computer (not synced) and is not shown again in the popup.
- **One API call per break**, shared by every open tab.
- **Always a fallback.** If the AI is off, slow (30 s limit), wrong or unreachable, the child sees the built-in idea and the break is never blocked.
- **Model text is never inserted as HTML**, only as plain text.
- A grown-up who can open Chrome's developer tools can still read the key. Use a key with a low spend limit.

## Running the benchmark

```bash
cp .env.example .env        # then put your key after ANTHROPIC_API_KEY=
npm run bench               # Haiku 5.5 and Sonnet 5.5, 12 tasks each
node bench/run.js --runs 3  # repeat each task 3 times for steadier numbers
```

`.env` is in `.gitignore`. The run costs a few cents. `node bench/run.js --mock` checks the harness with a fake model; its numbers are not results and are never committed.

A task counts as a **success** only if the reply is valid against the schema (after at most one retry) **and** respects the request: right place, no more players than are there, fits the break, only the equipment available, at most 3 short steps for the 5-year-old, no repeated idea (`bench/tasks.js`).

## Agent mode (v1.2.0)

Turn on **Agent mode** next to the AI switch. Instead of one prompt, Claude gets tools and decides what to look at:

| Tool | Returns |
|---|---|
| `get_settings` | age group, limits, break length, friends around, place, equipment (never the key or PIN) |
| `get_screen_time` | minutes used this session, breaks taken today |
| `get_play_history` | recent games with day and friend flag, stars, streak |
| `propose_idea` | **the only way to finish**; input is checked against the idea schema |

All tools except `propose_idea` are read-only; there is no tool that changes settings. A rejected idea comes back as an error tool result so the agent can fix it (up to 6 times). There is a step limit, a 30 s time limit, and the built-in idea as fallback.
