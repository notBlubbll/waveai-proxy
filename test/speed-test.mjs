// test/speed-test.mjs — end-to-end decode speed for every model WaveAI lists.
// Requires WAVE_API_KEY.
//
//   WAVE_API_KEY=... node test/speed-test.mjs [--models a,b] [--tokens 800] [--direct]
//
// Goes through the local proxy by default, so it is paced by the same account-wide
// window as real traffic and never trips the gateway's 429. `--direct` bypasses
// the proxy to measure the raw gateway (use it only when nothing else shares the
// key, e.g. OpenCode is closed) — it was the default, until three probes at once
// burned the shared 20/min window and every call 429'd.
//
// Method: one streamed request per model with a ~12k-token filler prompt and an
// instruction that forces a long answer. The rate is end-to-end wall clock from
// send to the last frame carrying model text, so TTFT and reasoning tokens are
// included (that is the wait the user actually sees). WaveAI batches deltas into
// bursts, so a per-burst window would report wildly high numbers. Requests are
// sequential, and an upstream 429 is waited out, so the 20 requests/minute cap is
// never tripped.

const KEY = process.env.WAVE_API_KEY;
const DIRECT = process.argv.includes("--direct");
const BASE = DIRECT
  ? (process.env.WAVE_PROXY_UPSTREAM || "https://api.usewave.ai/v1")
  : (process.env.WAVE_PROXY_URL || "http://127.0.0.1:17336") + "/v1";
if (DIRECT) console.log("(direct mode: bypassing the proxy — nothing else may use this key right now)");
const arg = (n, d) => {
  const i = process.argv.indexOf(`--${n}`);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : d;
};
const WANT = arg("models", "") ? arg("models", "").split(",").map((s) => s.trim()).filter(Boolean) : null;
const TARGET_OUT = Number(arg("tokens", "800"));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (!KEY) {
  console.error("WAVE_API_KEY is not set");
  process.exit(2);
}

const filler = "lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor. ".repeat(600);
const prompt =
  "Here is a long filler text. Ignore its meaning.\n\n" + filler +
  "\n\nNow do two things: write one sentence about the filler, then count from 1 to 40 in words, one per line.";

async function listModels() {
  const r = await fetch(`${BASE}/models`, { headers: { authorization: `Bearer ${KEY}` } });
  if (!r.ok) throw new Error(`GET /models -> ${r.status}`);
  const j = await r.json();
  const ids = (j.data || []).map((m) => m.id).filter(Boolean).sort();
  return WANT ? ids.filter((id) => WANT.includes(id)) : ids;
}

// One measurement. Resolves {tps, ttftMs, tokens, status, note}.
async function measure(model) {
  const started = Date.now();
  let firstTextAt = 0;
  let lastTextAt = 0;
  let tokens = 0;
  let ttftMs = 0;
  let status = 0;
  let note = "";

  for (let attempt = 1; attempt <= 4; attempt++) {
    firstTextAt = lastTextAt = 0;
    tokens = 0;
    const r = await fetch(`${BASE}/chat/completions`, {
      method: "POST",
      headers: { authorization: `Bearer ${KEY}`, "content-type": "application/json" },
      body: JSON.stringify({
        model, stream: true, max_tokens: TARGET_OUT, stream_options: { include_usage: true },
        messages: [{ role: "user", content: prompt }],
      }),
    });
    status = r.status;
    if (status === 429) {
      const ra = Number(r.headers.get("retry-after")) || 45;
      await r.text();
      note = `429, waited ${ra}s`;
      await sleep(Math.min(ra, 90) * 1000);
      continue;
    }
    if (!r.ok) {
      note = (await r.text()).replace(/\s+/g, " ").slice(0, 90);
      return { model, status, note };
    }

    const decoder = new TextDecoder();
    let buf = "";
    let usageTokens = 0;
    for await (const chunk of r.body) {
      buf += decoder.decode(chunk, { stream: true });
      let nl;
      while ((nl = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line.startsWith("data:")) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === "[DONE]") continue;
        let ev;
        try { ev = JSON.parse(payload); } catch { continue; }
        const d = ev.choices?.[0]?.delta || {};
        const text = (d.content || "") + (d.reasoning_content || d.reasoning || "");
        if (usageTokens === 0 && ev.usage?.completion_tokens) usageTokens = ev.usage.completion_tokens;
        if (!text) continue;
        const now = Date.now();
        if (!firstTextAt) { firstTextAt = now; ttftMs = now - started; }
        lastTextAt = now;
        tokens += Math.max(1, Math.round(text.length / 4));
      }
    }
    if (usageTokens) tokens = usageTokens;
    break;
  }

  if (!firstTextAt) return { model, status, ttftMs, tokens, tps: 0, note: note || "no text frames" };
  const totalMs = Math.max(1, lastTextAt - started);
  return { model, status, ttftMs, tokens, totalMs, tps: tokens / (totalMs / 1000), note };
}

const models = await listModels();
const REPEAT = Math.max(1, Number(arg("repeat", "1")));
console.log(`speed test: ${models.length} model(s), ${TARGET_OUT} max output tokens, ${REPEAT} run(s) each, ${BASE}\n`);

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

const rows = [];
for (const model of models) {
  const runs = [];
  for (let i = 0; i < REPEAT; i++) {
    let row;
    try { row = await measure(model); }
    catch (err) { row = { model, status: 0, note: String(err?.message || err) }; }
    runs.push(row);
  }
  const ok = runs.filter((r) => r.tps);
  const row = {
    model,
    status: runs[runs.length - 1].status,
    note: runs.find((r) => r.note)?.note || "",
    tps: ok.length ? median(ok.map((r) => r.tps)) : 0,
    tpsMin: ok.length ? Math.min(...ok.map((r) => r.tps)) : 0,
    tpsMax: ok.length ? Math.max(...ok.map((r) => r.tps)) : 0,
    ttftMs: ok.length ? median(ok.map((r) => r.ttftMs)) : 0,
    totalMs: ok.length ? median(ok.map((r) => r.totalMs)) : 0,
    tokens: ok.length ? Math.round(median(ok.map((r) => r.tokens))) : 0,
    samples: ok.length,
  };
  rows.push(row);
  if (row.tps) {
    const spread = REPEAT > 1 ? `  (${row.tpsMin.toFixed(1)}-${row.tpsMax.toFixed(1)} across ${row.samples})` : "";
    console.log(`${model.padEnd(34)} ${String(row.status).padEnd(4)} ${row.tps.toFixed(1).padStart(6)} tok/s  ttft ${String(row.ttftMs).padStart(5)}ms  ${String(row.totalMs).padStart(6)}ms  ${row.tokens} tok${spread}`);
  } else {
    console.log(`${model.padEnd(34)} ${String(row.status).padEnd(4)} ${row.note}`);
  }
}

const ranked = rows.filter((r) => r.tps).sort((a, b) => b.tps - a.tps);
console.log(`\nranked ${ranked.length}/${rows.length} that answered with text:`);
for (const r of ranked) console.log(`${r.tps.toFixed(1).padStart(6)} tok/s  ${r.model}`);
console.log(`\nfailures: ${rows.length - ranked.length}`);
