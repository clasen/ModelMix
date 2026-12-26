---
name: modelmix
description: Instructions for using the ModelMix Node.js library to interact with multiple AI LLM providers through a unified interface. Use when writing code that calls AI models (OpenAI, Anthropic, Google, Groq, Perplexity, Grok, Moonshot, MiniMax, Fireworks, Together, Lambda, Cerebras, OpenRouter, Ollama, LM Studio), chaining models with fallback, getting structured JSON from LLMs, adding MCP tools, streaming responses, managing multi-provider AI workflows, round-robin load balancing, or rate limiting API requests in Node.js. Also use when the user mentions "modelmix", "ModelMix", asks to "call an LLM", "query a model", "add AI to my app", or wants to integrate any supported provider.
metadata:
  tags: [llm, ai, openai, anthropic, google, groq, perplexity, grok, mcp, streaming, json-output]
---

# ModelMix Library Skill

## Overview

ModelMix is a Node.js library providing a unified fluent API to interact with multiple AI LLM providers. It handles automatic fallback between models, round-robin load balancing, structured JSON output, streaming, MCP tool integration, custom local tools, rate limiting, and token tracking.

Use this skill when:
- Integrating one or more AI models into a Node.js project
- Chaining models with automatic fallback or round-robin
- Extracting structured JSON from LLMs
- Adding MCP tools or custom tools to models
- Streaming responses from any provider
- Working with templates and file-based prompts
- Tracking token usage and costs

Do NOT use for:
- Python or non-Node.js projects
- Direct HTTP calls to LLM APIs (use ModelMix instead)

## Quick Reference

- [Installation](#installation)
- [Creating an instance](#creating-an-instance)
- [Attaching models](#attaching-models)
- [Unified effort](#unified-effort)
- [Get a text response](#get-a-text-response)
- [Get structured JSON](#get-structured-json)
- [Stream a response](#stream-a-response)
- [Extract a code block](#extract-a-code-block)
- [Get raw response (tokens, thinking, tool calls)](#get-raw-response)
- [Access full response with lastRaw](#access-full-response-with-lastraw)
- [Add images](#add-images)
- [EJS templates](#ejs-templates)
- [Round-robin load balancing](#round-robin-load-balancing)
- [MCP integration](#mcp-integration)
- [Custom local tools](#custom-local-tools)
- [Rate limiting](#rate-limiting)
- [Conversation history](#conversation-history)
- [Debug mode](#debug-mode)
- [Free-tier models](#free-tier-models)
- [Multi-provider routing](#multi-provider-routing)

## Installation

```bash
npm install modelmix
```

## Core Concepts

### Import

```javascript
import { ModelMix } from 'modelmix';
```

### Creating an Instance

```javascript
const model = ModelMix.new();

const model = ModelMix.new({
    options: { max_tokens: 4096, temperature: 0.7 },
    config: {
        system: "You are a helpful assistant.",
        max_history: 5,   // -1 = unlimited, 0 = none (default), N = keep last N
        max_tool_rounds: 25, // tool call rounds per request, -1 = unlimited
        debug: 0,          // 0=silent, 1=minimal, 2=summary, 3=full, 4=verbose
        roundRobin: false, // false=fallback, true=rotate models
        effort: 50         // unified 0..100, or -1 adaptive
    }
});
```

### Attaching Models

Chain shorthand methods to attach providers. First model is primary; others are fallbacks (or rotated if `roundRobin: true`):

```javascript
const model = ModelMix.new()
    .opus55()          // primary
    .gpt6astra()       // fallback 1
    .gemini38flash()   // fallback 2
    .addText("Hello!")
```

If `opus55` fails, it automatically tries `gpt6astra`, then `gemini38flash`.

The equivalent `chain()` form accepts public shortcut names directly in the
same order. Append `@effort` for a per-model override: a unified integer (`-1` or
`0`–`100`), or an exact supported name such as `low`, `medium`, `high`, `xhigh`,
or `max`. `none`, `minimal`, `adaptive`, and `disabled` are accepted where the
model's effort mapping exposes them. Names resolve per provider; unsupported
names throw, and models with only numeric thinking budgets need a numeric suffix.
Explicit native options still win. Without the suffix, the entry inherits `config.effort`, or keeps the
provider default when no chain effort is configured:

```javascript
const model = ModelMix.new()
    .chain('opus55@high', 'gpt6astra@high', 'gemini38flash@-1')
    .addText('Hello!');
```

### Instance plugins

Register middleware with `.use({ name, execute })`. Plugins are scoped to the instance, run in registration order, and receive the rendered provider-neutral request. They may edit `context.request`, call `next()`, or return a complete ModelMix result. `context.signal` is the current execution's `AbortSignal` and is inherited by `context.invoke()` children.

```javascript
model.use({
    name: 'metrics',
    async execute(context, next) {
        const result = await next();
        return { ...result, executionId: context.execution.executionId };
    }
});
```

`context.invoke()` starts a child without conversation history. Its `plugins` policy is `'inherit'`, `'none'`, `{ include: [...] }`, or `{ exclude: [...] }`. Passing `model` routes the child through another ModelMix worker chain while preserving execution-tree metadata. Child invocations may pass `assign` with either `system` or `systemFile`; `systemFile` uses the ordinary ModelMix EJS renderer and relative includes.

The optional `@modelmix/rlm` package is a separate workspace/npm package for recursive processing of large structured inputs. Pass Markdown through `documents: { name: { format: 'markdown', content } }`, register named ModelMix worker chains, and provide every runtime limit explicitly. A worker uses either `model: anotherModelMixInstance` or `useParent: true`. Its planner sees content-free variable size/shape metadata, while document values and generated orchestration code stay inside a QuickJS (WebAssembly) sandbox that runs in a worker thread. RLM planner prompts are Markdown files rendered with the normal child `assign` plus `systemFile` path.

### Loading local skills

Use the included skills plugin to expose local `SKILL.md` instructions to a model with tool-call support:

```javascript
import { ModelMix } from 'modelmix';
import { skills } from 'modelmix/plugins/skills/index.js';
const model = ModelMix.new()
    .gpt6astra()
    .opus55()
    .use(await skills({ paths: ['./skills/writing'] }))
    .addText('Use the writing skill to revise this paragraph: ...');
const answer = await model.message();
```

Paths identify explicit skill directories or `SKILL.md` files relative to the working directory. YAML `name` and `description` must be non-empty strings. The system prompt receives only the catalog; `read_skill({ name })` loads instructions and `read_skill({ name, path })` reads a supporting UTF-8 file inside that skill directory. Instructions are literal, never EJS-rendered. Skill metadata and instructions are snapshots; recreate the plugin to reload them. References are read on demand. The plugin supplies no script execution or automatic permissions from skill metadata.

Plugin tools use `context.request.tools.push({ tool, callback })`. They coexist with local/MCP tools, are scoped to the current execution, and survive tool continuations. Duplicate names fail before a provider call; the skills plugin reserves `read_skill`. Child executions receive the tools only when the plugin is inherited or the tools are explicitly passed to `context.invoke()`.

With plugin tools, native `options.tools` entries are combined with registered and plugin tools. OpenAI Responses supports this tool loop, including reasoning returned with function calls.

### Recording training data

The dataset plugin appends each successful execution as a `{"messages":[system, ...history, assistant]}` line to a JSONL file:

```javascript
import { dataset } from 'modelmix/plugins/dataset/index.js';
const model = ModelMix.new().gpt6luna().use(dataset({ file: './train.jsonl' }));
```

The assistant content is the raw model text (a JSON string in JSON mode). With `dataset({ file, think: true })`, available reasoning is stored in the final assistant message's `reasoning_content` field. Only text conversations are accepted; non-text or tool messages in the history throw before the provider call. Intermediate tool rounds within one execution are not recorded.

### Unified effort

Provider-agnostic reasoning intensity. **Not** an `options` field — use `config.effort` or `.effort(n)`.

```javascript
ModelMix.new({ config: { effort: 40 } }).sonnet55().addText('Plan this refactor').message();
ModelMix.new().deepseekV4Flash({ config: { effort: 100 } }).addText('...').message();
ModelMix.new().effort(-1).minimaxM3().addText('Quick question').message();

// Native provider fields win when already set
ModelMix.new({ config: { effort: 80 } })
  .gpt61sol({ options: { reasoning_effort: 'low' } }) // stays low
```

| | 0–19 | 20–39 | 40–59 | 60–79 | 80–100 | `-1` |
|--|------|-------|-------|-------|--------|------|
| OpenAI | `none` | `low` | `medium` | `high` | `xhigh` | — |
| Anthropic | `low` | `medium` | `high` | `xhigh` | `max` | adaptive |
| Gemini 3+\* | `minimal` | `low` | `medium` | `high` | — | dynamic |
| DeepSeek V4 | off | `low`↑ | `high`↑ | `high`↑ | `max`↑ | — |
| MiniMax M3 | off | adaptive | adaptive | adaptive | adaptive | adaptive |
| MiniMax M4 and M3.1 Flash | `low` | `medium` | `high` | `xhigh` | `max` | — |

\* GPT-6.3 Astra, GPT-6.2 Astra, GPT-6.2 Sol, GPT-6 Astra, and GPT-6.1 Sol map 0–39 / 40–59 / 60–79 / 80–99 / 100 to `low` / `medium` / `high` / `xhigh` / `max`; none of them supports `none`. GPT-6.1 Terra, GPT-6 Sol, GPT-6 Luna, and GPT-5.6 map `100` to `max` and keep `xhigh` for 80–99, with OpenAI's `none` band at 0–19. Qwen 4 supports `none` / `low` / `high` / `xhigh` and clamps 40–59 to `low`. Qwen 3.8 27B and Flash map 0–39 / 40–79 / 80–100 to `low` / `medium` / `xhigh`; Qwen 3.8 Flash is the managed production version based on Flash-Next. GLM 5.4, GLM 5.3, and GLM 5.3 Flash require reasoning and map those bands to `low` / `high` / `max`. Gemini bands: 0–24 / 25–49 / 50–74 / 75–100. Gemini 4 Carbon, 4 Argon, 3.8 Flash, and 3.7 Flash support only `low` / `medium` / `high`, so the first two bands clamp to `low`; `-1` keeps the native `medium` default of Argon, 3.8 Flash, and 3.7 Flash and sends dynamic `thinkingBudget: -1` to Carbon. Kimi K3 and K3.1 Pro map 0–59 to `low`, 60–99 to `high`, and 100 to `max`. Muse Wonder and Muse Ember map 0–19 to `minimal` and 100 to `max`. Amazon Ergo 1.0 always reasons and clamps to `low` / `medium` / `high`. DeepSeek `↑` = thinking on; `off` = thinking disabled. MiniMax `off`/`adaptive` = `thinking.disabled` / `thinking.type=adaptive`; MiniMax M4 and M3.1 Flash Preview always reason and map to `reasoning_effort`. Gemini 2.5 maps 0–100 to `thinkingBudget`. Anthropic: adaptive + `output_config.effort` on Claude 5 / Fable / Opus 4.6+ / Sonnet 4.6+ / Haiku 5.5; Haiku 4.5 uses `thinking.type=enabled` + `budget_tokens`. Effort `0` (or `@disabled`) sends `thinking.type=disabled` where accepted (Haiku 5.5, Opus 5, Opus 4.6–4.8, Sonnet 5, Sonnet 4.6 with `output_config.effort: low`; Haiku 4.5); Opus 5.6, Opus 5.5, Sonnet 5.6, Sonnet 5.5, and Fable keep adaptive `low`. Grok 4.6 maps 0–39 / 40–59 / 60–79 / 80–100 to `low` / `medium` / `high` / `xhigh`; without effort it uses native `high`. `-1` = adaptive/dynamic when available, else no-op. Levels clamp per model. Former `*think()` methods are removed — use `.effort(n).<model>()`. Kimi: `kimiK3()`.

## Available Model Shorthands

### OpenAI

Use `ModerationMix.new().openai()` with `.raw()` to classify text and images through OpenAI's Moderations endpoint. Read the results from `raw.moderation`. `ModerationMix` accepts moderation providers as ordered fallbacks, rejects generative providers, and does not generate text or support streaming.

`gpt63astra()` `gpt62astra()` `gpt62sol()` `gpt6astra()` `gpt61sol()` `gpt61terra()` `gpt6sol()` `gpt6luna()` `gpt56sol()` `gpt56terra()` `gpt56luna()` `gpt55()` `gpt55pro()` `gpt54()` `gpt54mini()` `gpt54nano()` `gpt54pro()` `gpt52()` `gptRealtime21()` `gptRealtime21Mini()` `gptRealtime()` `gptRealtimeMini()`

Every textual GPT-5 and GPT-6 shortcut registers only the official OpenAI model by default. Pass `mix: { openrouter: true }` to `ModelMix.new()` or to an individual shortcut to append its `openai/*` OpenRouter route as a fallback. Both API keys are required when that fallback is enabled. Realtime shortcuts remain official-only. `gptRealtime21()` and `gptRealtime21Mini()` accept unified effort from `none` to `xhigh`; prefer them over `gptRealtime()` and `gptRealtimeMini()`, whose models shut down on January 20, 2027.

### Anthropic
`fable52()` `fable51()` `fable50()` `opus56()` `opus55()` `opus50()` `opus48()` `opus47()` `opus46()` `sonnet56()` `sonnet55()` `sonnet5()` `haiku55()` `haiku45()`

Use `.effort(n)` (or `config.effort`) to enable Anthropic thinking — e.g. `.effort(100).opus55()`. `fable5()` and `opus5()` remain available as compatibility aliases.

`opus56()` and `sonnet56()` register `claude-opus-5-6` and `claude-sonnet-5-6` through Anthropic. Thinking is always on (native effort `medium`); `disabled` and `between_tools` thinking, forced tool choices, and assistant prefill are rejected.

`sonnet55()` registers `claude-sonnet-5-5` through Anthropic and supports `.chain('sonnet55@high')`. `sonnet5()` / `sonnet50()` remain Sonnet 5. Sonnet 5.5 uses adaptive thinking by default. To disable up-front thinking, pass `options: { thinking: { type: 'between_tools' }, output_config: { effort: 'high' } }`; this mode accepts only `low`, `medium`, or `high`. Forced tool choices (`any` / `tool`) are unsupported.

`haiku55()` registers `claude-haiku-5-5` through Anthropic and supports `.chain('haiku55@high')`. `haiku45()` remains Haiku 4.5. Haiku 5.5 uses adaptive thinking by default (native effort `medium`); `budget_tokens`, sampling params, and assistant prefill are rejected (sampling params are stripped automatically). Prompts over 100K tokens are billed at 5x the base rate.

`fable52()` registers `claude-fable-5-2` through Anthropic by default. Pass `mix: { openrouter: true }` to append `anthropic/claude-fable-5.2` as its fallback. `fable51()` registers `claude-fable-5-1` through Anthropic by default. Pass `mix: { openrouter: true }` to append `anthropic/claude-fable-5.1` as its fallback.

### Google
`geminiHelium()` `gemini4neon()` `gemini4carbon()` `gemini4argon()` `gemini38flash()` `gemini37flash()` `gemini36flash()` `gemini35flash()` `gemini35flashLite()` `gemini31flashLite()`

Gemini Helium supports `minimal` through `xhigh`: 0–99 follows the Gemini bands, 100 maps to `xhigh`, and `-1` keeps the native default. Gemini 4 Neon defaults to `high`. Effort 0–49 maps to `low`, 50–74 to `medium`, 75–99 to `high`, and 100 to `xhigh`. Use `.chain('gemini4neon@xhigh')` for maximum reasoning or `-1` for dynamic thinking. Google no longer offers Gemini 4 Argon to new users (404); prefer `gemini4carbon()`.

### Grok
`grok47()` `grok46()` `grok43()`

### Perplexity
`sonar()` `sonarPro()`

### Together
`museGlimmer30b()` `qwen36plus()` `qwen37plus()` `GLM52()` `kimiK3()`

### Moonshot
`kimiK31Pro()` `kimiK31ProHighspeed()` `kimiK3()` — require `MOONSHOT_API_KEY`. `kimiK31Pro()` can append OpenRouter through `mix`; `kimiK31ProHighspeed()` is Moonshot-only; `kimiK3()` also supports Fireworks, OpenRouter, and Together through `mix`.

### MiniMax
`minimaxM4()` `minimaxM3()` `minimaxM31Flash()` — `minimaxM4()` uses `MiniMax-M4` with `MINIMAX_API_KEY`; Fireworks and OpenRouter are available through `mix`. `minimaxM3()` can skip tool calls at effort `0`; keep effort above 0 when using tools. `minimaxM31Flash()` uses `MiniMax-M3.1-Flash-Preview`, which MiniMax currently serves only with a Token Plan subscription key (`sk-cp-…`) in `MINIMAX_API_KEY`; `mix: { minimax: false, openrouter: true }` uses `minimax/minimax-m3.1-flash` on OpenRouter instead.

### MiMo
`mimo26pro()` — uses OpenRouter (`xiaomi/mimo-v2.6-pro`) by default; the native API requires `MIMO_API_KEY` and `mix: { mimo: true }`.
`mimo26flash()` — OpenRouter only (`xiaomi/mimo-v2.6-flash`).

### DeepSeek
`deepseekV41Flash({ mix: { deepseek: true, openrouter: false } })` uses the native API at `https://api.deepseek.com/chat/completions` with model `deepseek-flash` (currently V4.1 Flash 1214). Requires `DEEPSEEK_API_KEY`; `MixDeepSeek` supports explicit `.attach()` calls. Unified effort and native cache usage are supported, and assistant reasoning is preserved for tool continuations. Cost estimates use peak rates per 1M tokens: $0.30 input, $0.006 cached input, $1.20 output; off-peak charges are half. Optional routes: `mix: { fireworks: true }` selects `accounts/fireworks/models/deepseek-v4p1-flash-1214` with `FIREWORKS_API_KEY`, and `mix: { openrouter: true }` selects `deepseek/deepseek-v4.1-flash-1214` (text and image input) with `OPENROUTER_API_KEY`; enabling all three routes orders them DeepSeek → Fireworks → OpenRouter.

### Fireworks
`qwen36plus()` (private/on-demand only) `qwen38max()` `qwen4max()` `deepseekV41Flash()` `kimiK3()` `minimaxM4()` `minimaxM3()`

### OpenRouter
`deepseekPro()` uses `deepseek/deepseek-v4-pro-0813` through OpenRouter. Requires `OPENROUTER_API_KEY`; supports the DeepSeek effort mapping and `chain('deepseekPro@100')`. Base cost estimates per 1M tokens: $0.5808 input, $0.05808 cached input, $1.7424 output. Actual rates may change, including provider and time-based pricing.

`ergo10()` `museGlimmer30b()` `museEmber11()` `museEmber10()` `museWonder10()` `museSpark12()` `museSpark13()` `qwen35397b()` `qwen36plus()` `qwen37plus()` `qwen3827b()` `qwen38flash()` `qwen38max()` `qwen4max()` `qwen435b()` `deepseekV4Flash()` `deepseekV4Pro()` `kimiK3()` `kimiK31Pro()` `minimaxM4()` `minimaxM3()` `minimaxM31Flash()` `mimo26flash()` `GLM52()` `GLM53()` `GLM53Flash()` `GLM54()`

### Local
`lmstudio()` — for LM Studio local models

Each method accepts optional `{ options, config }` to override per-model settings.

## Common Tasks

### Get a text response

```javascript
const answer = await ModelMix.new()
    .gpt6luna()
    .addText("What is the capital of France?")
    .message();
```

### Get structured JSON

```javascript
const result = await ModelMix.new()
    .gpt6luna()
    .addText("Name and capital of 3 South American countries.")
    .json(
        { countries: [{ name: "", capital: "" }] },
        { countries: [{ name: "country name", capital: "in uppercase" }] },
        { addNote: true }
    );
```

`json()` signature: `json(schemaExample, schemaDescription?, { type, addSchema, addExample, addNote, repair }?)`. `repair` (default `true`) parses the first complete JSON value when the model adds text or a second object after it; pass `false` to reject those responses.

#### Enforced schema (OpenAI)

Pass `{ type: 'json_schema' }` to make the OpenAI Responses and Chat Completions APIs enforce the schema. The default, `'json_object'`, only guarantees valid JSON. With enforcement:

- Example types are hard limits: `price: 10` only allows integers, so use `10.5` for decimals.
- `required: false` fields are always present, with `null` when there is no value.
- Empty arrays, empty objects, and `null` examples throw a `TypeError`; use a typed example with `nullable: true`.
- Other providers, OpenRouter included, keep their usual JSON behavior in a fallback chain. Realtime models only receive the schema in the prompt.

#### Enhanced descriptors

Descriptions can be strings or descriptor objects with metadata:

```javascript
const result = await model.json(
    { name: 'martin', age: 22, sex: 'Male' },
    {
        name: { description: 'Name of the actor', required: false },
        age: 'Age of the actor',
        sex: { description: 'Gender', enum: ['Male', 'Female', null] }
    }
);
```

Descriptor properties:

| Property | Type | Notes |
| --- | --- | --- |
| `description` | string | Field description for the model |
| `required` | boolean (default `true`) | `false` → removes from `required[]` **and** makes type nullable |
| `enum` | array | Restricts allowed values. Including `null` auto-makes the type nullable |
| `default` | any | Default value hint |
| `nullable` | boolean (default `false`) | `true` → makes type nullable but keeps field in `required[]` |

#### Nested object descriptions

Pass a plain object as the description value to annotate fields inside a nested object:

```javascript
model.json(
    { user: { name: 'Alice', age: 30 } },
    { user: { name: 'Full name', age: 'Age in years' } }
);
```

To mark the object itself as optional, use a descriptor (only `description`/`required`/`nullable` keys) — it applies to the parent, not the children:

```javascript
model.json(
    { user: { name: 'Alice', age: 30 } },
    { user: { description: 'User details', required: false } }
);
```

#### Array item descriptions

Wrap descriptions in an array to annotate items of an array field:

```javascript
model.json(
    { countries: [{ name: 'France', capital: 'Paris' }] },
    { countries: [{ name: 'Country name', capital: 'Capital in uppercase' }] }
);
```

#### Automatic type and format detection

Schema types are inferred from example values: `integer` (whole numbers), `number` (floats), `boolean`, `null`, `string`, and special formats:
- `'user@example.com'` → `{ type: 'string', format: 'email' }`
- `'1990-01-01'` → `{ type: 'string', format: 'date' }`
- `'14:30'` / `'09:15:45'` → `{ type: 'string', format: 'time' }`

#### Array auto-wrap

Top-level arrays are auto-wrapped as `{ out: [...] }` for better LLM compatibility, and unwrapped on return:

```javascript
const result = await model.json([{ name: 'martin' }]);
// result is an array: [{ name: "Martin" }, { name: "Carlos" }, ...]
```

### Stream a response

```javascript
await ModelMix.new()
    .gpt6luna()
    .addText("Tell me a story.")
    .stream(({ delta, message }) => {
        process.stdout.write(delta);
    });
```

### Extract a code block

```javascript
const code = await ModelMix.new()
    .gpt6luna()
    .addText("Write a hello world function in JavaScript.")
    .block();
// Returns only the content inside the first code block
```

`block()` accepts `{ addSystemExtra }` (default true) — adds system instructions that tell the model to wrap output in a code block.

### Get raw response

```javascript
const raw = await ModelMix.new()
    .effort(100)
    .sonnet55()
    .addText("Solve this step by step: 2+2*3")
    .raw();
// raw.message, raw.think, raw.tokens, raw.toolCalls, raw.response
```

### Cancel one execution

Pass an `AbortSignal` directly to the terminal method:

```javascript
const controller = new AbortController();
const pending = model.message(controller.signal);
controller.abort(new Error('Request cancelled'));
await pending;
```

The other forms are `raw(signal)`, `stream(callback, signal)`,
`block(options, signal)`, and `json(example, description, jsonOptions, signal)`.
For `execute()`, use the top-level `{ signal }` field. Never place `signal` in
`config` or `options`; ModelMix rejects those reusable/payload-bearing locations.
Plugins read `context.signal`, child invocations inherit it, and local tool
callbacks receive it as their second argument.

### Access full response with lastRaw

After calling `message()`, `json()`, `block()`, or `stream()`, use `lastRaw` to access the complete response:

```javascript
const model = ModelMix.new().gpt6luna().addText("Hello!");
const text = await model.message();
console.log(model.lastRaw.tokens);
// {
//   input: 1200, output: 50, thinking: 0, total: 1250,
//   cached: 1024, cacheWrite: 0, uncachedInput: 176,
//   cacheWrite5m: 0, cacheWrite1h: 0,
//   cacheHitRate: 0.8533, cacheSavings: 0.00018432,
//   cacheWritePremium: 0, breakEvenHits: 0,
//   cost: 0.00011568,
//   costBreakdown: {
//     uncachedInput: 0.0000352, cachedInput: 0.00002048,
//     cacheWrite: 0, cacheWrite5m: 0, cacheWrite1h: 0,
//     output: 0.00006, total: 0.00011568
//   },
//   speed: 38
// }
console.log(model.lastRaw.think);    // reasoning content (if available)
console.log(model.lastRaw.response); // raw API response
```

### GPT-5.6 and GPT-6 explicit prompt caching

```javascript
const model = ModelMix.new()
  .gpt6luna({
    options: {
      prompt_cache_key: 'stable-prefix-v1',
      prompt_cache_options: { mode: 'explicit', ttl: '30m' }
    }
  })
  .sonnet55({
    options: {
      cache_control: { type: 'ephemeral', ttl: '1h' }
    }
  })
  .addText(longStableInstructions, {
    cache: { breakpoint: true }
  })
  .addText('Handle this variable request.');

const result = await model.raw();
```

`cache: { breakpoint: true }` is provider-neutral: GPT-5.6 and GPT-6 receive `prompt_cache_breakpoint`, Anthropic receives `cache_control`, and unsupported providers omit it. Keep native request policies inside each model shorthand so they do not leak across fallbacks. Anthropic usage separates `cacheWrite5m` and `cacheWrite1h`; `cacheWrite` stays as their compatible aggregate.

GPT-5.6 and GPT-6 replace `prompt_cache_retention` with `prompt_cache_options.ttl`. Explicit breakpoints also work on image methods and Responses-native `input_text`, `input_image`, and `input_file` blocks. Prompts need at least 1,024 tokens to be cached. Requests over 272K input tokens use 2× input and 1.5× output prices for the complete request; ModelMix applies these multipliers to `cost`, `costBreakdown`, and cache economics.

### Add images

```javascript
const model = ModelMix.new().sonnet55();
model.addImage('./photo.jpg');                          // from file
model.addImageFromUrl('https://example.com/img.png');   // from URL
model.addImageFromBuffer(imageBuffer);                  // from Buffer
model.addText('Describe this image.');
const description = await model.message();
```

All image methods accept an optional second argument `{ role }` (default `"user"`).

### Add audio

```javascript
const model = ModelMix.new().gemini38flash();
model.addAudio('./clip.wav');            // from file
model.addAudioFromBuffer(audioBuffer);   // from Buffer
model.addText('Is this track in a major or a minor key?');
const answer = await model.message();
```

Google models receive the clip as inline data. OpenAI-compatible chat completions receive `input_audio` and accept WAV or MP3 only, so attach audio models explicitly: `.attach('gpt-audio-1.5', new MixOpenAI())` or `.attach('qwen/qwen3.8-omni-flash', new MixOpenRouter())`. The OpenAI Responses API (the `gpt5x`/`gpt6x` shortcuts) rejects audio input.

### EJS templates

```javascript
const model = ModelMix.new().gpt6luna();
model.setSystemFromFile('./prompts/system.md');
model.addTextFromFile('./prompts/task.md');
model.assign({
    role: 'data analyst',
    language: 'Spanish'
});
console.log(await model.message());
```

Templates use standard EJS syntax. Use `<%- value %>` for raw prompt content and `<%= value %>` only when XML escaping is intentional. Missing variables and files throw. Templates may contain JavaScript, so the template source must be developer-controlled; untrusted content belongs only in `assign()` data.

Use `assignKey(key, value)` for one value and `assign({ ... })` for several values.

Start with a static include. Paths are resolved relative to the containing template:

```ejs
<%- include('shared/rules.md') %>
```

Use a variable when the included file must be selected dynamically:

```ejs
Analyze the following source:

<%- include(sourceFile) %>
```

```javascript
model.assign({ sourceFile: '../src/utils.js' });
```

Included files are EJS source, so the path and file must be developer-controlled. Untrusted runtime content belongs in ordinary `assign()` values, not include paths. To expose a rendered file as a data key, call `assignKeyFromFile(key, filePath)`; it uses EJS `include`, supports includes relative to that file, and renders once per request. For recursive data, a template may include itself with an explicit stopping condition:

```ejs
<%- node.text %>
<% if (node.children?.length && depth < maxDepth) { %>
<% for (const child of node.children) { %>
<%- include('tree.ejs', { node: child, depth: depth + 1, maxDepth }) %>
<% } %>
<% } %>
```

Initialize it with `assign({ node, depth: 0, maxDepth: 10 })`. Values supplied through `assign()` remain data and are never interpreted recursively as EJS.

Use ModelMix choice directives for random prompt variants:

```ejs
<% choice %>
<% option 20 %>
Use emojis.
<% option 40 %>
Use few emojis.
<% option 40 %>
Do not use emojis.
<% /choice %>
```

Omit all weights for equal probabilities. Otherwise every option needs a positive relative weight; weights do not need to total 100. Keep directives on their own lines. Nested choices and choices inside includes are supported. A request keeps its selections through retries, provider fallbacks, and tool continuations.

### Round-robin load balancing

```javascript
const pool = ModelMix.new({ config: { roundRobin: true } })
    .gpt6luna()
    .sonnet55()
    .gemini38flash();

const r1 = await pool.new().addText("Request 1").message();
const r2 = await pool.new().addText("Request 2").message();
```

### MCP integration

```javascript
const model = ModelMix.new({ config: { max_history: 10 } }).gpt6luna();
model.setSystem('You are an assistant. Today is ' + new Date().toISOString());
await model.addMCP('@modelcontextprotocol/server-brave-search');
model.addText('Use Internet: What is the latest news about AI?');
console.log(await model.message());
```

Requires `BRAVE_API_KEY` in `.env` for Brave Search MCP.

### Custom local tools

```javascript
const model = ModelMix.new({ config: { max_history: 10 } }).gpt6luna();

model.addTool({
    name: "get_weather",
    description: "Get weather for a city",
    inputSchema: {
        type: "object",
        properties: { city: { type: "string" } },
        required: ["city"]
    }
}, async ({ city }) => {
    return `The weather in ${city} is sunny, 25C`;
});

model.addText("What's the weather in Tokyo?");
console.log(await model.message());
```

Register multiple tools at once:

```javascript
model.addTools([
    { tool: { name: "tool_a", description: "...", inputSchema: {...} }, callback: async (args) => {...} },
    { tool: { name: "tool_b", description: "...", inputSchema: {...} }, callback: async (args) => {...} }
]);
```

Manage tools: `model.removeTool("tool_a")` and `model.listTools()` → `{ local, mcp }`.

A request runs at most `config.max_tool_rounds` tool call rounds (default 25, `-1` = unlimited); past that it rejects with `error.code === 'MAX_TOOL_ROUNDS'`. Tool callbacks run outside the rate limiter slot, so a callback may call another ModelMix instance.

### Rate limiting

```javascript
const model = ModelMix.new({
    config: {
        bottleneck: {
            maxConcurrent: 4,
            minTime: 1000
        }
    }
}).gpt6luna();
```

Each provider request round (fallbacks and retries included) takes one limiter slot. Instances created with `.new()` and plugin child invocations share the parent's limiter unless they pass their own `config.bottleneck`.

### Conversation history

```javascript
const chat = ModelMix.new({ config: { max_history: 10 } }).gpt6luna();
chat.addText("My name is Martin.");
await chat.message();
chat.addText("What's my name?");
const reply = await chat.message();  // "Martin"
```

`max_history`: 0 = no history (default), N = keep last N exchanges, -1 = unlimited. On Claude 5.1 and later, trimming also drops thinking from the kept turns and waits for an open tool loop to finish; use `-1` to keep it. Changing the system prompt or tools mid-conversation, including by mixing `message()` and `json()`, drops earlier thinking too.

### Debug mode

```javascript
const model = ModelMix.new({
    config: { debug: 2 }  // 0=silent, 1=minimal, 2=summary, 3=full, 4=verbose
}).gpt6luna();
```

For full debug output, also set: `DEBUG=ModelMix* node script.js`

### Chain multi-provider models

```javascript
const model = ModelMix.new()
    .kimiK3()
    .GLM52()
    .addText("What is the capital of France?");
console.log(await model.message());
```

Each shortcut registers its default provider and accepts additional providers through `mix`. If one model fails, ModelMix falls back to the next.

### Multi-provider routing

Some model shorthands register the same model across multiple providers for maximum resilience. Control which providers are enabled via the `mix` parameter:

```javascript
const model = ModelMix.new({
    mix: {
        moonshot: true,      // kimiK3() default: true
        fireworks: false,    // default: false
        openrouter: false    // default: false
    }
}).kimiK3();
```

Flags set on `ModelMix.new({ mix })` override a shortcut's defaults. A `mix` passed to the shortcut itself replaces those defaults and selects only the routes it enables, e.g. `kimiK3({ mix: { openrouter: true } })` uses only OpenRouter.

## Agent Usage Rules

- Check `package.json` for `modelmix` before running `npm install`.
- Use `ModelMix.new()` static factory (not `new ModelMix()`).
- Store API keys in `.env` and load with `dotenv/config` or `process.loadEnvFile()`. Never hardcode keys.
- Chain models for resilience: primary model first, fallbacks after.
- When using MCP tools or `addTool()`, set `max_history` to at least 3 — tool call/response pairs consume history slots.
- Use `.json()` for structured output instead of parsing text manually. Use descriptor objects `{ description, required, enum, default, nullable }` for richer schema control.
- Use `.message()` for simple text, `.raw()` when you need tokens/thinking/toolCalls.
- For Anthropic thinking, use unified `effort` (`-1` or `0`–`100`) via `config.effort` or `.effort(n)` — e.g. `.effort(100).opus55()`. Never put `effort` in `options`. Native fields win if already set.
- Templates use EJS syntax in both system prompts and user messages; prefer `<%- key %>` for raw prompt data.
- The library uses CommonJS internally but supports ESM import via `{ ModelMix }`.
- GPT-5+ models automatically use `max_completion_tokens` instead of `max_tokens`.
- o-series models (o3, o4mini) automatically strip `max_tokens` and `temperature` since those APIs don't support them.
- Anthropic Opus 4.7+ / Claude 5 family automatically strip `temperature`, `top_p`, and `top_k` (API rejects them).
- `addText()`, `addImage()`, `addImageFromUrl()`, and `addImageFromBuffer()` accept `{ role, cache?: { breakpoint: true } }` as the second argument (default role: `"user"`). Adapters translate or omit the neutral marker by provider.

## API Quick Reference

| Method | Returns | Description |
| --- | --- | --- |
| `.addText(text, {role?, cache?})` | `this` | Add user message |
| `.addTextFromFile(path, {role?, cache?})` | `this` | Add user message from file |
| `.setSystem(text)` | `this` | Set system prompt |
| `.setSystemFromFile(path)` | `this` | Set system prompt from file |
| `.addImage(path, {role?, cache?})` | `this` | Add image from file |
| `.addImageFromUrl(url, {role?, cache?})` | `this` | Add image from URL or data URI |
| `.addImageFromBuffer(buffer, {role?, cache?})` | `this` | Add image from Buffer |
| `.addAudio(path, {role?})` | `this` | Add audio from file |
| `.addAudioFromBuffer(buffer, {role?})` | `this` | Add audio from Buffer |
| `.assign({})` | `this` | Assign EJS template data |
| `.assignKey(key, value)` | `this` | Assign one EJS template-data value |
| `.assignKeyFromFile(key, path)` | `this` | Assign the rendered output of an EJS file to one key |
| `.message(signal?)` | `Promise<string>` | Get text response |
| `.json(example, desc?, opts?, signal?)` | `Promise<object\|array>` | Get structured JSON |
| `.raw(signal?)` | `Promise<{message, think, toolCalls, tokens, response}>` | Full response |
| `.lastRaw` | `object \| null` | Full response from last call |
| `.stream(callback, signal?)` | `Promise` | Stream response |
| `.block({addSystemExtra?}, signal?)` | `Promise<string>` | Extract code block from response |
| `.addMCP(package)` | `Promise` | Add MCP server tools |
| `.addTool(def, callback)` | `this` | Register custom local tool |
| `.addTools([{tool, callback}])` | `this` | Register multiple tools |
| `.removeTool(name)` | `this` | Remove a tool |
| `.listTools()` | `{local, mcp}` | List registered tools |
| `.use(plugin)` | `this` | Register instance-scoped execution middleware |
| `.new()` | `ModelMix` | Clone instance sharing models |
| `.attach(key, provider)` | `this` | Attach custom provider |

## Available Provider Classes

`ModerationMix` `MixModeration` `MixOpenAI` `MixOpenAIResponses` `MixOpenAIModeration` `MixAnthropic` `MixGoogle` `MixPerplexity` `MixGroq` `MixTogether` `MixGrok` `MixOpenRouter` `MixOllama` `MixLMStudio` `MixCustom` `MixCerebras` `MixFireworks` `MixKimi` `MixMiniMax` `MixDeepSeek` `MixLambda`

## Troubleshooting

**Model fails with "API key not found"**
The provider's API key env var is not set. Add it to `.env` and ensure it loads before ModelMix runs. Each provider looks for its standard env var (e.g. `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`). Attaching a model checks its keys up front: `.chain()` and multi-provider shortcuts throw one error with `code: 'MISSING_API_KEY'` and `missingKeys: [{ provider, env, model }]` listing every missing key, and attach nothing.

**Tool loop fails with `MAX_TOOL_ROUNDS`**
The model kept requesting tools. Raise `config.max_tool_rounds` or set it to `-1` for no limit.

**Tool calls not working**
Set `max_history` to at least 3. Tool call/response pairs are stored in history and the model needs to see them to complete the conversation loop.

**JSON response parsing fails**
Add `{ addNote: true }` to the `json()` options — this injects instructions about JSON escaping that prevent common parsing errors. For complex schemas, also try `{ addExample: true }`.

**Model returns empty or truncated response**
Increase `max_tokens` in options. Default is 8192 but some tasks need more. For GPT-5+ models, `max_completion_tokens` is used automatically.

**Rate limit errors**
Configure Bottleneck: `config: { bottleneck: { maxConcurrent: 2, minTime: 2000 } }`. This throttles requests to stay within provider limits.

**MCP server fails to connect**
Ensure the MCP package is installed (`npm install @modelcontextprotocol/server-brave-search`) and required env vars are set. Call `addMCP()` with `await` — it's async.

## References

- [GitHub Repository](https://github.com/clasen/ModelMix)
