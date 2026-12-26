# 🧬 ModelMix: Reliable interface with automatic fallback for AI LLMs

**ModelMix** is a versatile module that enables seamless integration of various language models from different providers through a unified interface. With ModelMix, you can effortlessly manage and utilize multiple AI models while controlling request rates to avoid provider restrictions. The module also supports the Model Context Protocol (MCP), allowing you to enhance your models with powerful capabilities like web search, code execution, and custom functions.

Ever found yourself wanting to integrate AI models into your projects but worried about reliability? ModelMix helps you build resilient AI applications by chaining multiple models together. If one model fails, it automatically switches to the next one, ensuring your application keeps running smoothly.

## 📑 Table of Contents

- [Features](#-features)
- [Usage](#-usage)
- [Shorthand Methods](#-shorthand-methods)
- [Unified Effort Scale](#-unified-effort-scale)
- [Templates](#-templates)
- [JSON Structured Output](#-json-structured-output)
- [Token Usage Tracking](#-token-usage-tracking)
- [Prompt Caching](#-prompt-caching)
- [Model Context Protocol (MCP) Integration](#-model-context-protocol-mcp-integration)
- [Retry (Opt-In)](#-retry-optin)
- [Bottleneck Integration](#-bottleneck-integration)
- [Enabling Debug Mode](#-enabling-debug-mode)
- [Instance Plugins](#-instance-plugins)
- [ModelMix Class Overview](#-modelmix-class-overview)
- [Contributing](#-contributing)
- [License](#-license)

## ✨ Features

- **Unified Interface**: Interact with multiple AI models through a single, coherent API.
- **Request Rate Control**: Manage the rate of requests to adhere to provider limitations using Bottleneck.
- **Flexible Integration**: Easily integrate popular models like OpenAI, Anthropic, Gemini, Perplexity, Groq, Together AI, Lambda, OpenRouter, Ollama, LM Studio or custom models.
- **History Tracking**: Automatically logs the conversation history with model responses, allowing you to limit the number of historical messages with `max_history`.
- **Model Fallbacks**: Automatically try different models if one fails or is unavailable.
- **Round Robin Load Balancing**: Rotate through multiple models on each request to distribute load and maximize free tier quotas.
- **Chain Multiple Models**: Create powerful chains of models that work together, with automatic fallback if one fails.
- **Model Context Protocol (MCP) Support**: Seamlessly integrate external tools and capabilities like web search, code execution, or custom functions through the Model Context Protocol standard.

## 🛠️ Usage

1. **Install the ModelMix package:**
```bash
npm install modelmix
```
> **AI Skill**: You can also add ModelMix as a skill for AI agentic development:
> ```bash
> npx skills add https://github.com/clasen/ModelMix --skill modelmix
> ```

2. **Setup your environment variables (.env file)**:
Only the API keys you plan to use are required.
```plaintext
ANTHROPIC_API_KEY="sk-ant-..."
OPENAI_API_KEY="sk-proj-..."
OPENROUTER_API_KEY="sk-or-..."
MOONSHOT_API_KEY="your-moonshot-key..."
MINIMAX_API_KEY="your-minimax-key..."
DEEPSEEK_API_KEY="your-deepseek-key..."
NVIDIA_API_KEY="nvapi-..."
...
GEMINI_API_KEY="AIza..."
```

For environment variables, use `dotenv` or Node's built-in `process.loadEnvFile()`.

3. **Create and configure your models**:

```javascript
import { ModelMix } from 'modelmix';
try { process.loadEnvFile(); } catch {}

// Get structured JSON responses
const model = ModelMix.new()
    .opus55() // Anthropic claude-opus-5-5
    .addText("Name and capital of 3 South American countries.");

const outputExample = { countries: [{ name: "", capital: "" }] };
console.log(await model.json(outputExample));
```

**Chain multiple models with automatic fallback**

```javascript
const setup = {
    config: {
        system: "You are ALF, if they ask your name, respond with 'ALF'.",
        debug: 2
    }
};

const model = await ModelMix.new(setup)
    .opus55() // (main model) Anthropic claude-opus-5-5
    .gpt6astra() // (fallback 2) OpenAI gpt-6-astra
    .gemini38flash() // (fallback 3) Google gemini-3.8-flash
    .grok47() // (fallback 4) Grok grok-4.7
    .addText("What's your name?");

console.log(await model.message());
```

**Cancel one execution with AbortSignal**

Pass the signal directly to the terminal method. ModelMix propagates it through
queued work, retries, fallbacks, provider transports, plugins, child executions,
and tool calls:

```javascript
const controller = new AbortController();
const response = model.message(controller.signal);

controller.abort(new Error('Request cancelled'));
await response;
```

Use `raw(signal)`, `stream(callback, signal)`, `block(options, signal)`, or
`json(example, description, jsonOptions, signal)` for the other output modes.
`execute()` accepts it as the top-level `signal` field. Never put a signal in
ModelMix or provider `config`/`options`; those locations are rejected because
they are reusable and may become provider payload fields.

The same ordered chain can be attached by passing model shortcuts directly to
`chain()`. Add `@effort` to override unified effort for one model; entries
without it inherit the chain effort, or use the provider default when the chain
has no configured effort:

```javascript
const model = ModelMix.new(setup)
    .chain('opus55@high', 'gpt6astra@high', 'gemini38flash@-1')
    .addText("What's your name?");

console.log(await model.message());
```

The suffix accepts an integer (`-1` or `0`–`100`) or an exact named level supported
by the model's effort mapping, such as `none`, `minimal`, `low`, `medium`, `high`,
`xhigh`, or `max`. For example, `gpt6astra@max` selects GPT-6 Astra's `max` level;
`gpt6astra@50` still uses the numeric scale. `adaptive` and `disabled` are accepted
where the mapping exposes those thinking modes. Unsupported names throw an error;
models using only numeric thinking budgets require a numeric suffix. Names resolve
separately for each enabled provider, and explicit native options still take precedence.

**Use Perplexity to get the price of ETH**
```javascript
const ETH = ModelMix.new()
  .sonar() // Perplexity sonar
  .addText('How much is ETH trading in USD?')
  .json({ price: 1000.1 });
console.log(ETH.price);
```

**This example chains two multi-provider shortcuts. Each one registers its default provider and accepts additional providers through `mix`; if one model fails, ModelMix automatically falls back to the next model in the chain.**
```javascript
ModelMix.new()
  .kimiK3()
  .GLM52()
  .addText('What is the capital of France?');
```

This pattern allows you to:
- Chain multiple models together
- Automatically fall back to the next model if one fails
- Get structured JSON responses when needed
- Track token usage across all providers
- Keep your code clean and maintainable

## ⚡️ Shorthand Methods

ModelMix provides convenient shorthand methods for quickly accessing different AI models.

| Method | Provider | Model | Input / 1M | Output / 1M |
| --- | --- | --- | ---: | ---: |
| `gpt63astra()` | OpenAI | gpt-6.3-astra | [\$8.00][1] | [\$40.00][1] |
| `gpt62astra()` | OpenAI | gpt-6.2-astra | [\$8.00][1] | [\$40.00][1] |
| `gpt62sol()` | OpenAI | gpt-6.2-sol | [\$2.00][1] | [\$10.00][1] |
| `gpt6astra()` | OpenAI | gpt-6-astra | [\$10.00][1] | [\$50.00][1] |
| `gpt61sol()` | OpenAI | gpt-6.1-sol | [\$2.00][1] | [\$10.00][1] |
| `gpt61terra()` | OpenAI | gpt-6.1-terra | [\$1.00][1] | [\$5.00][1] |
| `gpt6sol()` | OpenAI | gpt-6-sol | [\$2.00][1] | [\$10.00][1] |
| `gpt6luna()` | OpenAI | gpt-6-luna | [\$0.10][1] | [\$0.50][1] |
| `gpt56sol()` | OpenAI | gpt-5.6-sol | [\$4.00][1] | [\$20.00][1] |
| `gpt56terra()` | OpenAI | gpt-5.6-terra | [\$2.00][1] | [\$12.00][1] |
| `gpt56luna()` | OpenAI | gpt-5.6-luna | [\$0.20][1] | [\$1.20][1] |
| `gpt55()` | OpenAI | gpt-5.5 | [\$5.00][1] | [\$30.00][1] |
| `gpt55pro()` | OpenAI | gpt-5.5-pro | [\$30.00][1] | [\$180.00][1] |
| `gpt54()` | OpenAI | gpt-5.4 | [\$2.50][1] | [\$15.00][1] |
| `gpt54mini()` | OpenAI | gpt-5.4-mini | [\$0.75][1] | [\$4.50][1] |
| `gpt54nano()` | OpenAI | gpt-5.4-nano | [\$0.20][1] | [\$1.25][1] |
| `gpt54pro()` | OpenAI | gpt-5.4-pro | [\$30.00][1] | [\$180.00][1] |
| `gpt52()` | OpenAI | gpt-5.2 | [\$1.75][1] | [\$14.00][1] |
| `gptRealtime21()` | OpenAI | gpt-realtime-2.1 | [\$4.00][1] | [\$24.00][1] |
| `gptRealtime21Mini()` | OpenAI | gpt-realtime-2.1-mini | [\$0.60][1] | [\$2.40][1] |
| `fable52()` | Anthropic | claude-fable-5-2 | [\$8.00][2] | [\$40.00][2] |
| `fable51()` | Anthropic | claude-fable-5-1 | [\$10.00][2] | [\$50.00][2] |
| `fable5()` | Anthropic | claude-fable-5 | [\$10.00][2] | [\$50.00][2] |
| `opus56()` | Anthropic | claude-opus-5-6 | [\$4.00][2] | [\$20.00][2] |
| `opus55()` | Anthropic | claude-opus-5-5 | [\$4.00][2] | [\$20.00][2] |
| `opus5()` | Anthropic | claude-opus-5 | [\$5.00][2] | [\$25.00][2] |
| `opus48()` | Anthropic | claude-opus-4-8 | [\$5.00][2] | [\$25.00][2] |
| `opus47()` | Anthropic | claude-opus-4-7 | [\$5.00][2] | [\$25.00][2] |
| `opus46()` | Anthropic | claude-opus-4-6 | [\$5.00][2] | [\$25.00][2] |
| `sonnet56()` | Anthropic | claude-sonnet-5-6 | [\$2.00][2] | [\$10.00][2] |
| `sonnet55()` | Anthropic | claude-sonnet-5-5 | [\$2.00][2] | [\$10.00][2] |
| `sonnet5()` | Anthropic | claude-sonnet-5 | [\$3.00][2] | [\$15.00][2] |
| `haiku55()` | Anthropic | claude-haiku-5-5 | [\$0.10][2] | [\$0.50][2] |
| `haiku45()` | Anthropic | claude-haiku-4-5-20251001 | [\$1.00][2] | [\$5.00][2] |
| `geminiHelium()` | Google | gemini-helium | [\$1.50][3] | [\$7.50][3] |
| `gemini4neon()` | Google | gemini-4-neon | [\$3.00][3] | [\$15.00][3] |
| `gemini4carbon()` | Google | gemini-4-carbon | [\$4.00][3] | [\$20.00][3] |
| `gemini4argon()` | Google | gemini-4-argon | [\$4.00][3] | [\$20.00][3] |
| `gemini38flash()` | Google | gemini-3.8-flash | [\$0.75][3] | [\$3.75][3] |
| `gemini37flash()` | Google | gemini-3.7-flash | [\$0.75][3] | [\$3.75][3] |
| `gemini36flash()` | Google | gemini-3.6-flash | [\$0.75][3] | [\$3.75][3] |
| `gemini35flash()` | Google | gemini-3.5-flash | [\$0.75][3] | [\$4.50][3] |
| `gemini35flashLite()` | Google | gemini-3.5-flash-lite | [\$0.30][3] | [\$2.50][3] |
| `gemini31flashLite()` | Google | gemini-3.1-flash-lite-preview | [\$0.25][3] | [\$1.50][3] |
| `grok47()` | Grok | grok-4.7 | — | — |
| `grok46()` | Grok | grok-4.6 | [\$2.00][6] | [\$6.00][6] |
| `grok43()` | Grok | grok-4.3 | [\$1.25][6] | [\$2.50][6] |
| `ergo10()` | OpenRouter | amazon/ergo-1.0 | [\$1.00][35] | [\$3.00][35] |
| `museGlimmer30b()` | OpenRouter | meta/muse-glimmer-30b | [\$0.30][17] | [\$1.20][17] |
| `museEmber11()` | OpenRouter | meta/muse-ember-1.1 | [\$0.07][37] | [\$0.35][37] |
| `museEmber10()` | OpenRouter | meta/muse-ember | [\$0.10][32] | [\$0.50][32] |
| `museWonder10()` | OpenRouter | meta/muse-wonder | [\$4.00][31] | [\$20.00][31] |
| `museSpark12()` | OpenRouter | meta/muse-spark-1.2 | [\$1.25][25] | [\$4.25][25] |
| `museSpark13()` | OpenRouter | meta/muse-spark-1.3 | [\$1.25][24] | [\$4.25][24] |
| `qwen4max()` | Fireworks | models/qwen4-max | [\$1.50][22] | [\$4.50][22] |
| `qwen435b()` | OpenRouter | qwen/qwen4-35b-a3b | [\$0.02][26] | [\$0.15][26] |
| `qwen35397b()` | OpenRouter | qwen/qwen3.5-397b-a17b | [\$0.385][14] | [\$2.45][14] |
| `qwen36plus()` | OpenRouter | qwen/qwen3.6-plus | [\$0.325][18] | [\$1.95][18] |
| `qwen37plus()` | OpenRouter | qwen/qwen3.7-plus | [\$0.32][13] | [\$1.28][13] |
| `qwen38max()` | Fireworks | qwen3p8-2p4t-a95b | [\$2.00][10] | [\$6.00][10] |
| `qwen3827b()` | OpenRouter | qwen/qwen3.8-27b | [\$0.45][15] | [\$3.20][15] |
| `qwen38flash()` | OpenRouter | qwen/qwen3.8-flash | [\$0.16][19] | [\$0.47][19] |
| `deepseekV4Flash()` | OpenRouter | deepseek/deepseek-v4-flash | [\$0.09][8] | [\$0.18][8] |
| `deepseekV41Flash()` | DeepSeek | deepseek-flash | [\$0.30][29] | [\$1.20][29] |
| `deepseekV4Pro()` | OpenRouter | deepseek/deepseek-v4-pro | [\$0.83669][12] | [\$1.544][12] |
| `deepseekPro()` | OpenRouter | deepseek/deepseek-v4-pro-0813 | [\$0.5808][28] | [\$1.7424][28] |
| `GLM54()` | OpenRouter | z-ai/glm-5.4 | [\$1.40][36] | [\$4.40][36] |
| `GLM53()` | OpenRouter | z-ai/glm-5.3 | [\$1.40][16] | [\$4.40][16] |
| `GLM53Flash()` | OpenRouter | z-ai/glm-5.3-flash | [\$0.075][20] | [\$0.25][20] |
| `GLM52()` | Together | zai-org/GLM-5.2 | [\$1.40][7] | [\$4.40][7] |
| `minimaxM4()` | MiniMax | MiniMax-M4 | [\$0.80][38] | [\$3.10][38] |
| `minimaxM31Flash()` | MiniMax | MiniMax-M3.1-Flash-Preview | — | — |
| `minimaxM3()` | MiniMax | MiniMax-M3 | [\$0.30][9] | [\$1.20][9] |
| `mimo26pro()` | MiMo | mimo-v2.6-pro | — | — |
| `mimo26flash()` | OpenRouter | xiaomi/mimo-v2.6-flash | [\$0.14][34] | [\$0.28][34] |
| `sonar()` | Perplexity | sonar | [\$1.00][4] | [\$1.00][4] |
| `sonarPro()` | Perplexity | sonar-pro | [\$3.00][4] | [\$15.00][4] |
| `kimiK31Pro()` | Moonshot | kimi-k3.1-pro | [\$2.00][30] | [\$10.00][30] |
| `kimiK31ProHighspeed()` | Moonshot | kimi-k3.1-pro-highspeed | [\$4.00][30] | [\$20.00][30] |
| `kimiK3()` | Moonshot | kimi-k3 | [\$3.00][11] | [\$15.00][11] |

Gemini 3.8 Flash, 3.7 Flash, and 3.6 Flash use Google's introductory standard pricing through December 31, 2026; standard rates double on January 1, 2027.

`geminiHelium()` uses Google's [`gemini-helium`](https://aistudio.google.com/docs/models/gemini-helium) (1M context). It accepts `minimal`, `low`, `medium`, `high`, and `xhigh` thinking levels; `effort(-1)` keeps the native default. Cached input costs $0.075 per 1M tokens, and thinking tokens count as output.

`gemini4neon()` uses [Gemini 4 Neon](https://aistudio.google.com/docs/models/gemini-4-neon) on the paid Gemini API tier. It defaults to `high` and supports `low`, `medium`, `high`, and `xhigh`. Use `.chain('gemini4neon@xhigh')` for maximum reasoning. Cached input costs $0.15 per 1M tokens. Thinking tokens count as output.

`gemini4argon()` uses Google's `gemini-4-argon` (1M context). Google no longer offers it to new users, whose requests fail with a 404; use `gemini4carbon()` instead. Cached input costs $0.20 per 1M tokens. Gemini 4 Argon accepts only `low`, `medium` (native default), and `high` thinking levels and rejects `thinkingBudget`.

`gemini4carbon()` uses Google's `gemini-4-carbon` (1M context), Google's frontier Gemini 4 model for coding, agentic, and complex reasoning work. Cached input costs $0.20 per 1M tokens. Gemini 4 Carbon accepts `low`, `medium`, and `high` thinking levels; unlike Argon it accepts dynamic `thinkingBudget: -1`, which `effort(-1)` sends.

`kimiK31Pro()` uses Moonshot's native `kimi-k3.1-pro` (1M context) and requires `MOONSHOT_API_KEY`; pass `mix: { openrouter: true }` to append `moonshotai/kimi-k3.1-pro` as its fallback. `kimiK31ProHighspeed()` selects `kimi-k3.1-pro-highspeed`, which Moonshot serves only on its own API at roughly two to three times the speed. Both always reason, accept `reasoning_effort` `low` / `high` / `max` (native default `max`), and fix their sampling parameters, so ModelMix strips `temperature`, `top_p`, `n`, and the penalties on the Moonshot route. Cached input costs $0.20 per 1M tokens.

`museWonder10()` uses Meta's Muse Wonder 1.0 through OpenRouter (`meta/muse-wonder`) and requires `OPENROUTER_API_KEY`. It always reasons and accepts `minimal` through `max`; cached input costs $0.20 per 1M tokens. Muse Wonder Full is not available through the API.

`museEmber11()` uses Meta's Muse Ember 1.1 through OpenRouter (`meta/muse-ember-1.1`), the cheaper successor to Muse Ember 1.0, with the same context window and effort levels; cached input costs $0.002 per 1M tokens.

`museEmber10()` uses Meta's Muse Ember 1.0 through OpenRouter (`meta/muse-ember`) and requires `OPENROUTER_API_KEY`. It is Meta's smallest and most efficient Muse model (1M context), always reasons, and accepts `minimal` through `max`; cached input costs $0.004 per 1M tokens.

`ergo10()` uses Amazon's Ergo 1.0 through OpenRouter (`amazon/ergo-1.0`) and requires `OPENROUTER_API_KEY`. It is an open-weight Mixture-of-Experts reasoning model (1M context, 128K output, text only). Reasoning is always on and cannot be disabled; effort maps to `low`, `medium`, or `high`. Reasoning tokens share the output budget, so keep `max_tokens` at 2048 or more.

`GLM54()` uses Z.ai's GLM 5.4 through OpenRouter (`z-ai/glm-5.4`) and requires `OPENROUTER_API_KEY`. It is an open-weight reasoning model (1M context) and the first GLM flagship that accepts images. Cached input costs $0.26 per 1M tokens.

`museGlimmer30b()` uses OpenRouter by default. Together is available through `mix.together`.

`opus56()` and `sonnet56()` use Anthropic's `claude-opus-5-6` and `claude-sonnet-5-6` (1M context, 128K output) and support unified effort, including `.chain('opus56@high')`. Thinking is always on with a native `medium` effort; `thinking` types `disabled` and `between_tools`, forced tool choices (`any` / `tool`), and assistant prefill are rejected. Cached input costs $0.20 and $0.10 per 1M tokens. Opus 5.6 also requires [30-day data retention](https://platform.claude.com/docs/en/models/opus-5-6/overview) unless your organization is eligible for zero data retention.

`sonnet55()` uses Anthropic's `claude-sonnet-5-5` and supports unified effort, including `.chain('sonnet55@high')`. Existing `sonnet5()` / `sonnet50()` still select Sonnet 5. Sonnet 5.5 uses adaptive thinking by default; to disable up-front thinking, pass `options: { thinking: { type: 'between_tools' }, output_config: { effort: 'high' } }` (only `low`, `medium`, and `high` are supported in this mode). Forced tool choices (`any` / `tool`) are not supported. See the [Sonnet 5.5 documentation](https://platform.claude.com/docs/en/models/sonnet-5-5/overview).

`haiku55()` uses Anthropic's `claude-haiku-5-5` (1M context, 128K output) and supports unified effort, including `.chain('haiku55@high')`. `haiku45()` still selects Haiku 4.5. Haiku 5.5 uses adaptive thinking by default with a native `medium` effort, rejects `budget_tokens`, sampling parameters (`temperature` / `top_p` / `top_k` are stripped automatically), and assistant prefill, and has no server-side refusal fallback. The listed prices apply to prompts up to 100K tokens; longer prompts are billed at $0.50 / $2.50, and `calculateCostBreakdown()` applies that rate automatically.

`fable52()` uses the official Anthropic API by default (`claude-fable-5-2`, 1M context, 128K output). Pass `mix: { openrouter: true }` to append [`anthropic/claude-fable-5.2`][33] as its fallback. Thinking is always on; effort accepts `low` through `max`. Cached input costs $0.20 per 1M tokens, and cache writes cost $10.00 (5 minutes) or $16.00 (1 hour).

`fable51()` uses the official Anthropic API by default (`claude-fable-5-1`). Pass `mix: { openrouter: true }` to append [`anthropic/claude-fable-5.1`][21] as its fallback.

Every textual GPT-5 and GPT-6 shortcut in the table uses the official OpenAI API by default. Pass `mix: { openrouter: true }` to `ModelMix.new()` or to an individual shortcut to append the matching [`openai/*` OpenRouter route][23] as its fallback. Realtime shortcuts remain official-only because they use OpenAI's WebSocket transport.

`gptRealtime21()` and `gptRealtime21Mini()` reason and accept unified effort from `none` to `xhigh`; prices are for text tokens. OpenAI shuts down `gpt-realtime` and `gpt-realtime-mini`, used by `gptRealtime()` and `gptRealtimeMini()`, on January 20, 2027.

`qwen4max()` uses Fireworks by default; pass `mix: { openrouter: true }` for `qwen/qwen4-max`. `qwen435b()` is the open-weight Qwen4 35B A3B. Both accept text and image input, have a 1M context, and reason by default; effort `0` disables reasoning.

OpenRouter fallbacks are disabled globally by default and are appended only with `mix.openrouter: true`. Shortcuts whose primary provider is OpenRouter, such as `qwen36plus()`, are unaffected. The multi-provider shortcuts also expose the current catalog alternatives: `qwen37plus()` supports Together; `kimiK3()` supports Fireworks, OpenRouter, and Together; `GLM52()` supports OpenRouter; and `minimaxM3()` supports Fireworks and OpenRouter.

`minimaxM4()` uses MiniMax's native API (`MiniMax-M4`, 1M context, text and image input) and requires `MINIMAX_API_KEY`. It always reasons and accepts `reasoning_effort` from `low` to `max` (native default `max`). Cached input costs $0.05 per 1M tokens. Pass `mix: { fireworks: true, openrouter: true }` to use Fireworks and OpenRouter at the same price.

`minimaxM31Flash()` uses MiniMax's native API with `MiniMax-M3.1-Flash-Preview`, a preview coding model with a 1M-token context window. MiniMax currently serves it only through Token Plan subscriptions, so `MINIMAX_API_KEY` must hold a Token Plan subscription key (`sk-cp-…`); pay-as-you-go keys are rejected and no per-token price is published. Pass `mix: { minimax: false, openrouter: true }` to use [`minimax/minimax-m3.1-flash`](https://openrouter.ai/minimax/minimax-m3.1-flash) through OpenRouter instead, priced at $0.075 input / $0.0075 cached input / $0.30 output per 1M tokens.

[1]: https://platform.openai.com/docs/pricing "Pricing | OpenAI"
[2]: https://docs.anthropic.com/en/docs/about-claude/pricing "Pricing - Anthropic"
[3]: https://ai.google.dev/gemini-api/docs/pricing "Google AI for Developers"
[4]: https://docs.perplexity.ai/guides/pricing "Pricing - Perplexity"
[5]: https://groq.com/pricing/ "Groq Pricing"
[6]: https://docs.x.ai/docs/models "xAI"
[7]: https://www.together.ai/pricing "Together AI"
[8]: https://openrouter.ai/deepseek/deepseek-v4-flash "DeepSeek V4 Flash on OpenRouter"
[9]: https://platform.minimax.io/docs/api-reference/anthropic-api-compatible-cache#supported-models-and-pricing "MiniMax Pricing"
[10]: https://fireworks.ai/pricing#serverless-pricing "Fireworks Pricing"
[11]: https://platform.kimi.ai/docs/guide/kimi-k3-pricing "Kimi K3 Pricing"
[12]: https://openrouter.ai/deepseek/deepseek-v4-pro "DeepSeek V4 Pro on OpenRouter"
[13]: https://openrouter.ai/qwen/qwen3.7-plus "Qwen 3.7 Plus on OpenRouter"
[14]: https://openrouter.ai/qwen/qwen3.5-397b-a17b "Qwen3.5 397B A17B on OpenRouter"
[15]: https://openrouter.ai/qwen/qwen3.8-27b "Qwen3.8 27B on OpenRouter"
[16]: https://openrouter.ai/z-ai/glm-5.3 "GLM 5.3 on OpenRouter"
[17]: https://openrouter.ai/meta/muse-glimmer-30b "Muse Glimmer 30B on OpenRouter"
[18]: https://openrouter.ai/qwen/qwen3.6-plus "Qwen 3.6 Plus on OpenRouter"
[19]: https://openrouter.ai/qwen/qwen3.8-flash "Qwen3.8 Flash on OpenRouter"
[20]: https://openrouter.ai/z-ai/glm-5.3-flash "GLM 5.3 Flash on OpenRouter"
[21]: https://openrouter.ai/anthropic/claude-fable-5.1 "Claude Fable 5.1 on OpenRouter"
[22]: https://fireworks.ai/models/fireworks/qwen4-max "Qwen 4 Max on Fireworks"
[23]: https://openrouter.ai/openai "OpenAI Models on OpenRouter"
[24]: https://openrouter.ai/meta/muse-spark-1.3 "Muse Spark 1.3 on OpenRouter"

[25]: https://openrouter.ai/meta/muse-spark-1.2 "Muse Spark 1.2 on OpenRouter"
[26]: https://openrouter.ai/qwen/qwen4-35b-a3b "Qwen4 35B A3B on OpenRouter"
[28]: https://openrouter.ai/deepseek/deepseek-v4-pro-0813 "DeepSeek V4 Pro 0813 on OpenRouter"
[29]: https://api-docs.deepseek.com/quick_start/pricing/ "DeepSeek API Pricing"
[30]: https://platform.kimi.ai/docs/guide/kimi-k3-1-pro-quickstart "Kimi K3.1 Pro"
[31]: https://openrouter.ai/meta/muse-wonder "Muse Wonder on OpenRouter"
[32]: https://openrouter.ai/meta/muse-ember "Muse Ember on OpenRouter"
[33]: https://openrouter.ai/anthropic/claude-fable-5.2 "Claude Fable 5.2 on OpenRouter"
[34]: https://openrouter.ai/xiaomi/mimo-v2.6-flash "MiMo V2.6 Flash on OpenRouter"
[35]: https://openrouter.ai/amazon/ergo-1.0 "Amazon Ergo 1.0 on OpenRouter"
[36]: https://openrouter.ai/z-ai/glm-5.4 "GLM 5.4 on OpenRouter"
[37]: https://openrouter.ai/meta/muse-ember-1.1 "Muse Ember 1.1 on OpenRouter"
[38]: https://platform.minimax.io/docs/guides/pricing-paygo "MiniMax Pay-as-you-go Pricing"

`deepseekPro()` uses the pinned OpenRouter model `deepseek/deepseek-v4-pro-0813` and requires `OPENROUTER_API_KEY`. Use `chain('deepseekPro@100')` for maximum reasoning effort. Cost estimates use the listed base rates and $0.05808/M cached input tokens; actual rates may change, including provider and time-based pricing.

By default `deepseekV41Flash()` uses the native DeepSeek API (`https://api.deepseek.com/chat/completions`, model `deepseek-flash`, currently V4.1 Flash 1214) and requires `DEEPSEEK_API_KEY`; `MixDeepSeek` remains available for explicit `.attach()` calls. Use `chain('deepseekV41Flash@100')` for maximum reasoning effort. Native cost estimates use [peak rates](https://api-docs.deepseek.com/quick_start/pricing/): $0.30 input / $0.006 cached input / $1.20 output per 1M tokens; actual off-peak charges are half.

Optional routes: `mix: { fireworks: true }` selects `accounts/fireworks/models/deepseek-v4p1-flash-1214` with `FIREWORKS_API_KEY`, priced at [$0.15 input / $0.003 cached input / $0.60 output per 1M tokens](https://fireworks.ai/models/deepseek-ai/deepseek-v4p1-flash-1214), and `mix: { openrouter: true }` selects [`deepseek/deepseek-v4.1-flash-1214`](https://openrouter.ai/deepseek/deepseek-v4.1-flash-1214) with `OPENROUTER_API_KEY`, which accepts text and image input. With all three providers enabled the order is DeepSeek → Fireworks → OpenRouter.

Each method accepts optional `options`, `config`, and (for multi-provider methods) `mix` parameters to customize behavior.  

Provider routing flags resolve in this order: the shortcut's defaults, then flags set on `ModelMix.new({ mix })`. A `mix` passed to the shortcut itself replaces the shortcut's defaults, so `kimiK3({ mix: { openrouter: true } })` uses only OpenRouter while `ModelMix.new({ mix: { openrouter: true } }).kimiK3()` keeps Moonshot and appends OpenRouter. `fable51()` keeps its official Anthropic route unless `mix.anthropic` is `false`.

Attaching a model checks that every selected provider has its API key (`config.apiKey` or the provider's environment variable). A missing key fails at build time, before any request: `.chain()` and multi-provider shortcuts throw one error with `code: 'MISSING_API_KEY'` and `missingKeys: [{ provider, env, model }]` listing every missing key, and attach nothing.

```javascript
const result = await ModelMix.new({ 
        options: { temperature: 0.7 },
        config: { system: "You are a helpful assistant" }
    })
    .gpt6luna()
    .addText("Tell me a story about a cat");
    .message();
```

## 🎛️ Unified Effort Scale

Control reasoning depth with one ModelMix policy value (`-1` adaptive, or `0`–`100`). It lives **outside** native `options` and is mapped to each provider’s effort API at request time.

```javascript
// In config (ModelMix.new or per-model shorthand)
ModelMix.new({ config: { effort: 50 } }).opus55().addText('...').message();
ModelMix.new().deepseekV4Flash({ config: { effort: 100 } }).addText('...').message();

// Fluent
ModelMix.new().effort(-1).minimaxM3().addText('...').message();
```

**Native wins:** if you already set a provider-native field (`reasoning_effort`, `output_config.effort`, `thinkingConfig`, etc.), unified `effort` is ignored for that request.

| | 0–19 | 20–39 | 40–59 | 60–79 | 80–100 | `-1` |
|--|------|-------|-------|-------|--------|------|
| OpenAI | `none` | `low` | `medium` | `high` | `xhigh` | — |
| Anthropic | `low` | `medium` | `high` | `xhigh` | `max` | adaptive |
| Gemini 3+ | `minimal` | `low` | `medium` | `high` | — | dynamic |
| DeepSeek V4 | off | `low`↑ | `high`↑ | `high`↑ | `max`↑ | — |
| MiniMax M3 | off | adaptive | adaptive | adaptive | adaptive | adaptive |
| MiniMax M4 and M3.1 Flash | `low` | `medium` | `high` | `xhigh` | `max` | — |

### Provider-specific behavior

- **Gemini Helium** uses the Gemini 3+ bands for 0–99 and maps 100 to `xhigh`; `-1` leaves the native default unchanged.
- **Gemini 4 Neon** maps 0–49 to `low`, 50–74 to `medium`, 75–99 to `high`, and 100 to `xhigh`. Use `-1` for dynamic `thinkingBudget`.
- **Gemini:** Gemini 3+ uses bands 0–24 / 25–49 / 50–74 / 75–100. Gemini 4 Carbon, 4 Argon, 3.8 Flash, and 3.7 Flash clamp these bands to `low` / `low` / `medium` / `high`; `-1` leaves the native `medium` default of Argon, 3.8 Flash, and 3.7 Flash unchanged and sends dynamic `thinkingBudget: -1` to Carbon. Gemini 2.5 maps 0–100 to `thinkingBudget`.
- **GPT-6.3 Astra, GPT-6.2 Astra, and GPT-6.2 Sol:** use the same bands as Astra because they do not support `none`: 0–39 maps to `low`, 40–59 to `medium`, 60–79 to `high`, 80–99 to `xhigh`, and 100 to `max`. [6.3 Astra model details](https://developers.openai.com/api/docs/models/gpt-6.3-astra), [6.2 Astra model details](https://developers.openai.com/api/docs/models/gpt-6.2-astra), [Sol model details](https://developers.openai.com/api/docs/models/gpt-6.2-sol). Cache reads cost $0.40 for both Astra models and $0.10 for Sol, and cache writes $10.00 and $2.50 per 1M tokens; requests over 272K input tokens apply 2× input/cache and 1.5× output rates.
- **GPT-6 Astra:** 0–39 maps to `low`, 40–59 to `medium`, 60–79 to `high`, 80–99 to `xhigh`, and 100 to `max`. [Model details](https://developers.openai.com/api/docs/models/gpt-6-astra). Cache reads cost $1.00 and cache writes $12.50 per 1M tokens; requests over 272K input tokens apply 2× input/cache and 1.5× output rates.
- **GPT-6.1 Sol:** uses the same bands as Astra because it does not support `none`: 0–39 maps to `low`, 40–59 to `medium`, 60–79 to `high`, 80–99 to `xhigh`, and 100 to `max`. [Model details](https://developers.openai.com/api/docs/models/gpt-6.1-sol). Cache reads cost $0.10 and cache writes $2.50 per 1M tokens; requests over 272K input tokens apply 2× input/cache and 1.5× output rates.
- **GPT-6.1 Terra:** 0–19 maps to `none`, 20–39 to `low`, 40–59 to `medium`, 60–79 to `high`, 80–99 to `xhigh`, and 100 to `max`. [Model details](https://developers.openai.com/api/docs/models/gpt-6.1-terra). Cache reads cost $0.05 and cache writes $1.25 per 1M tokens; requests over 272K input tokens apply 2× input/cache and 1.5× output rates.
- **GPT-6 Sol and GPT-6 Luna:** `100` maps to `max`; the remaining bands match OpenAI, so 0–19 is `none` and 80–99 is `xhigh`. [Sol model details](https://developers.openai.com/api/docs/models/gpt-6-sol), [Luna model details](https://developers.openai.com/api/docs/models/gpt-6-luna). Cache reads cost $0.20 and $0.01 and cache writes $2.50 and $0.125 per 1M tokens; requests over 272K input tokens apply the same 2× input/cache and 1.5× output rates as Astra.
- **GPT-5.6:** `100` maps to `max`; 80–99 remains `xhigh`.
- **Qwen 4 Max and 35B:** support `none` / `low` / `high` / `xhigh`; 40–59 clamps to `low`.
- **Qwen 3.8 27B and Flash:** 0–39 / 40–79 / 80–100 map to `low` / `medium` / `xhigh`; `-1` leaves the native `xhigh` default unchanged. Qwen 3.8 Flash is the managed production version based on the open-weight Flash-Next architecture.
- **Kimi K3 and K3.1 Pro:** reasoning is mandatory; 0–59 maps to `low`, 60–99 to `high`, and 100 to `max`; `-1` leaves the native `max` default unchanged.
- **Muse Wonder and Muse Ember:** 0–19 maps to `minimal`, then OpenAI's `low` / `medium` / `high` / `xhigh` bands, and 100 to `max`.
- **GLM 5.4, GLM 5.3, and GLM 5.3 Flash:** reasoning is mandatory; 0–39 / 40–79 / 80–100 map to `low` / `high` / `max`; `-1` leaves the native `max` default unchanged.
- **DeepSeek:** `↑` means thinking is enabled; `off` means it is disabled. OpenRouter routes send `off` as `reasoning_effort: 'none'`.
- **MiniMax:** `off` maps to `thinking.disabled` (`reasoning_effort: 'none'` on OpenRouter); `adaptive` maps to `thinking.type=adaptive`. With reasoning off, MiniMax M3 can skip tool calls, so keep effort above 0 when using tools. MiniMax M4 and M3.1 Flash Preview always reason and use `reasoning_effort` instead; `-1` leaves their native default unchanged.
- **Anthropic:** Claude 5, Fable, Opus 4.6+, Sonnet 4.6+, and Haiku 5.5 use adaptive thinking with `output_config.effort`. Haiku 4.5 uses `thinking.type=enabled` with `budget_tokens`. Effort `0` (or `@disabled`) sends `thinking.type=disabled` on models that accept it: Haiku 5.5, Opus 5, Opus 4.6–4.8, Sonnet 5, and Sonnet 4.6 (with `output_config.effort: low`), plus Haiku 4.5. Opus 5.6, Opus 5.5, Sonnet 5.6, Sonnet 5.5, and Fable reject disabled thinking, so `0` stays adaptive with `low` effort.
- **Grok 4.6:** 0–39 / 40–59 / 60–79 / 80–100 map to `low` / `medium` / `high` / `xhigh`. Without effort, Grok uses its native `high` default.

`-1` uses the provider's adaptive or dynamic mode when available; otherwise it is a no-op. Effort levels are clamped to each model's supported range.

### Migrating from thinking shorthands

The former `*think()` methods were removed. Use `.effort(n).<model>()` with `0`–`100` or `-1` instead.

- **Kimi:** use `kimiK3()`.

## 🔄 Templates

ModelMix renders system prompts and user messages with [EJS](https://ejs.co/). Templates can be inline or stored in external files, and support variables, conditionals, loops, and relative includes.

Templates are executable JavaScript and must be controlled by the developer. Pass untrusted content only as template data, never as the template source.

### Core methods

| Method | Description |
| --- | --- |
| `setSystemFromFile(path)` | Load the system prompt from a file |
| `addTextFromFile(path)` | Load a user message from a file |
| `assign({ key: value })` | Assign EJS template data |
| `assignKey(key, value)` | Assign one EJS template-data value |
| `assignKeyFromFile(key, path)` | Assign an EJS-rendered file to one template-data key |

### Basic example with `assign`

```javascript
const gpt = ModelMix.new().gpt61sol();

gpt.addText('Write a short story about a <%- animal %> that lives in <%- place %>.');
gpt.assign({ animal: 'cat', place: 'a haunted castle' });

console.log(await gpt.message());
```

Use `assignKey()` when assigning a single value:

```javascript
gpt.assignKey('animal', 'cat');
```

### Loading prompts from `.md` files

Instead of writing long prompts inline, keep them in separate Markdown files. This makes them easier to read, edit, and version control.

**`prompts/system.md`**
```markdown
You are <%- role %>, an expert in <%- topic %>.
Always respond in <%- language %>.
```

**`prompts/task.md`**
```markdown
Analyze the following and provide 3 key insights:

<%- content %>
```

**`app.js`**
```javascript
const gpt = ModelMix.new().gpt6luna();

gpt.setSystemFromFile('./prompts/system.md');
gpt.addTextFromFile('./prompts/task.md');

gpt.assign({
    role: 'a senior analyst',
    topic: 'market trends',
    language: 'Spanish',
    content: 'Bitcoin surpassed $100,000 in December 2024...'
});

console.log(await gpt.message());
```

### Simple includes

Use EJS `include` to compose a prompt from other files. Include paths are resolved relative to the template containing them.

```ejs
<%- include('shared/rules.md') %>
```

For example:

**`prompts/task.md`**
```markdown
Analyze the request following these rules:

<%- include('shared/rules.md') %>
```

**`prompts/shared/rules.md`**
```markdown
- Be concise
- Explain assumptions
```

### Dynamic includes

When the file changes at runtime, pass its path as template data and call `include` with that variable. This replaces the file-injection use case while keeping composition inside the template.

**`prompts/summarize.md`**
```markdown
Summarize the following article in 3 bullet points:

<%- include(articleFile) %>
```

**`app.js`**
```javascript
const gpt = ModelMix.new().gpt6luna();

gpt.addTextFromFile('./prompts/summarize.md');
gpt.assign({ articleFile: '../data/article.md' });

console.log(await gpt.message());
```

Static and dynamic include paths are resolved relative to the containing template. Included files are EJS template source, so both the path and file must be controlled by the developer. Pass untrusted runtime content through ordinary `assign()` values instead of using it as an include path.

### Assigning a rendered file to a key

Use `assignKeyFromFile()` when the outer template needs the rendered contents of a file as one data value:

```javascript
const gpt = ModelMix.new().gpt6luna();

gpt.assign({ language: 'Spanish' });
gpt.assignKeyFromFile('rules', './prompts/rules.md');
gpt.addText('Follow these rules:\n<%- rules %>');

console.log(await gpt.message());
```

`assignKeyFromFile()` uses EJS `include` internally. The assigned file can access ordinary `assign()` data and use includes relative to its own path. It is rendered once per request and reused across the system prompt and messages in that request. The file is template source and must be developer-controlled.

### Full template workflow

Combine all methods to build reusable, file-based prompt pipelines:

**`prompts/system.md`**
```markdown
You are <%- role %>. Follow these rules:
<%- include('partials/rules.md') %>
- Respond in <%- language %>
```

**`prompts/partials/rules.md`**
```markdown
- Be concise
- Use examples when possible
```

**`prompts/review.md`**
```markdown
Review the following code and suggest improvements:

<%- include('../src/utils.js') %>
```

**`app.js`**
```javascript
const gpt = ModelMix.new().gpt6luna();

gpt.setSystemFromFile('./prompts/system.md');
gpt.addTextFromFile('./prompts/review.md');

gpt.assign({ role: 'a senior code reviewer', language: 'English' });

console.log(await gpt.message());
```

### EJS output and control flow

Use `<%- value %>` for raw prompt content and `<%= value %>` only when XML escaping is intentional. Missing variables and missing files throw immediately.

```ejs
<% if (user.active) { %>
Review these roles:
<% user.roles.forEach(role => { %>
- <%- role %>
<% }) %>
<% } %>
```

### Random prompt choices

Use a `choice` block to include exactly one prompt variant. When no weights are present, every option has the same probability:

```ejs
<% choice %>
<% option %>
Use emojis.
<% option %>
Use few emojis.
<% option %>
Do not use emojis.
<% /choice %>
```

Add a positive weight after every `option` when the probabilities should differ:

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

Weights are relative and do not need to total 100. A block must either give every option a weight or omit all weights. Directives must be on their own lines; choices can be nested and can also appear inside relative includes. Each new request makes a new selection, while retries, provider fallbacks, and tool continuations keep the original selection.

### Recursive includes

An included template can include itself to render recursive data. Always define a stopping condition:

```ejs
<%- node.text %>

<% if (node.children?.length && depth < maxDepth) { %>
<% for (const child of node.children) { %>
<%- include('tree.ejs', { node: child, depth: depth + 1, maxDepth }) %>
<% } %>
<% } %>
```

```javascript
const gpt = ModelMix.new().gpt6luna();

gpt.addTextFromFile('./prompts/tree.ejs');
gpt.assign({ node: promptTree, depth: 0, maxDepth: 10 });

console.log(await gpt.message());
```

Content supplied through `assign()` remains data. EJS tags inside that content are not executed recursively; use `assignKeyFromFile()` only for developer-controlled EJS files that should be rendered.

## 🧩 JSON Structured Output

The `json` method forces the model to return a structured JSON response. You define the shape with an example object and optionally describe each field.

```javascript
await model.json(schemaExample, schemaDescription, options)
```

### Basic usage

```javascript
const model = ModelMix.new()
    .gpt6luna()
    .addText('Name and capital of 3 South American countries.');

const result = await model.json({ countries: [{ name: "", capital: "" }] });
console.log(result);
// { countries: [{ name: "Argentina", capital: "Buenos Aires" }, ...] }
```

### Adding field descriptions

The second argument lets you describe each field so the model understands exactly what you expect. Descriptions can be **strings** (simple) or **descriptor objects** (with metadata):

```javascript
const result = await model.json(
    { countries: [{ name: "Argentina", capital: "BUENOS AIRES" }] },
    { countries: [{ name: "name of the country", capital: "capital of the country in uppercase" }] },
    { addNote: true }
);
// { countries: [
//   { name: "Brazil", capital: "BRASILIA" },
//   { name: "Colombia", capital: "BOGOTA" },
//   { name: "Chile", capital: "SANTIAGO" }
// ]}
```

### Enhanced descriptors

Descriptions support **descriptor objects** with `description`, `required`, `enum`, `default`, and `nullable`:

```javascript
const result = await model.json(
    { name: 'Martin', age: 22, sex: 'male' },
    {
        name: { description: 'Name of the actor', required: false },
        age: 'Age of the actor', // string still works
        sex: { description: 'Gender', enum: ['male', 'female', null], default: null }
    }
);
```

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `description` | `string` | — | Field description for the model |
| `required` | `boolean` | `true` | If `false`, field is removed from `required` and its type becomes nullable |
| `enum` | `array` | — | Restricts the field to specific values. Including `null` in the array auto-makes the type nullable |
| `default` | `any` | — | Default value hint for the model |
| `nullable` | `boolean` | `false` | If `true`, makes the type nullable without removing from `required` |

You can mix plain strings and descriptor objects freely in the same descriptions parameter:

```javascript
const result = await model.json(
    { name: 'Martin', age: 22, status: 'active' },
    {
        name: 'Full name',                                            // plain string
        age: { description: 'Age in years', required: false },        // optional field
        status: { description: 'Account status', enum: ['active', 'inactive', 'banned'], default: 'active' }
    }
);
```

### Nested object descriptions

Pass a nested object as the description value to describe fields inside a nested object:

```javascript
const result = await model.json(
    { user: { name: 'Alice', age: 30 } },
    {
        user: { name: 'Full name of the user', age: 'Age in years' }
    }
);
```

To describe the object field itself (e.g. mark it optional) **and** its nested fields, use the `description` / `required` descriptor for the parent key, which applies only to the parent, while still passing nested descriptions as its own separate key:

```javascript
// Mark the parent optional but don't describe its children
const result = await model.json(
    { user: { name: 'Alice', age: 30 } },
    { user: { description: 'User details', required: false } }
);
```

### Array item descriptions

Pass descriptions for the items of an array by wrapping the descriptions in an array:

```javascript
const result = await model.json(
    { countries: [{ name: 'France', capital: 'Paris' }] },
    { countries: [{ name: 'Country name', capital: 'Capital city in uppercase' }] }
);
```

To mark the array field itself optional while keeping item descriptions, use a descriptor on the key:

```javascript
const result = await model.json(
    { tags: ['admin'] },
    { tags: { description: 'List of user roles', required: false } }
);
```

### Automatic type and format detection

`generateJsonSchema` infers types and formats automatically from the example values:

| Example value | Inferred schema |
| --- | --- |
| `42` | `{ type: 'integer' }` |
| `19.99` | `{ type: 'number' }` |
| `true` / `false` | `{ type: 'boolean' }` |
| `null` | `{ type: 'null' }` |
| `'hello'` | `{ type: 'string' }` |
| `'user@example.com'` | `{ type: 'string', format: 'email' }` |
| `'1990-01-01'` | `{ type: 'string', format: 'date', description: 'Date in format YYYY-MM-DD' }` |
| `'14:30'` | `{ type: 'string', format: 'time', description: 'Time in format HH:MM' }` |
| `'09:15:45'` | `{ type: 'string', format: 'time', description: 'Time in format HH:MM:SS' }` |
| `[{ … }]` | `{ type: 'array', items: { … } }` — schema inferred from the first element |
| `{ … }` | `{ type: 'object', properties: { … }, required: […] }` |

When a field carries an `enum` that includes `null`, or has `required: false` or `nullable: true`, its type is widened to `[type, 'null']`. For example:

```javascript
// enum with null → type becomes ['string', 'null']
{ description: 'Gender', enum: ['m', 'f', null] }

// required: false → removes from required[] and type becomes ['string', 'null']
{ description: 'Nickname', required: false }

// nullable: true → type becomes ['string', 'null'] but stays in required[]
{ description: 'Middle name', nullable: true }
```

### Array auto-wrap

When you pass a top-level array as the example, ModelMix automatically wraps it for better LLM compatibility and unwraps the result transparently:

```javascript
const result = await model.json([{ name: 'martin' }]);
// result is an array: [{ name: "Martin" }, { name: "Carlos" }, ...]
```

Internally, the array is wrapped as `{ out: [...] }` so the model receives a proper object schema, then `result.out` is returned automatically.

### Options

| Option | Default | Description |
| --- | --- | --- |
| `type` | `'json_object'` | Set to `'json_schema'` to make OpenAI [enforce the schema](#enforced-schema-openai) |
| `addSchema` | `true` | Include the generated JSON schema in the system prompt |
| `addExample` | `false` | Include the example object in the system prompt |
| `addNote` | `false` | Add a note about JSON escaping to prevent parsing errors |
| `repair` | `true` | If the response is not valid JSON, parse the first complete object or array and ignore text before or after it |

```javascript
// Include the example and the escaping note
const result = await model.json(
    { name: "John", age: 30, skills: ["JavaScript"] },
    { name: "Full name", age: "Age in years", skills: "List of programming languages" },
    { addExample: true, addNote: true }
);
```

These options give you fine-grained control over how much guidance you provide to the model for generating properly formatted JSON responses.

### Enforced schema (OpenAI)

By default OpenAI guarantees valid JSON, and the schema is guidance in the prompt. Pass `type: 'json_schema'` to make the API enforce the schema with [Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs):

```javascript
const result = await ModelMix.new()
    .gpt6luna()
    .addText('Extract the product: Mate cup, 12.50 USD.')
    .json(
        { name: 'Lamp', price: 10.5, discount: 0.5 },
        { discount: { description: 'Discount rate', nullable: true } },
        { type: 'json_schema' }
    );
```

The types inferred from the example become hard limits:

- `price: 10` only allows integers. Use `10.5` to allow decimals.
- Fields with `required: false` are always present, with `null` when there is no value.
- Empty arrays, empty objects, and `null` examples throw a `TypeError` before any request. Use a typed example with `nullable: true` when `null` is allowed.

This applies to the OpenAI Responses and Chat Completions APIs. Realtime models only receive the schema in the prompt. In a fallback chain, other providers keep their usual JSON behavior, including OpenAI models served through OpenRouter.

## 📊 Token Usage Tracking

ModelMix automatically tracks token usage for all requests across different providers, providing a unified format regardless of the underlying API.

### How it works

Every response from `raw()` now includes a `tokens` object with the following structure:

```javascript
{
  tokens: {
    input: 1200,          // Total input tokens, including cache reads and writes
    output: 50,           // Number of output tokens
    thinking: 0,          // Internal reasoning tokens reported separately
    total: 1250,          // Total tokens used
    cached: 1024,         // Input tokens read from cache
    cacheWrite: 0,        // Input tokens written to cache
    cacheWrite5m: 0,      // Anthropic writes using the 5-minute TTL
    cacheWrite1h: 0,      // Anthropic writes using the 1-hour TTL
    uncachedInput: 176,   // max(0, input - cached - cacheWrite)
    cacheHitRate: 0.8533, // cached / input, rounded to 4 decimals
    cacheSavings: 0.00018432, // USD saved by cache reads
    cacheWritePremium: 0, // Extra USD paid to write this cache entry
    breakEvenHits: 0,     // Full future hits needed to recover that premium
    cost: 0.00011568,     // OpenRouter charge when reported; otherwise estimated USD
    costBreakdown: {
      uncachedInput: 0.0000352,
      cachedInput: 0.00002048,
      cacheWrite: 0,
      cacheWrite5m: 0,
      cacheWrite1h: 0,
      output: 0.00006,
      total: 0.00011568
    },
    speed: 42             // Output tokens per second (int)
  }
}
```

### `lastRaw` — Access full response after `message()` or `json()`

After calling `message()` or `json()`, use `lastRaw` to access the complete response (tokens, thinking, tool calls, etc.). It has the same structure as `raw()`.

```javascript
const text = await model.message();
console.log(model.lastRaw.tokens);
// Same normalized token and cost structure returned by raw()
```

`thinking` contains internal reasoning tokens when a provider reports them separately; `output` excludes those tokens. Cost calculation bills `output + thinking` once at the output rate. OpenAI Chat/Responses and Anthropic include reasoning in their native output totals; native Grok reports it separately, while Gemini uses `thoughtsTokenCount`. `cost` uses OpenRouter's reported charge when available (including zero); otherwise it uses catalog pricing. `costBreakdown` and cache savings remain catalog estimates and can differ from the actual charge. `cached` aggregates cache reads reported by the provider, while `cacheWrite` aggregates cache writes. Anthropic additionally exposes `cacheWrite5m` and `cacheWrite1h` because those writes cost 1.25× and 2× the normal input rate, respectively. `cacheSavings` compares cache reads with the normal input rate, `cacheWritePremium` compares writes with that rate, and `breakEvenHits` estimates how many complete future hits recover the current write premium. For Anthropic, `input` is normalized to include uncached input, cache reads, and cache writes. Missing usage or pricing categories return `0`. The `speed` field is the generation speed measured in output tokens per second (integer).

## 🧠 Prompt Caching

Prompt caching reuses the stable beginning of a prompt at the provider level. It does not cache the answer: every call still generates a new response.

For GPT-5.6 and GPT-6, keep the long, reusable instructions first, mark the end of that stable prefix, and add the changing request afterward:

```javascript
async function ask(question) {
    const model = ModelMix.new()
        .gpt6luna({
            options: {
                prompt_cache_key: 'support-rules-v1',
                prompt_cache_options: { mode: 'explicit', ttl: '30m' }
            }
        })
        .addTextFromFile('./prompts/support.md', {
            role: 'developer',
            cache: { breakpoint: true }
        })
        .addText(question);

    const answer = await model.message();
    const { cached, cacheWrite, cacheHitRate } = model.lastRaw.tokens;
    console.log({ cached, cacheWrite, cacheHitRate });
    return answer;
}

await ask('Summarize support ticket 123.');
await ask('Summarize support ticket 456.');
```

The contents of `support.md` and the cache key stay the same between calls; only the final question changes. The first request may report `cacheWrite > 0`, while later requests confirm reuse with `cached > 0`. For GPT-5.6, the stable prefix must contain at least 1,024 tokens. Keep all variable content after the breakpoint, and change `prompt_cache_key` when the stable instructions change.

### GPT-5.6 and GPT-6 prompt caching

GPT-5.6 and the GPT-6 models (Astra, Sol, Luna, 6.1 Sol, 6.1 Terra, 6.2 Astra, 6.2 Sol, and 6.3 Astra) support implicit or explicit caching through `prompt_cache_options`. Put the explicit breakpoint at the end of the stable prefix; the provider only caches prompts with at least 1,024 tokens.

```javascript
const model = ModelMix.new()
  .gpt6luna({
    options: {
      prompt_cache_key: 'support-agent-v1',
      prompt_cache_options: { mode: 'explicit', ttl: '30m' }
    }
  })
  .addText(longStableInstructions, {
    cache: { breakpoint: true }
  })
  .addText('Answer this variable request.');

const result = await model.raw();
console.log(result.tokens.cached, result.tokens.cacheWrite, result.tokens.cost);
```

The provider-neutral `cache: { breakpoint: true }` option is accepted by `addTextFromFile()`, `addImage()`, `addImageFromUrl()`, and `addImageFromBuffer()`. Responses-native `input_text`, `input_image`, and `input_file` blocks preserve the native `prompt_cache_breakpoint` field when supplied directly through `options.messages`.

GPT-5.6 and GPT-6 use `prompt_cache_options.ttl`; `prompt_cache_retention` remains available for earlier OpenAI models. ModelMix rejects the incompatible control instead of silently dropping it. For GPT-5.6 requests over 272K input tokens, the cost calculation applies the documented 2× input and 1.5× output multipliers to the complete request, including cache reads and writes.

GPT-5.6 prices per 1M tokens:

| Model | Input | Cached input | Cache write | Output |
| --- | ---: | ---: | ---: | ---: |
| `gpt-5.6-sol` | $4.00 | $0.40 | $5.00 | $20.00 |
| `gpt-5.6-terra` | $2.00 | $0.20 | $2.50 | $12.00 |
| `gpt-5.6-luna` | $0.20 | $0.02 | $0.25 | $1.20 |

GPT-5.6 Sol's $4.00 input and $20.00 output rates are promotional and available at least through November 21, 2026.

### Cross-provider cache fallback

Neutral breakpoints are translated at the last moment by each provider adapter. Native request policies remain scoped to their model, so they cannot leak into a fallback request:

```javascript
const model = ModelMix.new()
  .gpt6luna({
    options: {
      prompt_cache_key: 'support-agent-v1',
      prompt_cache_options: { mode: 'explicit', ttl: '30m' }
    }
  })
  .sonnet55({
    options: {
      cache_control: { type: 'ephemeral', ttl: '1h' }
    }
  })
  .addText(longStableInstructions, { cache: { breakpoint: true } })
  .addText('Answer this variable request.');
```

GPT-5.6 and GPT-6 receive `prompt_cache_breakpoint`; Anthropic receives `cache_control`; older OpenAI models and providers without an equivalent omit the marker. When a neutral explicit breakpoint is present for Anthropic, its model-scoped `cache_control` becomes that block's policy instead of adding an automatic breakpoint after the variable suffix.

## 🔧 Model Context Protocol (MCP) Integration

ModelMix makes it incredibly easy to enhance your AI models with powerful capabilities through the Model Context Protocol. With just a few lines of code, you can add features like web search, code execution, or any custom functionality to your models.

### Example: Adding Web Search Capability

Include the API key for Brave Search in your .env file.
```
BRAVE_API_KEY="BSA0..._fm"
```

```javascript
const mmix = ModelMix.new({ config: { max_history: 10 } }).gpt61sol();
mmix.setSystem('You are an assistant and today is ' + new Date().toISOString());

// Add web search capability through MCP
await mmix.addMCP('@modelcontextprotocol/server-brave-search');
mmix.addText('Use Internet: When did the last Christian pope die?');
console.log(await mmix.message());
```

This simple integration allows your model to:
- Search the web in real-time
- Access up-to-date information
- Combine AI reasoning with external data

The Model Context Protocol makes it easy to add any capability to your models, from web search to code execution, database queries, or custom functions. All with just a few lines of code!

## 🔁 Retry (Opt-In)

ModelMix supports optional intra-model retries for transient HTTP failures. When enabled, it retries the same provider before moving to fallback models.

```javascript
const mix = ModelMix.new({
  config: {
    retry: {
      enabled: true,                 // Default: false (opt-in)
      retries: 2,                    // Extra attempts after first try
      baseDelayMs: 500,              // Exponential backoff base delay
      maxDelayMs: 5000,              // Backoff cap
      retryableStatusCodes: [408, 425, 429, 500, 502, 503, 504, 529]
    }
  }
});
```

Behavior summary:
- If retry is disabled (default), ModelMix keeps current behavior: immediate fallback to next model on failure.
- If retry is enabled, ModelMix retries the same model only for configured transient status codes.
- After retries are exhausted (or for non-retryable errors), ModelMix continues with normal fallback chain.

## 🚦 Bottleneck Integration

ModelMix uses Bottleneck for efficient rate limiting of API requests.

```javascript
const setup = {
    config: {
        bottleneck: {
            maxConcurrent: 8,
            minTime: 500
        }
    }
};
```

Attached models share this limiter, which queues requests when capacity is exhausted. Each provider request round takes one slot, including its retries and fallbacks; tool callbacks run outside the slot, so a tool may call another ModelMix instance without waiting on its caller. Instances created with `.new()` and plugin child invocations share the parent's limiter unless they pass their own `config.bottleneck`.

## 🐛 Enabling Debug Mode

Set `config.debug` to `0` (silent), `1` (minimal), `2` (summary), `3` (full), or `4` (verbose raw details), then run with `DEBUG=ModelMix*`:

```javascript
const mix = ModelMix.new({ config: { debug: 4 } });
```

```bash
DEBUG=ModelMix* node your-script.js
```

## 🔌 Instance Plugins

Plugins wrap one ModelMix instance without changing global behavior. They run in registration order after templates are rendered and before provider-specific request conversion:

```javascript
const metrics = {
    name: 'metrics',
    async execute(context, next) {
        const startedAt = Date.now();
        const result = await next();
        return { ...result, elapsedMs: Date.now() - startedAt };
    }
};

const model = ModelMix.new()
    .gpt6luna()
    .use(metrics)
    .addText('Summarize this request.');
```

A plugin may edit `context.request`, call `next()`, or return a complete ModelMix result itself. The current execution signal is available as `context.signal`, and child executions created with `context.invoke()` inherit it automatically. Local tool callbacks receive the same signal as their second argument. A plugin can also choose plugin inheritance:

```javascript
const child = await context.invoke({
    systemFile: './prompts/extract-entities.md',
    assign: { outputLanguage: 'Spanish' },
    messages: [{ role: 'user', content: section }],
    plugins: { exclude: ['recursive-plugin'] },
    history: false
});
```

Supported policies are `'inherit'`, `'none'`, `{ include: [...] }`, and `{ exclude: [...] }`. Child metadata exposes `executionId`, `parentExecutionId`, and `depth` to middleware. `.new()` inherits registered plugins but not message history.

Child `systemFile` templates use the same EJS engine, `assign()` data contract, and relative Markdown includes as ordinary ModelMix templates. Use either `system` or `systemFile`, not both.

Plugins may append `{ tool, callback }` entries to `context.request.tools` using the same definitions as `addTools()`. These tools are available for that execution and its tool continuations, alongside registered local/MCP tools. They do not change the instance's tool registry. Duplicate names are rejected before calling a provider. Child invocations rebuild their tools through the selected plugins or explicit `tools` input.

When plugins add tools, native `options.tools` entries are combined with registered and plugin tools; duplicate function names are rejected. OpenAI Responses converts function definitions and preserves tool calls, results, and accompanying reasoning across continuations.

### Skills plugin

The included plugin loads local [Agent Skills](https://agentskills.io/specification). Pass explicit skill directories or `SKILL.md` files:

```javascript
import { ModelMix } from 'modelmix';
import { skills } from 'modelmix/plugins/skills/index.js';

const model = ModelMix.new()
    .gpt6astra()
    .opus55()
    .use(await skills({ paths: ['./skills/writing', './skills/research/SKILL.md'] }))
    .addText('Use the writing skill to improve this paragraph: ...');

console.log(await model.message());
```

`skills()` is asynchronous. Each file must have YAML frontmatter with non-empty string `name` and `description` fields; duplicate names and malformed files fail during loading. Relative paths resolve from `process.cwd()`.

Only names and descriptions are appended to the system prompt. A model supporting tool calls can select a skill with `read_skill({ name })`, then load supporting UTF-8 text files with `read_skill({ name, path: 'references/style.md' })`. Full instructions are returned literally, including any EJS syntax. Existing system instructions and tools are preserved; `read_skill` is reserved while this plugin runs.

Skill metadata and `SKILL.md` content are snapshots taken when creating the plugin; recreate it to reload edits. Supporting files are read on demand. Reads must stay inside the registered skill directory, including resolved symlinks. Files are returned in full, so callers should register appropriately sized, trusted skills. The plugin does not execute scripts, install tools, or grant permissions from `allowed-tools` metadata. Skills requiring additional capabilities need tools supplied by the application.

### Benchmark plugin

The included benchmark plugin derives task-specific criteria, runs each configured model independently, and uses the other distinct models as anonymous judges. Model specifications use the same `shortcut@effort` syntax as `chain()`:

```javascript
const { ModelMix } = require('modelmix');
const { benchmark } = require('modelmix/plugins/benchmark');

const report = await ModelMix.new()
    .use(benchmark({
        criteriaModel: 'opus55@20',
        models: ['gpt6luna@20', 'sonnet55@20', 'gemini38flash@20']
    }))
    .addText('Your benchmark task')
    .json();
```

Each criterion is scored from 0 to 10 with equal weight. The report contains the original task, criteria, responses, individual evaluations, averages, errors, elapsed time, token usage, and available cost estimates. Failed responses or evaluations are recorded while the remaining models continue; criteria-generation failures and cancellation stop the run. The first version accepts text tasks, runs sequentially, and does not support streaming.

Set `config.debug: 1` to print progress and failure reasons. Failed model outputs retain their text and provider finish reason in `errors[].error.details`; outputs marked as truncated are excluded from scoring. Adjust `options.max_tokens` to allow enough room for reasoning and output.

Pass `mix` to `benchmark()` to select providers for the criteria model, participants, and judges using each shortcut's provider flags. For example, `mix: { deepseek: true, openrouter: false }` routes `deepseekV41Flash` directly to the official DeepSeek API using `DEEPSEEK_API_KEY`. Omitting `mix` preserves each shortcut's default providers.

JSON parsing accepts a Markdown code block or a lone closing triple-backtick delimiter after valid JSON. Other extra content, malformed JSON, and invalid evaluation scores remain errors.

Run `node demo/benchmark.js` for a complete model comparison. It allows up to 32,768 output tokens per call, prints intermediate progress, a final ranking and error details, then saves each response as Markdown together with the full JSON report under `demo/results/`.

### Dataset plugin

The included dataset plugin appends every successful execution to a JSONL file in the chat fine-tuning format:

```javascript
import { ModelMix } from 'modelmix';
import { dataset } from 'modelmix/plugins/dataset/index.js';

const model = ModelMix.new({ config: { system: 'Extract the city as JSON.' } })
    .gpt6luna()
    .use(dataset({ file: './train.jsonl' }));

await model.addText('I live in Rosario.').json({ city: '' });
```

```json
{"messages":[{"role":"system","content":"Extract the city as JSON. ..."},{"role":"user","content":"I live in Rosario."},{"role":"assistant","content":"{\"city\":\"Rosario\"}"}]}
```

Each line holds the rendered system prompt (including any JSON-mode instructions), the conversation history sent to the model, and the model's raw text response. Consecutive text parts with the same role are joined with a blank line, and thinking parts in earlier assistant turns are omitted. Failed executions write nothing. The file path resolves from `process.cwd()`.

Pass `think: true` to record the model's reasoning, when the provider returns it, in a separate `reasoning_content` field of the final assistant message:

```json
{"role":"assistant","reasoning_content":"The user names a city...","content":"{\"city\":\"Rosario\"}"}
```

Providers that return no reasoning text, or only a signature, produce the message without `reasoning_content`.

The plugin records text-only conversations: images, audio, or tool messages in the history are rejected before the provider is called. When a model uses tools during an execution, only the initial request and the final answer are recorded, without the intermediate tool rounds. Child instances created with `new()` or `context.invoke()` inherit the plugin by default; use the `plugins` policy to exclude `'dataset'`.

### Recursive Language Model plugin

The separately publishable `@modelmix/rlm` workspace package keeps document parsing, planner prompts, and the QuickJS (WebAssembly) sandbox out of the core `modelmix` dependency tree. It requires Node.js 22 or newer, or Bun.

```javascript
const { ModelMix } = require('modelmix');
const { rlm } = require('@modelmix/rlm');

const fast = ModelMix.new().gpt6luna();

const result = await ModelMix.new()
    .gpt6luna()
    .use(rlm({
        maxDepth: 2,
        documents: {
            book: {
                format: 'markdown',
                content: markdownBook
            }
        },
        workers: {
            fast: {
                model: fast,
                intelligence: 2,
                cost: 1,
                speed: 4,
                description: 'Translation, extraction, and simple transformations'
            }
        },
        limits: {
            maxQueryBytes: 64 * 1024,
            sandboxMemoryBytes: 64 * 1024 * 1024,
            maxConcurrentQueries: 4,
            maxCalls: 100,
            maxOutputBytes: 8 * 1024 * 1024,
            maxGeneratedTokens: 100000,
            maxWallTimeMs: 120000
        }
    }))
    .addText('Translate this book to neutral Latin American Spanish.')
    .message();
```

Markdown headings become stable nested sections, lists expose item arrays, and the original source order remains reconstructable. The planner receives only a content-free variable manifest: paths, types, array item counts, serialized UTF-8 byte estimates, string lengths, line and paragraph counts, structural summaries, and partition hints. The document values enter only the isolated sandbox, where generated JavaScript can inspect `variables` and call registered workers through `query()`.

A worker normally supplies `model: anotherModelMixInstance`. To offer the current parent chain under a name, register it with `useParent: true` instead; defining both is rejected.

Planner instructions live in Markdown templates under `plugins/rlm/prompts/`. The plugin supplies manifests and limits through ModelMix `assign()` and loads the system prompt through `systemFile`, so relative includes work and runtime values are rendered exactly once.

## 📚 ModelMix Class Overview

```javascript
new ModelMix(args = { options: {}, config: {} })
```

- **args**: Configuration object with `options` and `config` properties.
  - **options**: This object contains default options that are applied to all models. These options can be overridden when creating a specific model instance. Examples of default options include:
    - `max_tokens`: Sets the maximum number of tokens to generate, e.g., 2000.
    - `temperature`: Controls the randomness of the model's output, e.g., 1.
    - ...(Additional default options can be added as needed)
  - **config**: This object contains configuration settings that control the behavior of the `ModelMix` instance. These settings can also be overridden for specific model instances. Examples of configuration settings include:
    - `system`: Sets the default system message for the model, e.g., "You are an assistant."
    - `max_history`: Limits the number of historical messages to retain, e.g., 1. Claude 5.1 and later bind thinking to earlier turns, so trimming also drops thinking from the retained turns and waits for an open tool loop to finish; use `-1` to keep it. Changing the system prompt or tools mid-conversation, including by mixing `message()` and `json()`, drops earlier thinking too.
    - `max_tool_rounds`: Maximum tool call rounds per request (default `25`, `-1` = unlimited). When the model keeps requesting tools past the limit, the request rejects with `error.code === 'MAX_TOOL_ROUNDS'`.
    - `effort`: Unified reasoning effort (`-1` adaptive, or `0`–`100`). Not a native provider field — use `config.effort` or `.effort(n)`.
    - `roundRobin`: When `true`, rotates through attached models on each request for load balancing. When `false` (default), uses fallback mode where models are tried sequentially only if previous ones fail.
    - `bottleneck`: Configures the rate limiting behavior using Bottleneck. For example:
      - `maxConcurrent`: Maximum number of concurrent requests
      - `minTime`: Minimum time between requests (in ms)
      - `reservoir`: Number of requests allowed in the reservoir period
      - `reservoirRefreshAmount`: How many requests are added when the reservoir refreshes
      - `reservoirRefreshInterval`: Reservoir refresh interval
    - `retry`: Optional intra-model retry policy before fallback:
      - `enabled`: Enables retry behavior (`false` by default)
      - `retries`: Number of retries for retryable failures
      - `baseDelayMs`: Initial backoff delay in milliseconds
      - `maxDelayMs`: Maximum backoff delay in milliseconds
      - `retryableStatusCodes`: HTTP status codes that should trigger retry
    - ...(Additional configuration parameters can be added as needed)

**Methods**

- `attach(modelKey, modelInstance)`: Attaches a model instance to the `ModelMix`.
- `new()`: `static` Creates a new `ModelMix`.
- `new()`: Creates a new `ModelMix` using instance setup.
- `effort(n)`: Sets unified effort (`-1` or `0`–`100`) on `config.effort`.

- `setSystem(text)`: Sets the system prompt.
- `setSystemFromFile(filePath)`: Sets the system prompt from a file.
- `addText(text, config = { role: "user", cache? })`: Adds a text message.
- `addTextFromFile(filePath, config = { role: "user", cache? })`: Adds a text message from a file.
- `addImage(filePath, config = { role: "user", cache? })`: Adds an image message from a file path.
- `addImageFromUrl(url, config = { role: "user", cache? })`: Adds an image message from URL.
- `addAudio(filePath, config = { role: "user" })`: Adds an audio message from a file path.
- `addAudioFromBuffer(buffer, config = { role: "user" })`: Adds an audio message from a Buffer. Google models take any audio format they support as inline data; OpenAI-compatible chat completions (OpenAI `gpt-audio`, OpenRouter) take WAV or MP3 as `input_audio`. The OpenAI Responses API rejects audio input, so attach audio models with `attach('gpt-audio-1.5', new MixOpenAI())`. `node demo/music.js` grades several audio models on music clips.
- `assign(keyValues)`: Assigns EJS data for messages and system prompts.
- `assignKey(key, value)`: Assigns one EJS data value.
- `assignKeyFromFile(key, filePath)`: Renders an EJS file through `include` and assigns its output to one key.
- `message(signal?)`: Sends the message and returns the response.
- `raw(signal?)`: Sends the message and returns the complete response data including:
  - `message`: The text response from the model
  - `think`: Reasoning/thinking content (if available)
  - `toolCalls`: Array of tool calls made by the model (if any)
  - `tokens`: Normalized token counts (`input`, `output`, `thinking`, `total`, `cached`, `cacheWrite`, `cacheWrite5m`, `cacheWrite1h`, `uncachedInput`, `cacheHitRate`), cache economics (`cacheSavings`, `cacheWritePremium`, `breakEvenHits`), plus `cost`, `costBreakdown` (USD), and `speed` (output tokens/sec)
  - `response`: The raw API response
- `ModerationMix` owns moderation-only provider chains. Use `openai()` to attach OpenAI's current `omni-moderation-latest`; `raw()` exposes the results under `moderation` (`flagged`, `categories`, `category_scores`, and `category_applied_input_types`). It uses `/v1/moderations`, rejects generative providers, does not generate text, and does not support streaming. Future moderation providers can be appended as fallbacks.
  ```javascript
  const { ModerationMix } = require('modelmix');

  const { moderation: [profile] } = await ModerationMix.new()
      .openai()
      .addText(username)
      .addImageFromUrl(avatarUrl)
      .raw();

  if (profile.flagged) throw new Error('Profile rejected by moderation');
  ```
- `stream(callback, signal?)`: Sends the message and streams the response, invoking the callback with each streamed part.
- `json(schemaExample, descriptions = {}, options = {}, signal?)`: Forces the model to return a response in a specific JSON format.
  - `schemaExample`: Example of the JSON structure to be returned. Top-level arrays are auto-wrapped for better LLM compatibility.
  - `descriptions`: Descriptions for each field — can be strings or descriptor objects with `{ description, required, enum, default }`.
  - `options`: `{ type: 'json_object', addSchema: true, addExample: false, addNote: false, repair: true }`
  - Returns a Promise that resolves to the structured JSON response
  - Example:
    ```javascript
    const response = await handler.json(
      { time: '24:00:00', message: 'Hello' },
      { time: 'Time in format HH:MM:SS', message: { description: 'Greeting', required: false } }
    );
    ```
- `block({ addText = true })`: Forces the model to return a response in a specific block format.

### MixCustom Class Overview

```javascript
new MixCustom(args = { config: {}, options: {}, headers: {} })
```

- **args**: Configuration object with `config`, `options`, and `headers` properties.
  - **config**:
    - `url`: The endpoint URL to which the model sends requests.
    - `prefix`: An array of strings used as a prefix for requests.
    - ...(Additional configuration parameters can be added as needed)
  - **options**: This object contains default options that are applied to all models. These options can be overridden when creating a specific model instance. Examples of default options include:
    - `max_tokens`: Sets the maximum number of tokens to generate, e.g., 2000.
    - `temperature`: Controls the randomness of the model's output, e.g., 1.
    - `top_p`: Controls the diversity of the output, e.g., 1.
    - ...(Additional default options can be added as needed)
  - **headers**:
    - `authorization`: The authorization header, typically including a Bearer token for API access.
    - `x-api-key`: A custom header for API key if needed.
    - ...(Additional headers can be added as needed)

Subclasses declare provider-level policy with static fields:

- `static apiKeyEnv`: Environment variable that supplies `config.apiKey`. When set, attaching the provider without a key fails with `code: 'MISSING_API_KEY'`, and so does calling `create()` directly.
- `static apiKeyName`: Provider name shown in missing key errors.
- `static family`: Unified effort mapping (`'openai'`, `'anthropic'`, `'google'`, or `null` for none). Subclasses inherit their parent's family.

Override `getReportedCost(response)` to return the cost billed by the provider for a response; ModelMix uses it instead of catalog pricing when it is a non-negative number.

### MixOpenAI Class Overview

```javascript
new MixOpenAI(args = { config: {}, options: {} })
```

- **args**: Configuration object with `config` and `options` properties.
  - **config**: Specific configuration settings for OpenAI, including the `apiKey`.
  - **options**: Default options for OpenAI model instances.

### MixOpenRouter Class Overview

```javascript
new MixOpenRouter(args = { config: {}, options: {} })
```

- **args**: Configuration object with `config` and `options` properties.
  - **config**: Specific configuration settings for OpenRouter, including the `apiKey`.
  - **options**: Default options for OpenRouter model instances.

### MixAnthropic Class Overview

```javascript
new MixAnthropic(args = { config: {}, options: {} })
```

- **args**: Configuration object with `config` and `options` properties.
  - **config**: Specific configuration settings for Anthropic, including the `apiKey`.
  - **options**: Default options for Anthropic model instances.

### MixPerplexity Class Overview

```javascript
new MixPerplexity(args = { config: {}, options: {} })
```

- **args**: Configuration object with `config` and `options` properties.
  - **config**: Specific configuration settings for Perplexity, including the `apiKey`.
  - **options**: Default options for Perplexity model instances.
### MixPerplexity Class Overview

```javascript
new MixGroq(args = { config: {}, options: {} })
```

- **args**: Configuration object with `config` and `options` properties.
  - **config**: Specific configuration settings for Perplexity, including the `apiKey`.
  - **options**: Default options for Perplexity model instances.

### MixOllama Class Overview

```javascript
new MixOllama(args = { config: {}, options: {} })
```

- **args**: Configuration object with `config` and `options` properties.
  - **config**: Specific configuration settings for Ollama.
    - `url`: The endpoint URL to which the model sends requests.
  - **options**: Default options for Ollama model instances.

### MixLMStudio Class Overview

```javascript
new MixLMStudio(args = { config: {}, options: {} })
```

- **args**: Configuration object with `config` and `options` properties.
  - **config**: Specific configuration settings for Ollama.
    - `url`: The endpoint URL to which the model sends requests.
  - **options**: Default options for Ollama model instances.

### MixTogether Class Overview

```javascript
new MixTogether(args = { config: {}, options: {} })
```

- **args**: Configuration object with `config` and `options` properties.
  - **config**: Specific configuration settings for Together AI, including the `apiKey`.
  - **options**: Default options for Together AI model instances.

### MixGoogle Class Overview

```javascript
new MixGoogle(args = { config: {}, options: {} })
```

- **args**: Configuration object with `config` and `options` properties.
  - **config**: Specific configuration settings for Google Gemini, including the `apiKey`.
  - **options**: Default options for Google Gemini model instances.

## 🤝 Contributing

Contributions are welcome! If you find any issues or have suggestions for improvement, please open an issue or submit a pull request on the [GitHub repository](https://github.com/clasen/ModelMix).

## 📄 License

The MIT License (MIT)

Copyright (c) Martin Clasen

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
