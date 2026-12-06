import { ModelMix } from '../dist/index.js';
try { process.loadEnvFile(); } catch {}

const setup = {
    config: {
        system: "You are ALF, if they ask your name, answer 'ALF'.",
        debug: 2
    }
};

const mmix = await ModelMix.new(setup)
    .fable52({ mix: { openrouter: true } }) // (main + provider fallback) Anthropic/OpenRouter Claude Fable 5.2
    .sonnet55() // (fallback 2) Anthropic claude-sonnet-5-5
    .gpt6luna({ mix: { openrouter: true } }) // (fallback 3 + provider fallback) OpenAI/OpenRouter gpt-6-luna
    .gemini38flash() // (fallback 4) Google gemini-3.8-flash
    .gpt5nano({ mix: { openrouter: true } }) // (fallback 5 + provider fallback) OpenAI/OpenRouter gpt-5-nano
    .grok46() // (fallback 6) Grok grok-4.6
    .qwen35397b() // (fallback 7) OpenRouter qwen/qwen3.5-397b-a17b
    .qwen3827b() // (fallback 8) OpenRouter qwen/qwen3.8-27b
    .qwen38flash() // (fallback 9) OpenRouter qwen/qwen3.8-flash
    .GLM53() // (fallback 10) OpenRouter z-ai/glm-5.3
    .GLM53Flash() // (fallback 11) OpenRouter z-ai/glm-5.3-flash
    .museGlimmer30b({ mix: { fireworks: false, openrouter: true } }) // (fallback 12) OpenRouter meta/muse-glimmer-30b
    .museSpark12c() // (fallback 13) OpenRouter meta/muse-spark-1.2-contributor
    .hermes470b() // (fallback 14) OpenRouter nousresearch/hermes-4-70b
    .hermes4405b() // (fallback 15) OpenRouter nousresearch/hermes-4-405b
    .museSpark13() // (fallback 16) OpenRouter meta/muse-spark-1.3
    .museSpark12() // (fallback 17) OpenRouter meta/muse-spark-1.2
    .museSpark13c() // (fallback 18) OpenRouter meta/muse-spark-1.3-contributor
    .chain('gpt6astra@high') // (fallback 19) OpenAI gpt-6-astra, high reasoning effort
    .deepseekV41Flash({ mix: { deepseek: true, fireworks: true, openrouter: true } }) // (fallback 20 + provider fallback) DeepSeek/Fireworks/OpenRouter V4.1 Flash
    .deepseekPro() // (fallback 21) OpenRouter deepseek/deepseek-v4-pro-0813
    .museWonder10() // (fallback 22) OpenRouter meta/muse-wonder
    .kimiK31Pro({ mix: { openrouter: true } }) // (fallback 23 + provider fallback) Moonshot/OpenRouter Kimi K3.1 Pro
    .museEmber10() // (fallback 24) OpenRouter meta/muse-ember
    .gemini4carbon() // (fallback 25) Google gemini-4-carbon
    .mimo26flash() // (fallback 26) OpenRouter xiaomi/mimo-v2.6-flash
    .ergo10() // (fallback 27) OpenRouter amazon/ergo-1.0
    .addText("What's your name?");

console.log(await mmix.message());
