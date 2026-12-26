// Popup: shows the agent's reasoning chain and runs the loop from agent.js.
const $ = (id) => document.getElementById(id);
let lastLogs = [];

function card(cls, text) {
  const el = document.createElement("div");
  el.className = `card ${cls}`;
  el.textContent = text; // model text is never inserted as HTML
  const chain = $("chain");
  if (chain.querySelector(".muted")) chain.innerHTML = "";
  chain.append(el);
  chain.scrollTop = chain.scrollHeight;
}

function showEvent(e) {
  if (e.type === "call") card("call", `🔧 Tool call: ${e.name}(${JSON.stringify(e.input ?? {})})`);
  else if (e.type === "result") card(e.is_error ? "error" : "result", `${e.is_error ? "⚠️" : "✅"} ${e.name} → ${e.content}`);
  else if (e.type === "retry") card("retry", `🔁 Retry ${e.attempt} of ${e.of} in ${(e.waitMs / 1000).toFixed(1)}s: ${e.error}`);
  else if (e.type === "final") card("final", `💬 ${e.text}`);
  else if (e.type === "error") card("error", `❌ ${e.message}`);
}

const env = {
  now: () => new Date(),
  async getActiveTabTitle() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    return tab && tab.title;
  },
  createAlarm: (name, minutes) => chrome.alarms.create(name, { delayInMinutes: minutes }),
  save: (obj) => chrome.storage.local.set(obj)
};

function updateWho() {
  const k = $("apiKey").value.trim();
  $("who").textContent = PBA.wrongKey(k) ? PBA.wrongKey(k) : !k ? "No key: using the functions directly (free, no AI)" : k ? `Using ${PBA.providerFor(k) === "claude" ? "Claude (claude-sonnet-5-5)" : "OpenAI (gpt-4o-mini)"}` : "";
}

async function run() {
  const key = $("apiKey").value.trim(), query = $("query").value.trim();
  if (!query) return card("error", "❌ Type what kind of break you want.");
  $("runBtn").disabled = true;
  $("chain").innerHTML = "";
  card("call", `🧑 You: ${query}`);
  await chrome.storage.local.set({ apiKey: key });
  try {
    const executors = PBA.makeExecutors(env);
    // No key: call the functions directly (free, offline). With a key: the model chooses the tools.
    const r = key ? await PBA.runAgent({ key, query, executors, onEvent: showEvent })
                  : await PBA.runLocal({ query, executors, onEvent: showEvent });
    lastLogs = r.logs;
    if (!r.ok && r.error && !r.logs.length) card("error", `❌ ${r.error}`);
  } catch (e) {
    card("error", `❌ ${e.message}`);
  }
  $("runBtn").disabled = false;
}

async function copyLogs() {
  const text = JSON.stringify({ exported_at: new Date().toISOString(), logs: lastLogs }, null, 2); // the key is never in the logs
  try { await navigator.clipboard.writeText(text); card("result", `📋 Copied ${lastLogs.length} log entries.`); }
  catch (_) { card("error", "❌ Couldn't copy. Run the agent first."); }
}

$("runBtn").onclick = run;
$("copyLogsBtn").onclick = copyLogs;
$("apiKey").addEventListener("input", updateWho);
chrome.storage.local.get("apiKey").then((d) => { if (d.apiKey) { $("apiKey").value = d.apiKey; updateWho(); } });
