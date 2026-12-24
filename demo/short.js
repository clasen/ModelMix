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
    .grok46() // (fallback 5) Grok grok-4.6
    .qwen35397b() // (fallback 6) OpenRouter qwen/qwen3.5-397b-a17b
    .qwen3827b() // (fallback 7) OpenRouter qwen/qwen3.8-27b
    .qwen38flash() // (fallback 8) OpenRouter qwen/qwen3.8-flash
    .GLM53() // (fallback 9) OpenRouter z-ai/glm-5.3
    .GLM53Flash() // (fallback 10) OpenRouter z-ai/glm-5.3-flash
    .museGlimmer30b() // (fallback 11) OpenRouter meta/muse-glimmer-30b
    .museSpark13() // (fallback 12) OpenRouter meta/muse-spark-1.3
    .museSpark12() // (fallback 13) OpenRouter meta/muse-spark-1.2
    .chain('gpt6astra@high') // (fallback 14) OpenAI gpt-6-astra, high reasoning effort
    .deepseekV41Flash({ mix: { deepseek: true, fireworks: true, openrouter: true } }) // (fallback 15 + provider fallback) DeepSeek/Fireworks/OpenRouter V4.1 Flash
    .deepseekPro() // (fallback 16) OpenRouter deepseek/deepseek-v4-pro-0813
    .museWonder10() // (fallback 17) OpenRouter meta/muse-wonder
    .kimiK31Pro({ mix: { openrouter: true } }) // (fallback 18 + provider fallback) Moonshot/OpenRouter Kimi K3.1 Pro
    .museEmber10() // (fallback 19) OpenRouter meta/muse-ember
    .gemini4carbon() // (fallback 20) Google gemini-4-carbon
    .mimo26flash() // (fallback 21) OpenRouter xiaomi/mimo-v2.6-flash
    .ergo10() // (fallback 22) OpenRouter amazon/ergo-1.0
    .GLM54() // (fallback 23) OpenRouter z-ai/glm-5.4
    .opus56() // (fallback 24) Anthropic claude-opus-5-6
    .sonnet56() // (fallback 25) Anthropic claude-sonnet-5-6
    .geminiHelium() // (fallback 26) Google gemini-helium
    .minimaxM4() // (fallback 27) MiniMax MiniMax-M4
    .museEmber11() // (fallback 28) OpenRouter meta/muse-ember-1.1
    .addText("What's your name?");

console.log(await mmix.message());
