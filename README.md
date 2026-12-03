# waveai-proxy

An OpenCode V2 plugin (and standalone daemon) that sits between OpenCode and the
WaveAI gateway (`https://api.usewave.ai/v1`) and makes it behave: **account-wide rate
limiting**, an **overflow spill** when the scarce model is saturated, and a
**compaction fallback**. Everything else is a transparent passthrough — the
inbound `authorization` header is forwarded unchanged and the request body
(including the model id) goes upstream byte-exact, images included.

No credentials are stored in this repository.

Sibling of [fasfas-proxy](https://github.com/notBlubbll/fasfas-proxy), retargeted
at WaveAI: different upstream, different model ids (`vendor/model`), WaveAI's own
limits, and the vision/compaction defaults moved to WaveAI models.

## Why

WaveAI caps a key at **20 requests/minute and 1,000,000 tokens/minute**, shared by
every model, and answers `429` when a turn bursts past it ? which happens
constantly with subagents, retries and parallel tool calls:

```json
{"error":{"code":"rate_limit_exceeded",
  "message":"zhipu/glm-5.3-flash request limit reached (20 requests per minute). Try again in 49s.",
  "param":"model","type":"rate_limit_error"}}
```

OpenCode surfaces that as a failed turn. The proxy reads the limit out of that
message and paces requests locally instead, so the cap is never reached.

Two smaller jobs ride along: a model that is saturated can spill to a fallback
instead of queueing, and a compaction summary that the provider blocks is re-run
on a different model instead of killing the turn.

## Models

Every model WaveAI lists, with the account's published cap applied to all of
them. Context windows are estimates (the gateway does not publish per-model
windows); the big-context families get 1M, the small and mid ones 262k or 131k.

| Model | Context | Output | Image | Tools | Req/min | Tok/min |
| --- | --- | --- | --- | --- | --- | --- |
| `amazon/ergo-1.0` | 1,048,576 | 65,536 | not tested | yes | 20 | 1,000,000 |
| `anthropic/claude-haiku-5.5` | 200,000 | 32,768 | not tested | yes | 20 | 1,000,000 |
| `anthropic/claude-opus-5.5` | 200,000 | 32,768 | not tested | yes | 20 | 1,000,000 |
| `deepseek/deepseek-v4.1-flash-1017` | 1,048,576 | 65,536 | not tested | yes | 20 | 1,000,000 |
| `deepseek/deepseek-v4.1-flash-1017:cocaine` | 1,048,576 | 65,536 | not tested | yes | 20 | 1,000,000 |
| `deepseek/deepseek-v4.1-flash-1017-uncensored` | 1,048,576 | 65,536 | not tested | yes | 20 | 1,000,000 |
| `deepseek/deepseek-v4-flash-0731` | 1,048,576 | 65,536 | not tested | yes | 20 | 1,000,000 |
| `minimax/minimax-m3.1-flash` | 262,144 | 32,768 | not tested | yes | 20 | 1,000,000 |
| `moonshotai/kimi-k3` | 262,144 | 32,768 | not tested | yes | 20 | 1,000,000 |
| `moonshotai/kimi-k2.7-code` | 262,144 | 32,768 | not tested | yes | 20 | 1,000,000 |
| `moonshotai/kimi-k2.6` | 262,144 | 32,768 | not tested | yes | 20 | 1,000,000 |
| `moonshotai/kimi-k2.5` | 262,144 | 32,768 | not tested | yes | 20 | 1,000,000 |
| `openai/gpt-oss-120b:turbo` | 131,072 | 32,768 | not tested | yes | 20 | 1,000,000 |
| `openai/gpt-6.2-astra` | 1,048,576 | 65,536 | not tested | yes | 20 | 1,000,000 |
| `qwen/qwen3.8-27b` | 131,072 | 32,768 | not tested | yes | 20 | 1,000,000 |
| `qwen/qwen3.8-27b-uncensored` | 131,072 | 32,768 | not tested | yes | 20 | 1,000,000 |
| `qwen/qwen3.8-flash-next` | 131,072 | 32,768 | not tested | yes | 20 | 1,000,000 |
| `stepfun/step-5-preview` | 131,072 | 32,768 | not tested | yes | 20 | 1,000,000 |
| `tencent/hy4-flash` | 131,072 | 32,768 | not tested | yes | 20 | 1,000,000 |
| `thinkingmachines/inkling-2-small` | 131,072 | 32,768 | not tested | yes | 20 | 1,000,000 |
| `xiaomi/mimo-v2.6-pro` | 131,072 | 32,768 | not tested | yes | 20 | 1,000,000 |
| `xiaomi/mimo-v2.6-flash` | 131,072 | 32,768 | not tested | yes | 20 | 1,000,000 |
| `zhipu/glm-5.4` | 1,048,576 | 65,536 | not tested | yes | 20 | 1,000,000 |
| `zhipu/glm-5.3` | 1,048,576 | 65,536 | not tested | yes | 20 | 1,000,000 |
| `zhipu/glm-5.3-flash` | 1,048,576 | 65,536 | ✅ native | yes | 20 | 1,000,000 |
| `zhipu/glm-5.3-flash:turbo` | 1,048,576 | 65,536 | not tested | yes | 20 | 1,000,000 |
| `zhipu/glm-5.3-flash-uncensored` | 1,048,576 | 65,536 | not tested | yes | 20 | 1,000,000 |
| `zhipu/glm-5.2` | 1,048,576 | 65,536 | not tested | yes | 20 | 1,000,000 |

> The limits are **per key and account-wide within that key**. All models share one
> 20 requests/minute and 1,000,000 tokens/minute window: saturating one model
> exhausts every other model too. A second key is a second window, which is the
> only way to get more headroom.

- **Speed ranking (2026-12-03, definitive: 29 models x 3 runs, median of end-to-end
  wall clock from send to last text frame ? TTFT and reasoning tokens included ?
  ~12k-token prompt, 800 max output tokens). Fastest model:
  openai/gpt-oss-120b:turbo at 424.9 tok/s.** Full order, tok/s:
  gpt-oss-120b:turbo 424.9 ? glm-5.3 251.7 ? glm-5.4 225.1 ? glm-5.3-flash:turbo
  196.6 ? glm-5.2 154.0 ? claude-haiku-5.5 146.0 ? hy4-flash 143.6 ?
  minimax-m3.1-flash 136.8 ? deepseek-v4.1-flash-1017:cocaine 135.0 ?
  step-5-preview 134.6 ? ergo-1.0 132.6 ? inkling-2-small 121.5 ? kimi-k3 85.0 ?
  glm-5.3-flash-uncensored 75.1 ? claude-opus-5.5 66.7 ? kimi-k2.6 61.1 ?
  qwen3.8-27b-uncensored 60.8 ? mimo-v2.6-pro 60.0 ? gpt-3.5-turbo 59.1 ?
  kimi-k2.5 56.1 ? gpt-6.2-astra 56.1 ? kimi-k2.7-code 48.9 ? glm-5.3-flash 48.3 ?
  qwen3.8-flash-next 46.3 ? deepseek-v4.1-flash-1017 40.1 ?
  deepseek-v4.1-flash-1017-uncensored 36.1 ? mimo-v2.6-flash 13.1 ?
  qwen3.8-27b 9.1. `deepseek-v4-flash-0731` produced no tokens at all (broken
  upstream, see below). Reproduce with `node test/speed-test.mjs --repeat 3`.
  - The `turbo` variants earn their name: glm-5.3-flash:turbo is 4x the base
    flash (196.6 vs 48.3) with the best TTFT of the GLM family (849ms vs 3212ms).
  - Cheapest fast pair: glm-5.3-flash:turbo ($0.12/$0.42 per Mtok) at ~197 tok/s;
    most expensive is gpt-6.2-astra ($8/$40) and also one of the slowest (56.1).
  - mimo-v2.6-flash (13.1) and qwen3.8-27b (9.1) are unusable for interactive
    turns; qwen3.8-27b is also the model that cannot read images.

- **Image matrix (2026-12-03, real 8x8 PNG, "what colour is this?"):** 22 of 29
  answered with the colour ? every GLM, DeepSeek 4.1, Kimi, MiniMax, Claude,
  `gpt-6.2-astra`, `hy4-flash`, `inkling-2-small`, `ergo`-class routers' models,
  `mimo` and `step-5-preview`. `qwen/qwen3.8-27b` refuses images (`400 could not
  process the provided image input`) and is captioned via
  `WAVE_PROXY_VISION_TARGETS`. Five models could not be verified because the
  gateway served them `503 temporarily offline for maintenance` on every attempt
  across an hour (`amazon/ergo-1.0`, `openai/gpt-3.5-turbo`,
  `openai/gpt-oss-120b:turbo`, `zhipu/glm-5.2`, `zhipu/glm-5.3`) ? they stay
  declared text-only until a green window; a rejected image is still retried with
  captions automatically, so nothing fails a turn.
- **Verified against the live gateway (2026-12-03).** All 29 models are listed by
  `GET /v1/models` and were exercised with real streamed requests. One,
  `deepseek/deepseek-v4-flash-0731`, accepts the request with `200` and then kills
  the stream before the first token with `upstream_error: The model interrupted
  the stream before completion`; the other 28 answer. Model ids are the gateway's
  own `vendor/model` ids, colons included, and go upstream byte-exact.
- **The limits are shared, not per model.** Measured 2026-12-03: 16 requests
  round-robin across four different models, then `429` on all four at once with
  `Rate limit reached (20 requests per minute)`. The window belongs to the key, so
  the proxy keeps one pool for every model and paces against it
  (`WAVE_PROXY_LIMIT_SCOPE=account`, the default). Set
  `WAVE_PROXY_LIMIT_SCOPE=model` only for a gateway that really meters per model.
- Tools, streaming and the five reasoning efforts (`low`, `medium`, `high`,
  `xhigh`, `max`) work on the reasoning models tested (`zhipu/glm-5.3-flash`
  returned a real `tool_calls` frame; six models across three vendors accepted
  `reasoning_effort` and streamed `reasoning_content`).
- **Image input is verified model by model** (a real 8x8 PNG, "what colour is
  this?"): 22 of 29 answered with the colour. `qwen/qwen3.8-27b` is the one that
  refuses images (`400 could not process the provided image input`), so it is in
  `WAVE_PROXY_VISION_TARGETS` and gets its images captioned upstream of the
  request. The other six could not be tested while offline for maintenance
  (`amazon/ergo-1.0`, `openai/gpt-3.5-turbo`, `openai/gpt-oss-120b:turbo`,
  `zhipu/glm-5.2`, `zhipu/glm-5.3`, plus `deepseek/deepseek-v4-flash-0731` which
  never answers), so they stay declared text-only; a rejected image is retried
  with captions automatically, so they still get an answer.
- Context windows are estimates the gateway does not publish: 1M for the
  big-context families, 200k for the Claude entries, 262k for Kimi/MiniMax, 131k
  for the small ones, 16k for `gpt-3.5-turbo`. They only drive compaction
  trimming; each model's real ceiling wins.

> **Costs** in `/usage` and the panel are reference prices from
> [models.dev](https://models.dev) (USD per 1M tokens, resolved 2026-12-03, source
> per row in `PRICING_SOURCES` in `index.js`). WaveAI publishes no prices and
> currently bills nothing, so the numbers are what the same weights would cost at
> their upstream: a `$0` cost column means a model with no catalog price, and the
> totals move the moment WaveAI starts billing if the rates match. Override any row
> with `WAVE_PROXY_PRICING="model=in/out/cached,..."`.

Everything in the table is overridable by the env vars below.

### Deprecated ids

Model ids from the previous gateway (fasfas). They are not offered, limited or
listed in the panel, and they are not in `opencode.waveai.json`. They are kept
here, with their last known settings, because a usage log imported from that
gateway still refers to them; the proxy prices those historical rows and the
panel hides them.

| Model | Context | Output | Image | Req/min | Tok/min | Status | Retired | Why |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `qwen3.8-27b` | 1,000,000 | 65,536 | ✅ native | 20 | 3,000,000 | removed | 2026-11-16 | gone from `/v1/models`; calls return `404` |
| `sonnet-5.5` | 1,000,000 | 65,536 | ? native | 6 | 1,000,000 | removed | 2026-11-17 | gone from `/v1/models`; calls return `404` |
| `opus-5.5` (Claude Opus 5.5) | not recorded | not recorded | ? native | 100 | 5,000,000 | archived | 2026-11-19 | not on the gateway list; limits from the dashboard |
| `gemini-4hy` (Gemini 4 Hydrogen) | 1,000,000 | 65,536 | not tested | 20 | 3,000,000 | removed | 2026-11-16 | listed briefly; upstream rejected every call, then it left `/v1/models` |
| `deepseek-v4.1-flash` | 1,048,576 | 65,536 | not tested | 50 | 5,000,000 | removed | 2026-11-29 | replaced by `deepseek-v4.1-flash-1017` |
| `haiku-5.5` | 1,000,000 | 65,536 | ✅ native | 30 | 1,000,000 | removed | 2026-11-29 | gone from `/v1/models` |
| `kimi-k3.1-pro` | 1,048,576 | 65,536 | not tested | 20 | 2,000,000 | removed | 2026-11-29 | gone from `/v1/models` |
| `mai-image-2.7-flash` | 4,096 | 4,096 | image out | none | none | removed | 2026-11-29 | image generation; gone from `/v1/models` |
| `mai-image-2.7` | 4,096 | 4,096 | image out | none | none | removed | 2026-11-29 | image generation; gone from `/v1/models` |

- Retired models are not in either config and are not offered or limited. Their
  old config entries are in `git log` if one returns.
- Requests a retired model already served stay in the usage history with their
  cost (the proxy keeps their price internally), but the panel shows no row for it.
- To restore one: add its limits to `WAVE_PROXY_LIMITS` / `WAVE_PROXY_TOKEN_LIMITS`
  and its rates to `PRICING_DEFAULT` in `index.js`, then re-add the model to the
  provider config.

### How the limits were confirmed

WaveAI publishes 20 requests/minute and 1,000,000 tokens/minute per key. Both were
confirmed against the live gateway on 2026-12-03, and the second probe is the one
that matters:

| Probe | Result |
| --- | --- |
| 24 sequential requests to one model | `429 Rate limit reached (20 requests per minute)` |
| **24 requests round-robin across 4 different models** | **16 × `200`, then `429` on all four at once**: `Rate limit reached (20 requests per minute)` |

The second row is the finding: model choice does not buy a fresh budget, so the
window belongs to the key. That is why the proxy pools every model onto one
limiter instead of giving each its own.

Against the same gateway the pacer absorbs those `429`s itself — 24 requests
against a 20/minute window completed with no `429` reaching the client, the
throttled ones waiting out `retry-after`. `GET /models` does not consume the
budget.

## Install

### As an OpenCode plugin

Copy the plugin into the global plugin directory:

```sh
cp -r waveai-proxy ~/.config/opencode/plugins/waveai-proxy
```

One plugin dir carries both parts: `index.js` (the proxy) and
`gui-experimental.cjs` (the desktop panel) sit side by side, so a single
directory covers server and panel — the same merged layout prism adopted when it
dropped its split `prism-proxy` + `desktop-usage-panel` setup.

OpenCode discovers plugins there on start — no config entry required. Then point
the provider at the proxy. A complete provider block with all the models,
limits, capabilities and variants is in
[`opencode.waveai.json`](./opencode.waveai.json), which contains **no keys**:

```jsonc
{
  "providers": {
    "waveai": {
      "package": "@opencode-ai/ai/providers/openai-compatible",
      "settings": {
        "baseURL": "http://127.0.0.1:17336/v1",
        "apiKey": "{env:WAVE_API_KEY}",
        "timeout": 1800000,
        "headerTimeout": 600000,
        "chunkTimeout": 600000
      }
    }
  }
}
```

The key lives in the environment of the OpenCode server process, which forwards
it to the proxy, which forwards it upstream:

```powershell
[Environment]::SetEnvironmentVariable("WAVE_API_KEY", "<key>", "User")   # PowerShell
```

```sh
export WAVE_API_KEY="<key>"                                              # bash / zsh
```

### As a standalone daemon

The same file runs outside OpenCode, which is handy for testing against the
gateway directly:

```sh
node index.js        # or: bun index.js
```

## How pacing works

Every model shares one limiter window per key (account scope), with two sliding
windows inside it — requests and tokens. A request that would exceed either window
waits for the next free slot; nothing is dropped or rejected. The per-model
counters in `/status` still record what each model spent, but the budget they
spend from is the account's.

- **Estimates, then reconciles.** Token use is estimated from the prompt size
  (`chars / 4`, with inline data URLs collapsed so a screenshot is not counted as
  text) and reconciled against real usage once the response completes.
- **Upstream `429` is still handled.** If a limit changed, or another client
  shares the key, `retry-after` is honoured (capped at 120s), the limit in the
  message is learned and applied, and the request is re-dispatched — up to 6
  retries inside a 10-minute budget, after which the real `429` reaches the client.
- **A prompt larger than the whole budget is still admitted.** It is clamped to
  the budget and queued behind existing traffic instead of waiting forever.
- **Transient `5xx` is retried** (`502`, `503`, `504`, `520`, `522`, `524`) with
  the same body and a 0.5/1/2/4/8s backoff, up to 5 attempts, then the real error
  is forwarded. The log line carries the body size, so a deterministic
  oversized-body failure is easy to tell apart from a genuine outage.
- **Retries are visible.** `/status` reports `retries5xx` plus a per-session map
  keyed by `x-opencode-session-id`, which the desktop plugin renders as a
  composer pill (`Working (12s · retrying 2 · HTTP 502)`).

## Overflow spill

A saturated model makes every extra request wait for a slot. With a rule, a
request that would wait longer than a threshold is sent to a fallback model
instead of queueing — the same idea as the compaction handoff, applied to
ordinary traffic.

```
WAVE_PROXY_OVERFLOW="zhipu/glm-5.3-flash=zhipu/glm-5.2:20s"
```

- Off by default: it swaps the model mid-conversation, so it is opt-in.
- The rule also applies to upstream `429`s: if the required wait exceeds the
  threshold, the request spills immediately instead of sleeping.
- A spilled response carries `x-wave-overflow: zhipu/glm-5.3-flash->zhipu/glm-5.2`, and the
  log line is `overflow sonnet-5.5 -> haiku-5.5 (…)`.
- `/status` reports the rules and a spill count per source model.
- A request never spills twice, so a fallback cannot chain.

## Images

Every model on this gateway accepts images natively, so images are forwarded
untouched — no captioning, no loss of pixels. That matters for anything that has
to *see* the picture rather than hear about it.

If an upstream does reject an image request with `400`, the proxy retries that
request **once** with the images captioned by `zhipu/glm-5.3-flash`, so a text-only
endpoint — or a corrupt image — still gets a usable answer instead of a failed
turn. Captions are cached by image hash (1h TTL, 200 entries).

```
upstream rejected an image request for sonnet-5.5 (400); retrying with captions :: …
```

> A `400` here is usually about the image bytes, not vision support: the
> Anthropic-backed models validate the PNG and reject one whose chunk CRC is
> wrong, while the GLM/Qwen/DeepSeek endpoints accept it silently.

No model is captioned by default, because image support is not verified per
model. To force captioning for one that is genuinely blind:

```sh
WAVE_PROXY_VISION_TARGETS="qwen/qwen3.8-27b,other-text-only-model"
```

Accepted image shapes for that path: `image_url`, `image` with `source.data`, and
`input_image`. If the vision call fails, the image becomes
`[Image attached by the user — vision analysis unavailable]` and the turn proceeds.

## Compaction protection

Compaction sends the whole session as one large, tool-less request. When the
provider ends that stream with a `content-filter` finish reason, OpenCode aborts
with *"Compaction summary was blocked by the provider"* — a safety decision, not a
quota problem.

A request counts as compaction when it carries **no tools** and its messages
exceed `WAVE_PROXY_COMPACTION_MIN_BYTES` characters. Such a request:

1. **waits for a quiet window** — it will not start while another request is in
   flight, so it never competes for the per-minute budget (120s ceiling);
2. **is buffered**, because the finish reason only arrives at the end and the
   decision depends on it;
3. **fails over** to `WAVE_PROXY_COMPACTION_MODEL` (`zhipu/glm-5.3-flash`) on a
   content-filter finish, an error finish, or any `4xx` — a different upstream
   applies a different classifier, so the same body usually summarizes fine.

```
compaction blocked model=zhipu/glm-5.3 status=200 finish=content_filter; handing off to zhipu/glm-5.3-flash
compaction handoff model=zhipu/glm-5.3-flash status=200 finish=stop bytes=4821
```

Normal tool-carrying requests are never buffered or rerouted, so streaming latency
is unchanged outside compaction.

## Keys

> **One key per user.** Every user should have exactly one key. Using more than
> one is at your own risk: the gateway may treat extra keys as a way around its
> limits, and any consequence of that is yours, not this project's. Multi-key
> support exists because the proxy can handle it, not because it is endorsed.

The gateway meters each key on its own, so a second key is a second set of
account windows. Keys are added in the panel's **Keys** section and stored in
`keys.json` next to the plugin (never in the repo, never in `opencode.json`,
which holds only a placeholder credential).

- **One session is one key.** A session is pinned to a key the first time it is
  seen, and every request it makes is charged to that key's windows and no other.
  There is no round-robin and no borrowing: a session on key 1 never spends
  key 2's budget.
- **New sessions take the key with fewer live sessions.** "Live" means seen in the
  last 30 minutes; sessions that ended hours ago do not count as load. Pins are
  forgotten after 14 days.
- **Pins follow their key.** Removing key 1 shifts key 2 down, and its sessions go
  with it. Sessions that were on the removed key are placed again on their next
  request.
- **Totals scale with keys.** `/status` and the panel report the per-key cap times
  the number of keys, so one key shows the original numbers and two show double.
- The panel lists live sessions as a table: session, key, model, **Req** (requests
  this session sent in the last minute out of its key's per-minute cap, e.g. `3/6`),
  **TPM** (its tokens in the last minute as a share of the key's token cap) and
  state. The tooltips add the whole key's use. Both are rolling-minute counts
  recomputed on every poll, so they empty on their own as requests age out. A
  session whose request overflowed shows the model that served it with a `*` (the
  tooltip names the model it was meant for), and the main table marks a model with
  `*N` (N = requests that overflowed onto it in the last minute) while it is
  serving overflow from another. Each key row has **Show**, **Edit**, **Pin** (glue the open session to it) and
  **×**.

The provider's `apiKey` in OpenCode only has to be non-empty once keys are in the panel's Keys section: the proxy replaces the inbound credential with the pooled key for the session. The example uses `{env:WAVE_API_KEY}`; any placeholder works.

## Configuration

| Env var | Default | Meaning |
| --- | --- | --- |
| `WAVE_PROXY_PORT` | `17336` | listen port (`127.0.0.1` only) |
| `WAVE_PROXY_UPSTREAM` | `https://api.usewave.ai/v1` | upstream base URL |
| `WAVE_PROXY_LIMITS` | table above | requests: `model=max/window`, `*=fallback`, `0` = unlimited. In account scope only the `*` entry sets the budget |
| `WAVE_PROXY_TOKEN_LIMITS` | table above | tokens: `model=tokens/window` (only `*` in account scope) |
| `WAVE_PROXY_LIMIT_SCOPE` | `account` | `account` = one window shared by every model (WaveAI's real metering); `model` = a window per model |
| `WAVE_PROXY_PRICING` | table above | `model=in/out/cached`, USD per 1M tokens |
| `WAVE_PROXY_RL_BUDGET_MS` | `600000` | wall-clock ceiling for `429` waits per request |
| `WAVE_PROXY_VISION` | on | `0` disables the caption fallback |
| `WAVE_PROXY_VISION_TARGETS` | (none) | models to caption for unconditionally (`*`, `prefix*` allowed) |
| `WAVE_PROXY_VISION_MODEL` | `zhipu/glm-5.3-flash` | captioning model |
| `WAVE_PROXY_VISION_PROMPT` | built-in | caption prompt override |
| `WAVE_PROXY_OVERFLOW` | (none) | `from=to:wait` spill rules, e.g. `zhipu/glm-5.3-flash=zhipu/glm-5.2:20s` |
| `WAVE_PROXY_COMPACTION` | on | `0` disables compaction protection |
| `WAVE_PROXY_COMPACTION_MODEL` | `zhipu/glm-5.3-flash` | fallback for blocked summaries |
| `WAVE_PROXY_COMPACTION_MIN_BYTES` | `20000` | prompt size that marks a tool-less request as compaction |
| `WAVE_PROXY_IMAGE_SHRINK_MB` | `8` | body size (MB) where the oldest images are replaced by a note, until the body is 90% of this size |
| `WAVE_PROXY_MAX_IMAGES` | `6` | max image parts kept in a request; older ones become `(Image previously shared)` |
| `WAVE_PROXY_PING_TIMEOUT_MS` | `30000` | hard limit for one ping, including any wait for a limiter slot |
| `WAVE_PROXY_PING_WAIT_MS` | `180000` | slot wait for a ping; capped by the ping timeout above |

Window units are `ms`, `s`, `m`, `h`. A plugin code change needs a service
restart: a config reload deliberately reuses the running instance instead of
closing it, so a reload cannot kill streams that are mid-turn.

## Endpoints

- `GET /healthz` → `waveai-proxy OK`
- `POST /admin/reload` (header `x-wave-admin: 1`) → swaps in the current
  `index.js` without restarting the OpenCode service. The new file is loaded
  first, so a broken edit leaves the running proxy untouched. Requests already in
  flight finish on the old code. Keys, pins and usage history carry over; the
  in-memory rate windows start empty.
- `GET /keys` → masked keys, live session counts per key, the pins, and every
  session seen in the last 30 minutes with its key, state and last model.
  `POST /keys` takes `{"add":…}`, `{"set":n,"key":…}`, `{"remove":n}` or
  `{"pin":{"session":…,"key":n}}`. `GET /keys/reveal?slot=n` returns one full key
  to a local client only, and refuses browser origins.
- `GET /status` → limits, vision config, compaction config, per-model counters
  (`total`, `throttled`, `retries`, `tokensUsed`), CORS enabled, `no-store`
- `GET /usage` → per-model totals for `24u` (since 00:00 UTC), `24h`, `7d`, `30d`, `all`:

```json
{
  "pricing": { "zhipu/glm-5.3-flash": { "in": 0, "out": 0, "cached": 0 } },
  "windows": { "24h": { "requests": 643, "input": 9274153, "output": 69089, "cost": 10.1 } },
  "models": {
    "24h": {
      "zhipu/glm-5.3-flash": { "requests": 111, "input": 4578856, "output": 31554, "reasoning": 0,
                      "cached": 0, "cachedPct": 0.4, "inputReal": 147328380,
                      "avgTps": 0, "meanTps": 0, "medTps": 0, "lastTps": 0, "tpsN": 0,
                      "ttftMs": 0, "ttftN": 0, "avgMs": 0, "cost": 9.473252, "seeded": 1 }
    }
  },
  "lifetime": { "zhipu/glm-5.3-flash": { "requests": 111, "input": 4578856, "output": 31554 } }
}
```

Costs bill cached tokens at the cached-read rate instead of the input rate.
Records live in `.waveai-usage.jsonl` (30-day retention) and lifetime totals in
`.waveai-usage.json`.

**How the speed numbers are measured**

- **tok/s** is decode speed. The clock starts at the first streamed frame that
  carries model text (not the first byte), and stops at the last one. Output
  tokens after the first are divided by that window. The panel's average is
  token-weighted: all measured tokens over all measured time. The tooltip also
  shows the mean and median of the per-request rates, and the latest one.
  Replies under 16 tokens, replies that arrive in one frame, and non-streamed
  replies are left out, because their timing is noise.
- **TTFT** is time to first token: request sent to the first text frame.
- **cached %** is cached ÷ input, from requests the proxy carried. Imported
  history has no cache data and is left out. Claude models (haiku, sonnet) only
  cache when requests carry `cache_control`, which the example config enables with
  `compatibility.cacheFormat: "anthropic"`. DeepSeek and GLM cache automatically.

### Seeding history

The proxy only knows about requests it carried. Backfill from the provider
dashboard so the panel is not empty on day one:

```sh
node scripts/seed-usage.mjs --dir ~/.config/opencode/plugins/waveai-proxy \
  --data scripts/billing-2026-11-15.json --hours 2
```

The bundled `scripts/billing-2026-11-15.json` is a snapshot from the previous
gateway (fasfas ids) kept as a format example; a WaveAI snapshot drops straight in
under its `vendor/model` ids. Seeded rows count their full request and token
totals but are excluded from the TPS and latency averages, which only real
observations can describe; re-running replaces the previous seeds.

## Desktop sidebar panel

`gui-experimental.cjs` (in the same plugin dir as `index.js`) adds a **WaveAI
usage** tab to the session side region:

- summary cards for requests, input, output and cost;
- one row per model — requests, in, out, reasoning, cached, tok/s, latency, cost;
- a totals row with the same padding as the model rows;
- a `24u | 24h | 7d | 30d | all` switch (default `24u`, since 00:00 UTC), a **↻** refresh button and 5s auto-refresh;
- a composer pill while the routed session is working:
  `Working (12s · retrying 2 · HTTP 502)`, the retry part appearing only when the
  proxy is re-sending a request. This replaces a standalone working-timer plugin —
  install one or the other, never both, or you get two pills;
- opens from the side region's **+** menu or the command palette.

Two reliability notes, adopted from prism's split-layout fix series: the panel
keeps polling while a tab is hidden (it used to permanently freeze after 15s
away), and the last fetched usage/keys/sessions are cached at module scope, so
switching sessions renders the last known data immediately instead of sitting
empty for a refresh interval.

The panel registers itself under the id `waveai-meters` on purpose: every other
usage panel in the plugin folder (fasfas, prism, coralbricks, zarnkina) tests
`input.open.includes("usage")`, so any WaveAI slot whose id contained "usage" was
claimed by the fasfas tab ? clicking WaveAI usage opened fasfas's panel.

It is an experimental GUI plugin (`gui-experimental.cjs`), prebuilt as CommonJS
with no build step, so it is copied rather than compiled. The desktop reads the
bundle when a window starts — restart the window after copying. Options when the
plugin is listed in `opencode.jsonc`: `refreshMs` (min 1000) and `usageEndpoint`.

## Verified against the live gateway

```
24 requests against the 20/min window       -> zero 429s reached the client
24 requests across 4 models                 -> 429 on all 4 at once: the cap is per key, not per model
8x8 solid PNG through the proxy                 -> 200, model named the colour ("Blue")
vision handoff on a rejected image              -> retried once with captions
unsupported model over a broken stream          -> 200, then a clear upstream_error frame
```

`deepseek/deepseek-v4-flash-0731` is listed by the gateway but ends every stream
with `upstream_error: The model interrupted the stream before completion` before
the first token, streamed and not. It stays in the config; the proxy's 5xx retry
does reach it, the model itself is the problem.

## Tests

```sh
node test/run-tests.mjs                        # offline, mock upstream, fast
WAVE_API_KEY=... node test/live-check.mjs     # real gateway, via the proxy
WAVE_API_KEY=... node test/speed-test.mjs     # tok/s + TTFT per model, via the proxy
WAVE_API_KEY=... node test/speed-test.mjs --direct   # raw gateway; ONLY when
                                               # nothing else shares this key
```

The 20/min window is account-wide, so every direct-to-gateway call eats the same
budget the proxy is pacing. The speed test and live check therefore go through the
proxy by default; `--direct` exists for measuring raw model speed and 429s the
account if anything else is using the key concurrently.

139 offline assertions cover passthrough and streaming, `/v1` path handling,
request pacing past a 2-per-second window, token budgets, per-model window
isolation, `429` absorption, images forwarded untouched, caption fallback after a
`400`, overflow spill on both queue wait and upstream `429`, compaction
detection/defer/fallback, and `/usage` accounting with pricing.

## Operational notes

- Listen address is fixed to `127.0.0.1`; if the port is busy the plugin retries
  every 5s, so a standalone instance can hand over to the plugin without manual
  steps.
- Logs go to the OpenCode server log plus `.waveai-proxy.log`, truncated at 2 MB.
  Every request is logged with model, stream flag, bytes, status, finish reason
  and duration; non-2xx bodies are logged in full.
- Request bodies are buffered so retries can replay them and compaction can
  inspect the finish reason before forwarding.
- Process-level crash guards keep a plugin rejection from taking down the server.
- One plugin dir (`plugins/waveai-proxy/`) holds `index.js` and the GUI bundle;
  the state files (`keys.json`, `.waveai-usage.json(l)`, log) live next to them,
  so moving to the merged layout keeps the key pool and usage history where they
  were. The obsolete `plugins/waveai-usage/` dir is removed by
  `scripts\deploy.ps1`; the desktop picks the bundle up on its next start.

## Not implemented yet

Only add these if the gateway misbehaves: SSE chunk schema validation,
transparent retry for 5xx and dropped streams, finish-reason injection,
buffer-until-complete mode, mid-stream continuation, in-band error detection,
tool-call text repair, and keepalive comments while a request is queued.

## License

MIT
