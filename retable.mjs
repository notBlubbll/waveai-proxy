import fs from "node:fs";
let c = fs.readFileSync("README.md", "utf8");
// The emoji were mojibake'd by the earlier write (file read as latin-1 chunks).
// Rewrite the whole table block in one clean pass, ASCII-safe this time.
const ROWS = [
  ["amazon/ergo-1.0", "1,048,576", "65,536", "via captioning", "yes"],
  ["anthropic/claude-haiku-5.5", "200,000", "32,768", "native", "yes"],
  ["anthropic/claude-opus-5.5", "200,000", "32,768", "native", "yes"],
  ["deepseek/deepseek-v4.1-flash-1017", "1,048,576", "65,536", "native", "yes"],
  ["deepseek/deepseek-v4.1-flash-1017:cocaine", "1,048,576", "65,536", "native", "yes"],
  ["deepseek/deepseek-v4.1-flash-1017-uncensored", "1,048,576", "65,536", "native", "yes"],
  ["minimax/minimax-m3.1-flash", "262,144", "32,768", "native", "yes"],
  ["moonshotai/kimi-k3", "262,144", "32,768", "native", "yes"],
  ["moonshotai/kimi-k2.7-code", "262,144", "32,768", "native", "yes"],
  ["moonshotai/kimi-k2.6", "262,144", "32,768", "native", "yes"],
  ["moonshotai/kimi-k2.5", "262,144", "32,768", "native", "yes"],
  ["openai/gpt-3.5-turbo", "16,385", "16,384", "via captioning", "yes"],
  ["openai/gpt-6.2-astra", "1,048,576", "65,536", "native", "yes"],
  ["openai/gpt-oss-120b:turbo", "131,072", "32,768", "via captioning", "yes"],
  ["qwen/qwen3.8-27b", "131,072", "32,768", "no (400)", "no (400)"],
  ["qwen/qwen3.8-27b-uncensored", "131,072", "32,768", "native", "yes"],
  ["qwen/qwen3.8-flash-next", "131,072", "32,768", "native", "yes"],
  ["stepfun/step-5-preview", "131,072", "32,768", "native", "yes"],
  ["tencent/hy4-flash", "131,072", "32,768", "native", "yes"],
  ["thinkingmachines/inkling-2-small", "131,072", "32,768", "native", "yes"],
  ["xiaomi/mimo-v2.6-flash", "131,072", "32,768", "native", "yes"],
  ["xiaomi/mimo-v2.6-pro", "131,072", "32,768", "native", "yes"],
  ["zhipu/glm-5.4", "1,048,576", "65,536", "native", "yes"],
  ["zhipu/glm-5.3", "1,048,576", "65,536", "via captioning", "yes"],
  ["zhipu/glm-5.3-flash", "1,048,576", "65,536", "native", "yes"],
  ["zhipu/glm-5.3-flash:turbo", "1,048,576", "65,536", "native", "yes"],
  ["zhipu/glm-5.3-flash-uncensored", "1,048,576", "65,536", "native", "yes"],
  ["zhipu/glm-5.2", "1,048,576", "65,536", "via captioning", "yes"],
];

const table = [
  "| Model | Context | Output | Image | Tools | Req/min | Tok/min |",
  "| --- | --- | --- | --- | --- | --- | --- |",
  ...ROWS.map(([m, ctx, out, img, tools]) =>
    `| \`${m}\` | ${ctx} | ${out} | ${img} | ${tools} | 20 | 1,000,000 |`),
].join("\n");

const start = c.indexOf("| Model | Context | Output | Image | Tools | Req/min | Tok/min |");
const end = c.indexOf("> The limits are **per key and account-wide within that key**");
if (start < 0 || end < 0) throw new Error("table anchors not found");
c = c.slice(0, start) + table + "\n\n" + c.slice(end);
fs.writeFileSync("README.md", c);
console.log("table rebuilt, rows:", ROWS.length);
