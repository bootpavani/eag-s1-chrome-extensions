# Changelog

Each extension has its own version (in its `manifest.json`) and its own Git tags, like `play-break-buddy-v1.1.0`.
Format follows [Keep a Changelog](https://keepachangelog.com). Versions follow [Semantic Versioning](https://semver.org): MAJOR.MINOR.PATCH.

## Play Break Buddy

### [Unreleased]
- Planned: agentic mode (tool-use loop), real benchmark results, per-day play history.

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

## Theme Toggle

### [1.0.0] - 2026-12-05
Added
- Dark, Light and Off for all sites or per site, keyboard shortcut `Alt+Shift+D`
- Detects pages that are already dark; images keep their real colours
- Automated tests
