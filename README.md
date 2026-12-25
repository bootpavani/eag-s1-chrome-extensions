# Play Break Agentic AI Chrome Plugin

An agentic Chrome extension that runs a multi-step LLM loop with a visible reasoning chain to check your current context, recommend a tailored break activity, and start a break timer.

## Custom Tools Used
1. `get_break_context` — Reads the active tab title and local time.
2. `recommend_break_activity` — Picks an activity based on `duration_minutes` (2–30) and `energy_level` (`low`, `medium`, `high`).
3. `start_break_timer` — Creates a Chrome alarm timer for the chosen activity and saves it to local storage.

## Example Queries & Tools Fired
- "I've been coding for an hour and feel tired. Give me a 5 min break and start a timer." → `get_break_context` → `recommend_break_activity` → `start_break_timer`
- "Suggest a quick 10 min medium-energy break." → `get_break_context` → `recommend_break_activity`
