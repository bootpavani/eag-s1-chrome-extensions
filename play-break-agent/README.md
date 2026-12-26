# Play Break Agentic AI Chrome Plugin

An agentic Chrome extension that runs a multi-step LLM loop with a visible reasoning chain to check your current context, recommend a tailored break activity, and start a break timer.

![Agent popup](../media/play-break-agent-popup.png)

## Custom tools used
1. `get_break_context`: reads the active tab title and local time.
2. `recommend_break_activity`: picks an activity based on `duration_minutes` (2 to 30) and `energy_level` (`low`, `medium`, `high`).
3. `start_break_timer`: creates a Chrome alarm for the chosen activity and saves it to local storage. When the alarm rings, `background.js` shows a notification.

## Example queries and tools fired
- "I've been coding for an hour and feel tired. Give me a 5 min break and start a timer." → `get_break_context` → `recommend_break_activity` → `start_break_timer`
- "Suggest a quick 10 min medium-energy break." → `get_break_context` → `recommend_break_activity`

## How the agent loop works
1. The popup sends your request and the tool definitions to the model (OpenAI or Claude, chosen from the key: `sk-ant-…` is Claude, anything else is OpenAI).
2. The model replies with tool calls. The plugin checks each call's arguments against the tool's schema, runs the tool, and sends the result back.
3. This repeats until the model gives a final answer, or after 10 steps at most.
4. Every call, result and retry appears in the **Agent Reasoning Chain**. **Copy LLM Logs** copies the full log as JSON (the API key is never in it).

## No key? It still works
Leave the key box empty and **Run Agent** calls the three functions directly, with no AI, no network and no cost. It reads the minutes (2 to 30), the energy (tired → low, active → high, otherwise medium) and the word "timer" or "start" from your sentence. Paste a key to let the model choose the tools instead.

## Retries (up to 6)
- **API failures** (network error, 429, 5xx) are retried up to 6 times, waiting 0.5 s, 1 s, 2 s, 4 s, 8 s, 8 s. Each retry shows in the chain. A wrong key (401) or bad request (400) is not retried.
- **Wrong tool arguments** (for example `duration_minutes: 99`) are sent back to the model as an error so it can fix them. After 6 such mistakes the run stops.

## Install
`chrome://extensions` → Developer mode → **Load unpacked** → choose this `play-break-agent` folder (the one with `manifest.json`).

## Files
| File | Purpose |
|---|---|
| `manifest.json` | MV3 manifest (permissions: `activeTab`, `alarms`, `notifications`, `storage`) |
| `agent.js` | Tools, schema checks, retry logic, OpenAI and Claude adapters, the agent loop |
| `popup.html`, `popup.css`, `popup.js` | The UI and the reasoning chain |
| `background.js` | Notification when the break timer ends |

## Notes
- The key is stored in `chrome.storage.local` on this computer only. Use a key with a low spend limit.
- Tested with a fake OpenAI and Claude (18 automated tests). It has not yet been run against the live APIs from this build environment.
