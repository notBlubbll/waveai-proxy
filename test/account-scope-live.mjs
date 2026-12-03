import { setTimeout as sleep } from "node:timers/promises";

const BASE = "http://127.0.0.1:17336";
const KEY = process.env.WAVE_API_KEY;
const MODELS = [
  "zhipu/glm-5.3-flash",
  "moonshotai/kimi-k3",
  "openai/gpt-6.2-astra",
  "anthropic/claude-haiku-5.5",
  "deepseek/deepseek-v4.1-flash-1017:cocaine",
  "xiaomi/mimo-v2.6-pro",
];

const one = (model) => fetch(`${BASE}/v1/chat/completions`, {
  method: "POST",
  headers: { authorization: `Bearer ${KEY}`, "content-type": "application/json" },
  body: JSON.stringify({ model, max_tokens: 8, messages: [{ role: "user", content: "hi" }] }),
}).then(async (r) => ({ model, status: r.status, body: await r.text() }));

const t0 = Date.now();
const results = await Promise.all(
  Array.from({ length: 22 }, (_, i) => one(MODELS[i % MODELS.length])),
);
const secs = ((Date.now() - t0) / 1000).toFixed(1);

const ok = results.filter((r) => r.status === 200).length;
const n429 = results.filter((r) => r.status === 429).length;
console.log(`22 concurrent requests across ${MODELS.length} models in ${secs}s`);
console.log(`200s=${ok}  429s reaching the client=${n429}`);
for (const r of results.filter((x) => x.status !== 200)) {
  console.log(`  ${r.status} ${r.model} ${r.body.replace(/\s+/g, " ").slice(0, 120)}`);
}

const st = await (await fetch(`${BASE}/status`)).json();
console.log("\nshared window per model (used/max should be identical, not per-model):");
for (const m of MODELS) {
  const d = st.models[m] || {};
  console.log(`  ${m.padEnd(46)} used=${String(d.used).padStart(2)}/${d.max}  total=${d.total}  throttled=${d.throttled}`);
}
console.log(`\nthrottled total across models: ${MODELS.reduce((n, m) => n + ((st.models[m] || {}).throttled || 0), 0)}`);
console.log(n429 === 0 && ok === 22 ? "\nPASS: one shared window, no 429 leaked" : "\nFAIL");
process.exit(n429 === 0 && ok === 22 ? 0 : 1);
