# Test cases

Test cases for both extensions.

- **Auto:** covered by the Playwright tests in `tests/`. Run `npm test`.
- **Manual:** needs a real Chrome and a person, for example keyboard shortcuts, real YouTube, speech, notifications or restarting Chrome.

**Last automated run:** 98 of 98 passed (12 Theme Toggle, 36 Play Break Buddy, 30 AI module, 20 Play Break Agent). A check with deliberately broken code confirmed the tests do catch bugs.

---

## Theme Toggle

### Theme logic

| ID | Scenario | Steps | Expected result | Type |
|---|---|---|---|---|
| TT-01 | Dark mode on a light page | Set all sites to Dark and open a white page | Page turns dark | Auto |
| TT-02 | Light mode on a light page | Set all sites to Light and open a white page | Page is unchanged | Auto |
| TT-03 | Light mode on a dark page | Set all sites to Light and open a dark page | Page turns light | Auto |
| TT-04 | Dark mode on a dark page | Set all sites to Dark and open a dark page | Page is unchanged, not double-darkened | Auto |
| TT-05 | Off | Set all sites to Off and open any page | Page looks exactly as the site designed it | Auto |
| TT-06 | Per-site override | All sites Off, this site Dark | This site is dark and others are unchanged | Auto |
| TT-07 | Default button | Choose "Default" for a site | The site follows the all-sites setting | Auto |
| TT-08 | Live update | Change the setting while the page is open | Page changes immediately, no reload needed | Auto |
| TT-09 | Images keep colours | Dark mode on a page with photos | Photos look normal, not like negatives | Auto |
| TT-10 | Page with no background | Dark mode on a page with no background colour | Page turns dark, not transparent or grey | Auto |

### Popup and controls

| ID | Scenario | Steps | Expected result | Type |
|---|---|---|---|---|
| TT-11 | All-sites buttons | Click Light under "Default for all sites" | Setting is saved and the button is highlighted | Auto |
| TT-12 | Restricted page | Open the popup on `chrome://extensions` | "This site" buttons are greyed out with an explanation | Auto |
| TT-13 | Keyboard shortcut | On a website, press `Alt+Shift+D` three times | Cycles Dark → Light → Off | Manual |
| TT-14 | Settings survive restart | Set a site to Dark, quit and reopen Chrome | Site is still dark | Manual |
| TT-15 | Sync | Signed into Chrome on two computers, change a setting on one | The other picks it up after a short time | Manual |
| TT-16 | Real sites | Try Dark on Wikipedia, Gmail and a news site | Readable text, photos look normal | Manual |
| TT-17 | Video sites | Dark mode on YouTube | Video picture looks normal | Manual |

---

## Play Break Buddy

### Timer

| ID | Scenario | Steps | Expected result | Type |
|---|---|---|---|---|
| PBB-01 | Counting screen time | Use Chrome for one minute | Popup shows one more minute used | Auto |
| PBB-02 | Automatic break | Set screen time to 1 min and browse | A break starts after about 1 minute, with the configured length | Auto |
| PBB-03 | No counting during a break | Stay on Chrome during a break | Screen-time counter doesn't increase | Auto |
| PBB-04 | New day | Use Chrome on one day, open it the next | Today's minutes and breaks start from zero | Auto |
| PBB-24 | Idle not counted | Leave the computer untouched with no sound for 5 minutes | Those minutes aren't counted | Manual |
| PBB-25 | YouTube watching counted | Watch YouTube without touching the mouse | Minutes keep being counted | Manual |

### Break screen

| ID | Scenario | Steps | Expected result | Type |
|---|---|---|---|---|
| PBB-05 | Break covers pages | Start a break | Fox screen with countdown and play idea covers the page | Auto |
| PBB-06 | Videos paused | Play a video, then start a break. Press space | Video pauses and won't restart | Auto |
| PBB-07 | No duplicate in iframes | Start a break on a page with embedded frames | Only one break screen | Auto |
| PBB-08 | Break ends | Wait for the countdown to reach 0:00 | Check-in screen appears | Auto |
| PBB-26 | Fullscreen YouTube | Watch YouTube fullscreen when a break starts | Fullscreen closes and the break screen shows | Manual |
| PBB-27 | All tabs covered | Have 3 website tabs open during a break | Every tab shows the break screen | Manual |
| PBB-28 | Notification | Wait for a break to start | Chrome shows a "Play Break Buddy" notification | Manual |
| PBB-29 | Read aloud | Little-kid mode, start a break | "Play time! Go play with your friends!" is spoken | Manual |
| PBB-30 | Restricted pages | During a break, open `chrome://settings` | No overlay (Chrome blocks it), but the notification still appears | Manual |

### Check-in and rewards

| ID | Scenario | Steps | Expected result | Type |
|---|---|---|---|---|
| PBB-09 | Solo play | Check in with an activity, friend box unticked | +1 star | Auto |
| PBB-10 | Play with a friend | Check in with the friend box ticked | +2 stars, and the activity is logged | Auto |
| PBB-11 | No double reward | Try to check in twice for one break | The second check-in gives no stars | Auto |
| PBB-12 | Screen closes | Check in | Reward appears, then the screen closes | Auto |
| PBB-13 | Streak continues | Play yesterday and today | Streak goes up by 1 | Auto |
| PBB-14 | Streak resets | Skip a day, then play | Streak goes back to 1 | Auto |
| PBB-15 | Same-day breaks | Two breaks on one day | Streak goes up only once | Auto |
| PBB-31 | Check in from the popup | After a break, check in from the toolbar popup | Same result as checking in on the page | Manual |

### Grown-up controls

| ID | Scenario | Steps | Expected result | Type |
|---|---|---|---|---|
| PBB-16 | End a break early | Click "Grown-up: end break early" and enter a wrong PIN, then the right one | Wrong PIN is refused. The right PIN ends the break with no star | Auto |
| PBB-17 | Settings locked | Open Grown-ups and enter a wrong PIN | Error shown, settings stay hidden | Auto |
| PBB-18 | Change limits and PIN | Unlock, change limits and the PIN, then save | New values apply and the old PIN stops working | Auto |
| PBB-19 | Reset stars | Unlock and click Reset stars, then confirm | Stars and streak go to 0 | Auto |
| PBB-32 | Settings survive restart | Change limits, then restart Chrome | Limits are kept | Manual |

### Popup and profiles

| ID | Scenario | Steps | Expected result | Type |
|---|---|---|---|---|
| PBB-20 | Time remaining | Use 10 of 30 minutes, then open the popup | "20 min until play time" | Auto |
| PBB-21 | Countdown in popup | Open the popup during a break | Countdown shows and "Take a play break now" is disabled | Auto |
| PBB-22 | Activities per age | Check in as big kid, then as little kid | 8 activities for the big kid, 6 for the little kid | Auto |
| PBB-23 | Little-kid limits | Switch to little-kid mode | Little-kid limit (15 min) applies | Auto |
| PBB-33 | Little-kid look | Start a break in little-kid mode | Bigger emoji and text, short words | Manual |

### AI play ideas (automated)

| ID | Scenario | Expected result | Type |
|---|---|---|---|
| LLM-01 to 06 | Schema validator, JSON extraction from fenced or chatty replies, cost calculation | Valid ideas pass; every kind of error is reported with its field path | Auto |
| LLM-07 to 09 | Streaming | Text arrives in many pieces, in order; the request asks for `stream: true`; tokens and time to first token are recorded | Auto |
| LLM-10 to 14 | Validation and retry | Valid reply: no retry. Invalid: exactly one retry that contains the model's own reply and the error list. Never a third call | Auto |
| LLM-15, 16 | Errors and prompt | A wrong key gives a readable error with no retry. The prompt uses the child's age, place, friends and break length | Auto |
| PBB-34 | Streaming to the break screen | Text grows in small updates, then a checked idea arrives | Auto |
| PBB-35 to 37 | Retry in the extension | Invalid reply retried once with the error; ideas longer than the break are rejected; a second failure becomes an error (built-in idea shown) | Auto |
| PBB-38 | Several tabs | One API call per break | Auto |
| PBB-39 to 41 | AI off, wrong key, request content | No request when off; readable error for a wrong key; the request uses the profile, place, friends, break length and equipment | Auto |
| PBB-42 | AI failure | The break screen still appears | Auto |
| PBB-43 | AI settings | Key, model and place can be saved; saving with an empty key box keeps the saved key | Auto |
| PBB-44 | Real Claude, Haiku | With a real key, a break shows streaming text and then a card | Manual |
| PBB-45 | Real Claude, wrong key | Break shows the built-in idea, not an error | Manual |
| PBB-46 | No internet | Break shows the built-in idea | Manual |

### Agent mode and retries (automated)

| ID | Scenario | Expected result |
|---|---|---|
| AG-01 to 11 | Tool loop in `llm.js` | Tools called, results sent back as `tool_result`, rejected ideas fixed through the tool result, step limit, unknown or failing tools, streaming and cost across steps |
| AG-12, LLM-17, 18 | Retry limit | 6 retries by default (7 calls in total); `maxRetries: 1` restores "retry once" |
| PBB-44 to 46 | Agent mode in the real extension | Real settings, screen time and history reach the model; no key or PIN sent; invalid idea fixed; history kept across days |

## Play Break Agent

| ID | Scenario | Expected result | Type |
|---|---|---|---|
| PA-01, 02 | Full run on OpenAI and on Claude | Three tools called in order, timer started, final answer | Auto |
| PA-03, 04 | Provider choice, no timer asked | `sk-ant-` keys use Claude; no alarm without `start_break_timer` | Auto |
| PA-05, 06, 16 | Bad arguments, bad JSON, unknown or failing tools | Error result goes back to the model, the agent carries on | Auto |
| PA-07 to 10 | Retries | 429/5xx/network errors retried up to 6 times with waits 0.5, 1, 2, 4, 8, 8 s; gives up after the 6th retry | Auto |
| PA-11 | Wrong key | Not retried, readable error | Auto |
| PA-13, 14 | Limits | Stops after 6 invalid tool calls or at the step limit | Auto |
| PA-15 | Privacy | The API key is never in the logs | Auto |
| PA-17 | Recommendations | Fit the duration and energy | Auto |
| PA-18 | Real extension popup | Chain shown, real alarm and saved break | Auto |
| PA-23, 24 | No key: functions called directly, no network; minutes and energy read from the sentence | Auto |
| PA-19 | Real OpenAI key | Same flow as PA-01 | Manual |
| PA-20 | Real Claude key | Same flow as PA-02 | Manual |
| PA-21 | Timer rings | Chrome notification "Break over!" after the minutes pass | Manual |
| PA-22 | Copy LLM Logs | Clipboard holds JSON with every step, no key | Manual |

---

## Known limitations (expected behaviour, not bugs)

- Neither extension runs on `chrome://` pages, the Chrome Web Store or the New Tab page. Chrome doesn't allow it.
- Play Break Buddy can be removed in `chrome://extensions`, or avoided with Incognito or another browser.
- Play Break Buddy counts any tab playing sound as screen time, including music.
