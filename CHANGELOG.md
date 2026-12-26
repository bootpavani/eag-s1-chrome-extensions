# Changelog

Each extension has its own version (in its `manifest.json`) and its own Git tags, like `play-break-buddy-v1.1.0`.
Format follows [Keep a Changelog](https://keepachangelog.com). Versions follow [Semantic Versioning](https://semver.org): MAJOR.MINOR.PATCH.

## Play Break Buddy

### [Unreleased]
- Planned: real benchmark results from the live API.

### [1.2.0] - 2026-12-26
Added
- Agent mode (optional): Claude calls read-only tools (`get_settings`, `get_screen_time`, `get_play_history`) and finishes with `propose_idea`, checked against the same schema
- Play history across days (last 60 check-ins)
- The break screen shows what the agent is doing ("Buddy is looking at past games…")

Changed
- Rejected AI replies are now retried up to 6 times (was once), each time showing the model its errors

### [1.1.0] - 2026-12-13
Added
- AI play ideas from Claude (Haiku 5.5 or Sonnet 5.5), set up by a grown-up with their own API key
- Streaming: the reply appears on the break screen while it arrives
- JSON Schema for every idea, validation of every reply, and one retry that includes the error message
- Built-in idea shown whenever the AI is off, slow, wrong or unreachable
- Benchmark harness (`bench/`) with a 12-task baseline set
- 26 new automated tests (61 in total across the repo)

### [1.0.0] - 2026-12-05
Added
- Screen-time timer, full-screen play break with countdown, check-in with stars (2 for playing with a friend) and day streaks
- Big-kid and little-kid modes, grown-up settings behind a PIN
- YouTube support: watching counts as screen time, fullscreen is closed and videos are paused during a break
- Automated tests and a test-case document

## Play Break Agent

### [1.1.0] - 2026-12-26
Added
- No-AI mode: with no API key the popup calls the three functions directly (free, offline). It reads minutes, energy and "timer" from the sentence

### [1.0.1] - 2026-12-26
Changed
- Claude model is now Sonnet (`claude-sonnet-5-5`); a Gemini key (starts with AIza) is rejected with a clear message

### [1.0.0] - 2026-12-26
Added
- Agentic plugin with three tools (`get_break_context`, `recommend_break_activity`, `start_break_timer`) and a visible reasoning chain
- Works with OpenAI or Claude keys; Copy LLM Logs; notification when the break timer ends
- Up to 6 retries for failed API calls (with backoff) and for wrong tool arguments

## Theme Toggle

### [1.0.0] - 2026-12-05
Added
- Dark, Light and Off for all sites or per site, keyboard shortcut `Alt+Shift+D`
- Detects pages that are already dark; images keep their real colours
- Automated tests
