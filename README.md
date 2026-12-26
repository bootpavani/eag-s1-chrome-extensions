# EAG-S1: Chrome Extensions

Two Chrome extensions (Manifest V3) built as practice assignments, with automated tests, a demo video and notes.

| Project | What it does |
|---|---|
| [🌓 Theme Toggle](theme-toggle/) | Switch any web page between **Dark**, **Light** or **Off** |
| [🦊 Play Break Buddy](play-break-buddy/) | Gets kids aged 5 to 12 off the screen and **playing with friends** |
| [🤖 Play Break Agent](play-break-agent/) | An **agentic** plugin: the model calls tools, picks a break and starts a real timer |

---

## 🌓 Theme Toggle

![Theme Toggle before and after](media/theme-toggle-before-after.png)

- Dark, Light and Off for each site or as a default for every site
- Detects pages that are already dark, so they aren't flipped by mistake
- Keyboard shortcut `Alt+Shift+D`, and settings sync to other computers

More details: [theme-toggle/README.md](theme-toggle/README.md)

## 🦊 Play Break Buddy

![Play Break Buddy screens](media/play-break-buddy-preview.png)

- Counts active screen time, including watching YouTube, separately for a big kid (about 12) and a little kid (about 5)
- When time is up, a full-screen play break appears with a countdown and a real-world challenge. Videos pause and fullscreen closes
- After the break, kids check in with what they played and earn ⭐ stars, with **2⭐ for playing with a friend**, plus daily streaks
- Little kid mode uses big pictures and short words, and reads the message aloud
- Grown-ups set limits and can end a break early behind a PIN
- **AI play ideas (Assignment 1):** Claude Haiku writes a fresh game for each break. It streams onto the screen, is checked against a JSON schema and retried once with the error if invalid. See [docs/ai-feature.md](docs/ai-feature.md)

🎬 **Demo video:** [media/play-break-buddy-demo.mp4](media/play-break-buddy-demo.mp4) (58 seconds, 1080p)

More details: [play-break-buddy/README.md](play-break-buddy/README.md)

---

📜 Version history: [CHANGELOG.md](CHANGELOG.md) · How it's managed: [docs/versioning.md](docs/versioning.md)

## Install an extension

1. Clone or download this repository.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the `theme-toggle`, `play-break-buddy` or `play-break-agent` folder (the folder that contains `manifest.json`).

## Run the tests

There are 98 automated tests: 12 for Theme Toggle, 36 for Play Break Buddy, 30 for the AI module and 20 for Play Break Agent (these run offline with a fake Claude, no key needed). They load the real extensions in Chromium using [Playwright](https://playwright.dev). The full list of test cases, including the manual checks, is in [docs/test-cases.md](docs/test-cases.md).

```bash
npm install
npx playwright install chromium   # first time only
npm test
```

## Repository layout

```
├── theme-toggle/          Extension 1
├── play-break-buddy/      Extension 2
├── play-break-agent/      Extension 3 (agentic)
├── tests/                 98 automated tests
├── bench/                 AI benchmark: task set, runner, results
├── media/                 Demo video, thumbnail and screenshots
├── tools/demo-video/      Scripts that rebuild the demo video
└── docs/
    ├── ai-feature.md                    AI play ideas: design, schema, retry, how to run the benchmark
    ├── video-script.md                  Script for the YouTube demo
    ├── versioning.md                    How versions, tags and the changelog are kept
    ├── test-cases.md                    All test cases (automated and manual)
    ├── brainstorm-play-break-buddy.md   Ideas and scope for project 2
    ├── prompts.md                       Prompts used to build everything
    ├── learnings.md                     What I learned about MV3 extensions
    └── practice-ideas.md                Next exercises and what to save
```

## Built with

JavaScript, Chrome Extensions Manifest V3 (`storage`, `alarms`, `notifications`, `idle`, `activeTab`), Playwright and ffmpeg. Built with the help of Claude.
