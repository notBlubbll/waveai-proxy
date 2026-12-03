import fs from "node:fs";
let c = fs.readFileSync("README.md", "utf8");
const before = (c.match(/0731/g) || []).length;

// 1) models table row (the one with "not tested")
c = c.replace("| `deepseek/deepseek-v4-flash-0731` | 1,048,576 | 65,536 | not tested | yes | 20 | 1,000,000 |\n", "");

// 2) speed ranking tail
c = c.replace(/ `deepseek-v4-flash-0731` produced no tokens at all \(broken\n  upstream, see below\)\. Reproduce with/,
  " 28 models ranked. Reproduce with");

// 3) verified-against-gateway bullet
c = c.replace(/- \*\*Verified against the live gateway \(2026-12-03\)\.\*\* All 29 models are listed by\n  `GET \/v1\/models` and were exercised with real streamed requests\. One,\n  `deepseek\/deepseek-v4-flash-0731`, accepts the request with `200` and then kills\n  the stream before the first token with `upstream_error: The model interrupted\n  the stream before completion`; the other 28 answer\./,
  "- **Verified against the live gateway (2026-12-03).** `GET /v1/models` listed 29\n  ids and every one was exercised with real requests; the 28 healthy ones answer\n  and `deepseek/deepseek-v4-flash-0731` was retired (see Deprecated ids).");

// 4) image matrix tail
c = c.replace(/ in 4\.2s via captioning\. `deepseek\/deepseek-v4-flash-0731` never answers at all\n  \(broken upstream\) and stays out of the handoff list\./,
  " in 4.2s via captioning.");

// 5) the "not implemented yet"-adjacent paragraph about the broken stream
c = c.replace(/\n\n`deepseek\/deepseek-v4-flash-0731` is listed by the gateway but ends every stream\nwith `upstream_error: The model interrupted the stream before completion` before\nthe first token, streamed and not\. It stays in the config; the proxy's 5xx retry\ndoes reach it, the model itself is the problem\./,
  "");

fs.writeFileSync("README.md", c);
const after = (c.match(/0731/g) || []).length;
console.log("0731 mentions:", before, "->", after);
const lines = c.split("\n").map((l, i) => [i + 1, l]).filter(([, l]) => l.includes("0731"));
for (const [n, l] of lines) console.log(n + ": " + l.trim().slice(0, 90));
