const { expect } = require('chai');
const sinon = require('sinon');
const {
    normalizeEffort,
    mapEffort,
    applyUnifiedEffort,
    hasNativeEffort,
    resolveProviderFamily,
    levelFromBands,
    resolveNamedEffort,
    OPENAI_BANDS,
    ANTHROPIC_BANDS,
    GEMINI_BANDS,
} = require('../dist/effort.js');
const {
    ModelMix,
    MixOpenAI,
    MixOpenAIResponses,
    MixAnthropic,
    MixGoogle,
    MixPerplexity,
} = require('../dist/index.js');

describe('Unified effort scale', () => {
    describe('normalizeEffort', () => {
        it('accepts -1 and 0..100 integers', () => {
            expect(normalizeEffort(-1)).to.equal(-1);
            expect(normalizeEffort(0)).to.equal(0);
            expect(normalizeEffort(50)).to.equal(50);
            expect(normalizeEffort(100)).to.equal(100);
        });

        it('rejects invalid values', () => {
            expect(() => normalizeEffort(1.5)).to.throw(/Invalid effort/);
            expect(() => normalizeEffort(101)).to.throw(/Invalid effort/);
            expect(() => normalizeEffort(-2)).to.throw(/Invalid effort/);
            expect(() => normalizeEffort('medium')).to.throw(/Invalid effort/);
            expect(() => normalizeEffort(null)).to.throw(/Invalid effort/);
        });
    });

    describe('band mapping', () => {
        it('maps OpenAI bands', () => {
            expect(levelFromBands(0, OPENAI_BANDS)).to.equal('none');
            expect(levelFromBands(19, OPENAI_BANDS)).to.equal('none');
            expect(levelFromBands(20, OPENAI_BANDS)).to.equal('low');
            expect(levelFromBands(40, OPENAI_BANDS)).to.equal('medium');
            expect(levelFromBands(60, OPENAI_BANDS)).to.equal('high');
            expect(levelFromBands(80, OPENAI_BANDS)).to.equal('xhigh');
            expect(levelFromBands(100, OPENAI_BANDS)).to.equal('xhigh');
        });

        it('maps Anthropic bands', () => {
            expect(levelFromBands(0, ANTHROPIC_BANDS)).to.equal('low');
            expect(levelFromBands(20, ANTHROPIC_BANDS)).to.equal('medium');
            expect(levelFromBands(40, ANTHROPIC_BANDS)).to.equal('high');
            expect(levelFromBands(60, ANTHROPIC_BANDS)).to.equal('xhigh');
            expect(levelFromBands(80, ANTHROPIC_BANDS)).to.equal('max');
        });

        it('maps Gemini bands', () => {
            expect(levelFromBands(0, GEMINI_BANDS)).to.equal('minimal');
            expect(levelFromBands(25, GEMINI_BANDS)).to.equal('low');
            expect(levelFromBands(50, GEMINI_BANDS)).to.equal('medium');
            expect(levelFromBands(75, GEMINI_BANDS)).to.equal('high');
        });
    });

    describe('mapEffort', () => {
        it('maps OpenAI effort to reasoning_effort', () => {
            expect(mapEffort('openai', 10)).to.deep.equal({ reasoning_effort: 'none' });
            expect(mapEffort('openai', 50)).to.deep.equal({ reasoning_effort: 'medium' });
            expect(mapEffort('openai', 90)).to.deep.equal({ reasoning_effort: 'xhigh' });
            expect(mapEffort('openai', 100)).to.deep.equal({ reasoning_effort: 'xhigh' });
        });

        it('clamps GPT-6 Astra effort to its supported range', () => {
            for (const key of ['gpt-6-astra', 'openai/gpt-6-astra']) {
                for (const [effort, level] of [[0, 'low'], [39, 'low'], [40, 'medium'], [60, 'high'], [80, 'xhigh'], [99, 'xhigh'], [100, 'max']]) {
                    expect(mapEffort('openai', effort, key)).to.deep.equal({ reasoning_effort: level });
                }
                expect(mapEffort('openai', -1, key)).to.equal(null);
            }
        });

        it('clamps GPT-6.3 Astra, GPT-6.2 Astra, GPT-6.2 Sol, and GPT-6.1 Sol effort to their supported range', () => {
            for (const key of ['gpt-6.3-astra', 'openai/gpt-6.3-astra', 'gpt-6.2-astra', 'openai/gpt-6.2-astra', 'gpt-6.2-sol', 'openai/gpt-6.2-sol', 'gpt-6.1-sol', 'openai/gpt-6.1-sol']) {
                for (const [effort, level] of [[0, 'low'], [39, 'low'], [40, 'medium'], [60, 'high'], [80, 'xhigh'], [99, 'xhigh'], [100, 'max']]) {
                    expect(mapEffort('openai', effort, key)).to.deep.equal({ reasoning_effort: level });
                }
                expect(mapEffort('openai', -1, key)).to.equal(null);
            }
        });

        it('maps GPT-5.6 maximum unified effort to max', () => {
            expect(mapEffort('openai', 99, 'gpt-5.6-luna')).to.deep.equal({ reasoning_effort: 'xhigh' });
            for (const model of ['gpt-5.6-sol', 'gpt-5.6-terra', 'gpt-5.6-luna']) {
                expect(mapEffort('openai', 100, model)).to.deep.equal({ reasoning_effort: 'max' });
                expect(mapEffort('openai', 100, `openai/${model}`)).to.deep.equal({ reasoning_effort: 'max' });
            }
        });

        it('maps GPT-6.1 Terra, GPT-6 Sol, and Luna effort from none to max', () => {
            for (const model of ['gpt-6.1-terra', 'gpt-6-sol', 'gpt-6-luna']) {
                for (const [effort, level] of [[0, 'none'], [20, 'low'], [40, 'medium'], [60, 'high'], [99, 'xhigh'], [100, 'max']]) {
                    expect(mapEffort('openai', effort, model)).to.deep.equal({ reasoning_effort: level });
                }
                expect(mapEffort('openai', 100, `openai/${model}`)).to.deep.equal({ reasoning_effort: 'max' });
            }
        });

        it('sets OpenAI adaptive only when supported (otherwise no-op)', () => {
            expect(mapEffort('openai', -1)).to.equal(null);
            expect(mapEffort('openai', -1, 'gpt-5.2')).to.equal(null);
        });

        it('clamps OpenAI to model-supported levels', () => {
            expect(mapEffort('openai', 10, 'gpt-5.3-codex')).to.deep.equal({ reasoning_effort: 'low' });
            expect(mapEffort('openai', 10, 'openai/gpt-5.3-codex')).to.deep.equal({ reasoning_effort: 'low' });
            expect(mapEffort('openai', 0, 'openai/gpt-5')).to.deep.equal({ reasoning_effort: 'minimal' });
            expect(mapEffort('openai', 10, 'gpt-oss-120b')).to.deep.equal({ reasoning_effort: 'low' });
        });

        it('clamps Fireworks Qwen 3.8 Max to its supported reasoning levels', () => {
            const key = 'accounts/fireworks/models/qwen3p8-2p4t-a95b';
            expect(mapEffort('openai', 0, key)).to.deep.equal({ reasoning_effort: 'none' });
            expect(mapEffort('openai', 100, key)).to.deep.equal({ reasoning_effort: 'high' });
        });

        it('maps the new GPT OSS providers to low, medium, and high reasoning', () => {
            expect(mapEffort('openai', 0, 'accounts/fireworks/models/gpt-oss-120b')).to.deep.equal({
                reasoning_effort: 'low'
            });
            expect(mapEffort('openai', 50, 'openai/gpt-oss-120b')).to.deep.equal({
                reasoning_effort: 'medium'
            });
            expect(mapEffort('openai', 100, 'accounts/fireworks/models/gpt-oss-120b')).to.deep.equal({
                reasoning_effort: 'high'
            });
        });

        it('maps Kimi K3 and GLM 5.2 to their provider-supported levels', () => {
            expect(mapEffort('openai', 100, 'moonshotai/Kimi-K3')).to.deep.equal({
                reasoning_effort: 'max'
            });
            expect(mapEffort('openai', 0, 'zai-org/GLM-5.2')).to.deep.equal({
                reasoning_effort: 'high'
            });
            expect(mapEffort('openai', 100, 'z-ai/glm-5.2')).to.deep.equal({
                reasoning_effort: 'xhigh'
            });
        });

        it('maps Kimi K3.1 Pro to low, high, and max reasoning', () => {
            for (const key of ['kimi-k3.1-pro', 'kimi-k3.1-pro-highspeed', 'moonshotai/kimi-k3.1-pro']) {
                expect(mapEffort('openai', 0, key)).to.deep.equal({ reasoning_effort: 'low' });
                expect(mapEffort('openai', 60, key)).to.deep.equal({ reasoning_effort: 'high' });
                expect(mapEffort('openai', 100, key)).to.deep.equal({ reasoning_effort: 'max' });
                expect(mapEffort('openai', -1, key)).to.equal(null);
            }
        });

        it('maps Muse Wonder and Muse Ember from minimal to max reasoning', () => {
            for (const key of ['meta/muse-wonder', 'meta/muse-ember', 'meta/muse-ember-1.1']) {
                expect(mapEffort('openai', 0, key)).to.deep.equal({ reasoning_effort: 'minimal' });
                expect(mapEffort('openai', 40, key)).to.deep.equal({ reasoning_effort: 'medium' });
                expect(mapEffort('openai', 80, key)).to.deep.equal({ reasoning_effort: 'xhigh' });
                expect(mapEffort('openai', 100, key)).to.deep.equal({ reasoning_effort: 'max' });
                expect(mapEffort('openai', -1, key)).to.equal(null);
            }
        });

        it('maps Muse Glimmer 30B to provider-supported reasoning levels', () => {
            expect(mapEffort('openai', 0, 'meta-models/Muse-Glimmer-30B')).to.deep.equal({
                reasoning_effort: 'low'
            });
            expect(mapEffort('openai', 100, 'meta-models/Muse-Glimmer-30B')).to.deep.equal({
                reasoning_effort: 'xhigh'
            });
            expect(mapEffort('openai', 100, 'meta/muse-glimmer-30b')).to.deep.equal({
                reasoning_effort: 'high'
            });
        });

        it('maps every Muse Spark variant to supported reasoning levels', () => {
            for (const key of [
                'meta/muse-spark-1.2',
                'meta/muse-spark-1.3'
            ]) {
                expect(mapEffort('openai', 0, key)).to.deep.equal({ reasoning_effort: 'minimal' });
                expect(mapEffort('openai', 20, key)).to.deep.equal({ reasoning_effort: 'low' });
                expect(mapEffort('openai', 40, key)).to.deep.equal({ reasoning_effort: 'medium' });
                expect(mapEffort('openai', 60, key)).to.deep.equal({ reasoning_effort: 'high' });
                expect(mapEffort('openai', 80, key)).to.deep.equal({ reasoning_effort: 'xhigh' });
                expect(mapEffort('openai', -1, key)).to.equal(null);
            }
        });

        it('maps Qwen 3.8 27B to its supported reasoning levels', () => {
            const key = 'qwen/qwen3.8-27b';
            expect(mapEffort('openai', 0, key)).to.deep.equal({ reasoning_effort: 'low' });
            expect(mapEffort('openai', 50, key)).to.deep.equal({ reasoning_effort: 'medium' });
            expect(mapEffort('openai', 100, key)).to.deep.equal({ reasoning_effort: 'xhigh' });
            expect(mapEffort('openai', -1, key)).to.equal(null);
        });

        it('maps Qwen 3.8 Flash to its supported reasoning levels', () => {
            const key = 'qwen/qwen3.8-flash';
            expect(mapEffort('openai', 0, key)).to.deep.equal({ reasoning_effort: 'low' });
            expect(mapEffort('openai', 50, key)).to.deep.equal({ reasoning_effort: 'medium' });
            expect(mapEffort('openai', 100, key)).to.deep.equal({ reasoning_effort: 'xhigh' });
            expect(mapEffort('openai', -1, key)).to.equal(null);
        });

        it('maps Qwen 4 to its supported reasoning levels', () => {
            for (const key of ['accounts/fireworks/models/qwen4-max', 'qwen/qwen4-max', 'qwen/qwen4-35b-a3b']) {
                expect(mapEffort('openai', 0, key)).to.deep.equal({ reasoning_effort: 'none' });
                expect(mapEffort('openai', 20, key)).to.deep.equal({ reasoning_effort: 'low' });
                expect(mapEffort('openai', 60, key)).to.deep.equal({ reasoning_effort: 'high' });
                expect(mapEffort('openai', 100, key)).to.deep.equal({ reasoning_effort: 'xhigh' });
                expect(mapEffort('openai', -1, key)).to.equal(null);
                expect(['low', 'high']).to.include(mapEffort('openai', 50, key).reasoning_effort);
            }
        });

        it('maps GLM 5.4 to mandatory low, high, and max reasoning', () => {
            const key = 'z-ai/glm-5.4';
            expect(mapEffort('openai', 39, key)).to.deep.equal({ reasoning_effort: 'low' });
            expect(mapEffort('openai', 40, key)).to.deep.equal({ reasoning_effort: 'high' });
            expect(mapEffort('openai', 79, key)).to.deep.equal({ reasoning_effort: 'high' });
            expect(mapEffort('openai', 80, key)).to.deep.equal({ reasoning_effort: 'max' });
            expect(mapEffort('openai', -1, key)).to.equal(null);
        });

        it('maps GLM 5.3 to mandatory low, high, and max reasoning', () => {
            const key = 'z-ai/glm-5.3';
            expect(mapEffort('openai', 39, key)).to.deep.equal({ reasoning_effort: 'low' });
            expect(mapEffort('openai', 40, key)).to.deep.equal({ reasoning_effort: 'high' });
            expect(mapEffort('openai', 79, key)).to.deep.equal({ reasoning_effort: 'high' });
            expect(mapEffort('openai', 80, key)).to.deep.equal({ reasoning_effort: 'max' });
            expect(mapEffort('openai', -1, key)).to.equal(null);
        });

        it('maps GLM 5.3 Flash to mandatory low, high, and max reasoning', () => {
            const key = 'z-ai/glm-5.3-flash';
            expect(mapEffort('openai', 39, key)).to.deep.equal({ reasoning_effort: 'low' });
            expect(mapEffort('openai', 40, key)).to.deep.equal({ reasoning_effort: 'high' });
            expect(mapEffort('openai', 79, key)).to.deep.equal({ reasoning_effort: 'high' });
            expect(mapEffort('openai', 80, key)).to.deep.equal({ reasoning_effort: 'max' });
            expect(mapEffort('openai', -1, key)).to.equal(null);
        });

        it('maps Anthropic adaptive models to thinking + output_config.effort', () => {
            expect(mapEffort('anthropic', 10, 'claude-opus-5')).to.deep.equal({
                thinking: { type: 'adaptive', display: 'summarized' },
                output_config: { effort: 'low' }
            });
            expect(mapEffort('anthropic', 50, 'claude-opus-5-5')).to.deep.equal({
                thinking: { type: 'adaptive', display: 'summarized' },
                output_config: { effort: 'high' }
            });
            expect(mapEffort('anthropic', 90, 'claude-fable-5-1')).to.deep.equal({
                thinking: { type: 'adaptive', display: 'summarized' },
                output_config: { effort: 'max' }
            });
            expect(mapEffort('anthropic', 50, 'claude-sonnet-4-6')).to.deep.equal({
                thinking: { type: 'adaptive', display: 'summarized' },
                output_config: { effort: 'high' }
            });
        });

        it('maps OpenRouter Claude Fable 5.2 to Anthropic effort levels', () => {
            const key = 'anthropic/claude-fable-5.2';
            expect(mapEffort('openai', 0, key)).to.deep.equal({ reasoning_effort: 'low' });
            expect(mapEffort('openai', 20, key)).to.deep.equal({ reasoning_effort: 'medium' });
            expect(mapEffort('openai', 60, key)).to.deep.equal({ reasoning_effort: 'xhigh' });
            expect(mapEffort('openai', 80, key)).to.deep.equal({ reasoning_effort: 'max' });
            expect(mapEffort('openai', -1, key)).to.equal(null);
        });

        it('maps OpenRouter Claude Fable 5.1 to Anthropic effort levels', () => {
            const key = 'anthropic/claude-fable-5.1';
            expect(mapEffort('openai', 0, key)).to.deep.equal({ reasoning_effort: 'low' });
            expect(mapEffort('openai', 20, key)).to.deep.equal({ reasoning_effort: 'medium' });
            expect(mapEffort('openai', 40, key)).to.deep.equal({ reasoning_effort: 'high' });
            expect(mapEffort('openai', 60, key)).to.deep.equal({ reasoning_effort: 'xhigh' });
            expect(mapEffort('openai', 80, key)).to.deep.equal({ reasoning_effort: 'max' });
            expect(mapEffort('openai', -1, key)).to.equal(null);
        });

        it('maps Anthropic manual models to thinking.type=enabled + budget_tokens', () => {
            expect(mapEffort('anthropic', 50, 'claude-sonnet-4-5-20250929')).to.deep.equal({
                thinking: { type: 'enabled', budget_tokens: 8192 }
            });
            expect(mapEffort('anthropic', 100, 'claude-haiku-4-5-20251001')).to.deep.equal({
                thinking: { type: 'enabled', budget_tokens: 16384 }
            });
            expect(mapEffort('anthropic', 1, 'claude-sonnet-4-5-20250929')).to.deep.equal({
                thinking: { type: 'enabled', budget_tokens: 1024 }
            });
        });

        it('maps Anthropic effort 0 to disabled thinking where the model accepts it', () => {
            for (const key of ['claude-haiku-5-5', 'claude-opus-5', 'claude-opus-4-8', 'claude-opus-4-7', 'claude-opus-4-6', 'claude-sonnet-5', 'claude-sonnet-4-6']) {
                expect(mapEffort('anthropic', 0, key), key).to.deep.equal({
                    thinking: { type: 'disabled' },
                    output_config: { effort: 'low' }
                });
            }
            expect(mapEffort('anthropic', 0, 'claude-sonnet-4-5-20250929')).to.deep.equal({
                thinking: { type: 'disabled' }
            });
            expect(mapEffort('anthropic', 0, 'claude-haiku-4-5-20251001')).to.deep.equal({
                thinking: { type: 'disabled' }
            });
            expect(mapEffort('anthropic', 1, 'claude-haiku-5-5')).to.deep.equal({
                thinking: { type: 'adaptive', display: 'summarized' },
                output_config: { effort: 'low' }
            });
        });

        it('keeps Anthropic effort 0 adaptive where thinking cannot be disabled', () => {
            for (const key of ['claude-opus-5-6', 'claude-sonnet-5-6', 'claude-opus-5-5', 'claude-sonnet-5-5', 'claude-fable-5-2', 'claude-fable-5']) {
                expect(mapEffort('anthropic', 0, key), key).to.deep.equal({
                    thinking: { type: 'adaptive', display: 'summarized' },
                    output_config: { effort: 'low' }
                });
            }
        });

        it('resolves named Anthropic levels past disabled thinking', () => {
            expect(resolveNamedEffort('anthropic', 'low', 'claude-haiku-5-5')).to.equal(1);
            expect(resolveNamedEffort('anthropic', 'disabled', 'claude-haiku-5-5')).to.equal(0);
            expect(resolveNamedEffort('anthropic', 'low', 'claude-opus-5-5')).to.equal(0);
        });

        it('drops thinking budget and display when effort 0 disables thinking', () => {
            const options = applyUnifiedEffort(
                { thinking: { type: 'enabled', budget_tokens: 2048, display: 'summarized' } },
                { effort: 0 },
                'anthropic',
                'claude-haiku-5-5'
            );
            expect(options.thinking).to.deep.equal({ type: 'disabled' });
            expect(options.output_config).to.deep.equal({ effort: 'low' });
        });

        it('maps Claude Haiku 5.5 to adaptive thinking + output_config.effort', () => {
            expect(mapEffort('anthropic', 50, 'claude-haiku-5-5')).to.deep.equal({
                thinking: { type: 'adaptive', display: 'summarized' },
                output_config: { effort: 'high' }
            });
            expect(resolveNamedEffort('anthropic', 'xhigh', 'claude-haiku-5-5')).to.be.a('number');
        });

        it('maps Anthropic adaptive to thinking.type=adaptive', () => {
            expect(mapEffort('anthropic', -1)).to.deep.equal({ thinking: { type: 'adaptive' } });
        });

        it('maps Gemini 3+ thinkingLevel', () => {
            expect(mapEffort('google', 10, 'gemini-3.6-flash')).to.deep.equal({
                thinkingConfig: { thinkingLevel: 'minimal' }
            });
            expect(mapEffort('google', 80, 'gemini-3.6-flash')).to.deep.equal({
                thinkingConfig: { thinkingLevel: 'high' }
            });
        });

        it('clamps Gemini 3.7 Flash to low, medium, and high', () => {
            expect(mapEffort('google', 0, 'gemini-3.7-flash')).to.deep.equal({
                thinkingConfig: { thinkingLevel: 'low' }
            });
            expect(mapEffort('google', 50, 'gemini-3.7-flash')).to.deep.equal({
                thinkingConfig: { thinkingLevel: 'medium' }
            });
            expect(mapEffort('google', 100, 'gemini-3.7-flash')).to.deep.equal({
                thinkingConfig: { thinkingLevel: 'high' }
            });
            expect(mapEffort('google', -1, 'gemini-3.7-flash')).to.equal(null);
        });

        it('clamps Gemini 3.8 Flash to low, medium, and high', () => {
            expect(mapEffort('google', 0, 'gemini-3.8-flash')).to.deep.equal({
                thinkingConfig: { thinkingLevel: 'low' }
            });
            expect(mapEffort('google', 50, 'gemini-3.8-flash')).to.deep.equal({
                thinkingConfig: { thinkingLevel: 'medium' }
            });
            expect(mapEffort('google', 100, 'gemini-3.8-flash')).to.deep.equal({
                thinkingConfig: { thinkingLevel: 'high' }
            });
            expect(mapEffort('google', -1, 'gemini-3.8-flash')).to.equal(null);
        });

        it('maps Gemini Helium from minimal to xhigh without thinkingBudget', () => {
            for (const [effort, thinkingLevel] of [[0, 'minimal'], [25, 'low'], [50, 'medium'], [99, 'high'], [100, 'xhigh']]) {
                expect(mapEffort('google', effort, 'gemini-helium')).to.deep.equal({
                    thinkingConfig: { thinkingLevel }
                });
            }
            expect(mapEffort('google', -1, 'gemini-helium')).to.equal(null);
        });

        it('reserves maximum effort for Gemini 4 Neon xhigh and supports dynamic thinking', () => {
            for (const [effort, thinkingLevel] of [[0, 'low'], [49, 'low'], [50, 'medium'], [75, 'high'], [99, 'high'], [100, 'xhigh']]) {
                expect(mapEffort('google', effort, 'gemini-4-neon')).to.deep.equal({
                    thinkingConfig: { thinkingLevel }
                });
            }
            expect(mapEffort('google', -1, 'gemini-4-neon')).to.deep.equal({
                thinkingConfig: { thinkingBudget: -1 }
            });
            expect(() => resolveNamedEffort('google', 'minimal', 'gemini-4-neon')).to.throw(/Invalid effort/);
        });

        it('clamps Gemini 4 Argon to low, medium, and high without thinkingBudget', () => {
            expect(mapEffort('google', 0, 'gemini-4-argon')).to.deep.equal({
                thinkingConfig: { thinkingLevel: 'low' }
            });
            expect(mapEffort('google', 50, 'gemini-4-argon')).to.deep.equal({
                thinkingConfig: { thinkingLevel: 'medium' }
            });
            expect(mapEffort('google', 100, 'gemini-4-argon')).to.deep.equal({
                thinkingConfig: { thinkingLevel: 'high' }
            });
            expect(mapEffort('google', -1, 'gemini-4-argon')).to.equal(null);
        });

        it('clamps Gemini 4 Carbon to low, medium, and high with dynamic adaptive thinking', () => {
            expect(mapEffort('google', 0, 'gemini-4-carbon')).to.deep.equal({
                thinkingConfig: { thinkingLevel: 'low' }
            });
            expect(mapEffort('google', 50, 'gemini-4-carbon')).to.deep.equal({
                thinkingConfig: { thinkingLevel: 'medium' }
            });
            expect(mapEffort('google', 100, 'gemini-4-carbon')).to.deep.equal({
                thinkingConfig: { thinkingLevel: 'high' }
            });
            expect(mapEffort('google', -1, 'gemini-4-carbon')).to.deep.equal({
                thinkingConfig: { thinkingBudget: -1 }
            });
        });

        it('clamps Gemini levels for models with fewer steps', () => {
            expect(mapEffort('google', 10, 'gemini-3-pro-preview')).to.deep.equal({
                thinkingConfig: { thinkingLevel: 'low' }
            });
        });

        it('maps Gemini adaptive (-1) to thinkingBudget -1', () => {
            expect(mapEffort('google', -1, 'gemini-3.6-flash')).to.deep.equal({
                thinkingConfig: { thinkingBudget: -1 }
            });
            expect(mapEffort('google', -1, 'gemini-2.5-flash')).to.deep.equal({
                thinkingConfig: { thinkingBudget: -1 }
            });
        });

        it('maps Gemini 2.5 to thinkingBudget', () => {
            expect(mapEffort('google', 0, 'gemini-2.5-flash')).to.deep.equal({
                thinkingConfig: { thinkingBudget: 0 }
            });
            expect(mapEffort('google', 100, 'gemini-2.5-flash')).to.deep.equal({
                thinkingConfig: { thinkingBudget: 24576 }
            });
            expect(mapEffort('google', 50, 'gemini-2.5-pro')).to.deep.equal({
                thinkingConfig: { thinkingBudget: 16384 }
            });
        });

        it('maps DeepSeek V4 effort to thinking + reasoning_effort', () => {
            const key = 'accounts/fireworks/models/deepseek-v4-flash';
            expect(mapEffort('openai', 0, key)).to.deep.equal({
                thinking: { type: 'disabled' }
            });
            expect(mapEffort('openai', 30, key)).to.deep.equal({
                reasoning_effort: 'low',
                thinking: { type: 'enabled' }
            });
            expect(mapEffort('openai', 50, key)).to.deep.equal({
                reasoning_effort: 'high',
                thinking: { type: 'enabled' }
            });
            expect(mapEffort('openai', 100, 'deepseek-ai/DeepSeek-V4-Pro')).to.deep.equal({
                reasoning_effort: 'max',
                thinking: { type: 'enabled' }
            });
            expect(mapEffort('openai', 100, 'accounts/fireworks/models/deepseek-v4-pro-0813')).to.deep.equal({
                reasoning_effort: 'max',
                thinking: { type: 'enabled' }
            });
            // No adaptive control on DeepSeek → no-op
            expect(mapEffort('openai', -1, 'deepseek/deepseek-v4-flash')).to.equal(null);
        });

        it('maps MiniMax thinking adaptive/disabled', () => {
            expect(mapEffort('openai', -1, 'MiniMax-M3')).to.deep.equal({
                thinking: { type: 'adaptive' }
            });
            expect(mapEffort('openai', 0, 'minimax/minimax-m3')).to.deep.equal({
                thinking: { type: 'disabled' }
            });
            expect(mapEffort('openai', 50, 'MiniMaxAI/MiniMax-M3')).to.deep.equal({
                thinking: { type: 'adaptive' }
            });
        });

        it('maps MiniMax M4 to reasoning_effort on every route', () => {
            for (const key of ['MiniMax-M4', 'minimax/minimax-m4', 'accounts/fireworks/models/minimax-m4']) {
                for (const [effort, level] of [[0, 'low'], [30, 'medium'], [50, 'high'], [70, 'xhigh'], [100, 'max']]) {
                    expect(mapEffort('openai', effort, key), `${key}@${effort}`).to.deep.equal({ reasoning_effort: level });
                }
                expect(mapEffort('openai', -1, key), key).to.equal(null);
            }
        });

        it('maps MiniMax M3.1 Flash Preview to reasoning_effort without thinking', () => {
            const key = 'MiniMax-M3.1-Flash-Preview';
            for (const [effort, level] of [[0, 'low'], [30, 'medium'], [50, 'high'], [70, 'xhigh'], [100, 'max']]) {
                expect(mapEffort('openai', effort, key), String(effort)).to.deep.equal({ reasoning_effort: level });
            }
            // Reasoning is always on and there is no adaptive control → no-op
            expect(mapEffort('openai', -1, key)).to.equal(null);
        });

        it('returns null for unsupported families', () => {
            expect(mapEffort(null, 50)).to.equal(null);
        });
    });

    describe('applyUnifiedEffort / native wins', () => {
        it('applies OpenAI mapping when native absent', () => {
            const options = {};
            applyUnifiedEffort(options, { effort: 50 }, 'openai', 'gpt-5.2');
            expect(options.reasoning_effort).to.equal('medium');
        });

        it('applies MiniMax adaptive from config.effort -1', () => {
            const options = {};
            applyUnifiedEffort(options, { effort: -1 }, 'openai', 'MiniMax-M3');
            expect(options.thinking).to.deep.equal({ type: 'adaptive' });
        });

        it('keeps native thinking from overriding MiniMax M3.1 Flash Preview effort', () => {
            const options = { thinking: { type: 'adaptive' } };
            applyUnifiedEffort(options, { effort: 100 }, 'openai', 'MiniMax-M3.1-Flash-Preview');
            expect(options.reasoning_effort).to.equal('max');
        });

        it('applies DeepSeek mapping on Fireworks model key', () => {
            const options = {};
            applyUnifiedEffort(
                options,
                { effort: 100 },
                'openai',
                'accounts/fireworks/models/deepseek-v4-flash'
            );
            expect(options.reasoning_effort).to.equal('max');
            expect(options.thinking).to.deep.equal({ type: 'enabled' });
        });

        it('applies DeepSeek disabled thinking without reasoning_effort', () => {
            const options = {};
            applyUnifiedEffort(
                options,
                { effort: 10 },
                'openai',
                'deepseek/deepseek-v4-flash'
            );
            expect(options.thinking).to.deep.equal({ type: 'disabled' });
            expect(options.reasoning_effort).to.equal(undefined);
        });

        it('skips DeepSeek mapping when thinking is already set', () => {
            const options = { thinking: { type: 'disabled' } };
            applyUnifiedEffort(
                options,
                { effort: 100 },
                'openai',
                'accounts/fireworks/models/deepseek-v4-flash'
            );
            expect(options.thinking).to.deep.equal({ type: 'disabled' });
            expect(options.reasoning_effort).to.equal(undefined);
        });

        it('skips OpenAI mapping when reasoning_effort is set', () => {
            const options = { reasoning_effort: 'none' };
            applyUnifiedEffort(options, { effort: 90 }, 'openai', 'gpt-5.2');
            expect(options.reasoning_effort).to.equal('none');
        });

        it('applies Anthropic mapping when native absent', () => {
            const options = {};
            applyUnifiedEffort(options, { effort: 90 }, 'anthropic', 'claude-opus-5');
            expect(options.output_config).to.deep.equal({ effort: 'max' });
            expect(options.thinking).to.deep.equal({ type: 'adaptive', display: 'summarized' });
        });

        it('applies Anthropic manual thinking for Sonnet 4.5', () => {
            const options = {};
            applyUnifiedEffort(options, { effort: 50 }, 'anthropic', 'claude-sonnet-4-5-20250929');
            expect(options.thinking).to.deep.equal({ type: 'enabled', budget_tokens: 8192 });
            expect(options.output_config).to.equal(undefined);
        });

        it('skips Anthropic mapping when output_config.effort is set', () => {
            const options = { output_config: { effort: 'low', format: { type: 'json_schema' } } };
            applyUnifiedEffort(options, { effort: 90 }, 'anthropic', 'claude-opus-5');
            expect(options.output_config.effort).to.equal('low');
            expect(options.output_config.format).to.deep.equal({ type: 'json_schema' });
        });

        it('merges Anthropic adaptive without wiping display, drops budget_tokens', () => {
            const options = {
                thinking: { type: 'enabled', budget_tokens: 1638, display: 'summarized' }
            };
            applyUnifiedEffort(options, { effort: -1 }, 'anthropic', 'claude-sonnet-4-6');
            expect(options.thinking).to.deep.equal({ type: 'adaptive', display: 'summarized' });
        });

        it('skips Google mapping when thinkingConfig is set', () => {
            const options = { thinkingConfig: { thinkingLevel: 'low' } };
            applyUnifiedEffort(options, { effort: 90 }, 'google', 'gemini-3.6-flash');
            expect(options.thinkingConfig.thinkingLevel).to.equal('low');
        });

        it('does nothing when config.effort is undefined', () => {
            const options = {};
            applyUnifiedEffort(options, {}, 'openai', 'gpt-5.2');
            expect(options).to.deep.equal({});
        });

        it('hasNativeEffort detects provider fields', () => {
            expect(hasNativeEffort('openai', { reasoning_effort: 'high' })).to.equal(true);
            expect(hasNativeEffort('openai', {})).to.equal(false);
            expect(hasNativeEffort('anthropic', { output_config: { effort: 'max' } })).to.equal(true);
            expect(hasNativeEffort('google', { thinkingBudget: 1024 })).to.equal(true);
        });
    });

    describe('resolveProviderFamily', () => {
        it('resolves known providers', () => {
            expect(resolveProviderFamily(new MixOpenAI())).to.equal('openai');
            expect(resolveProviderFamily(new MixOpenAIResponses())).to.equal('openai');
            expect(resolveProviderFamily(new MixAnthropic())).to.equal('anthropic');
            expect(resolveProviderFamily(new MixGoogle())).to.equal('google');
            expect(resolveProviderFamily(new MixPerplexity())).to.equal(null);
        });
    });

    describe('ModelMix API surface', () => {
        it('accepts config.effort', () => {
            const model = ModelMix.new({ config: { effort: 25 } });
            expect(model.config.effort).to.equal(25);
        });

        it('accepts config.effort on model shorthand', () => {
            const model = ModelMix.new().deepseekV4Flash({ config: { effort: 100 } });
            expect(model.models[0].provider.config.effort).to.equal(100);
        });

        it('supports fluent .effort()', () => {
            const model = ModelMix.new().effort(-1);
            expect(model.config.effort).to.equal(-1);
        });

        it('lets .new({ config: { effort } }) override inherited config.effort', () => {
            const base = ModelMix.new({ config: { effort: 20 } });
            const child = base.new({ config: { effort: 80 } });
            expect(child.config.effort).to.equal(80);
            expect(base.config.effort).to.equal(20);
        });

        it('rejects invalid fluent effort', () => {
            expect(() => ModelMix.new().effort(150)).to.throw(/Invalid effort/);
        });
    });

    describe('debug logging', () => {
        afterEach(() => {
            sinon.restore();
        });

        it('includes the unified effort in the model header', async () => {
            const provider = new MixOpenAIResponses();
            sinon.stub(provider, 'create').resolves({ message: 'ok', toolCalls: [] });
            const log = sinon.spy(console, 'log');
            const model = ModelMix.new({ config: { debug: 1, effort: 60 } })
                .attach('gpt-5.6-luna', provider)
                .addText('Hello');

            await model.message();

            expect(log.calledWithMatch(/→ \[openairesponses:gpt-5\.6-luna@60\] #1/)).to.equal(true);
        });
    });

    describe('provider request wiring', () => {
        it('OpenAI Responses request uses mapped reasoning_effort', () => {
            const options = { model: 'gpt-5.2', messages: [] };
            applyUnifiedEffort(options, { effort: 15 }, 'openai', 'gpt-5.2');
            const request = MixOpenAIResponses.buildResponsesRequest(options, {});
            expect(request.reasoning).to.deep.equal({ effort: 'none' });
        });

        it('GPT-5.6 Luna .effort(100) sends max reasoning effort', () => {
            const model = ModelMix.new().effort(100).gpt56luna();
            const options = { model: 'gpt-5.6-luna', messages: [] };
            applyUnifiedEffort(options, model.config, 'openai', 'gpt-5.6-luna');
            const request = MixOpenAIResponses.buildResponsesRequest(options, {});
            expect(request.reasoning).to.deep.equal({ effort: 'max' });
        });

        it('Anthropic config.effort maps through .effort().opus50()', () => {
            const model = ModelMix.new().effort(100).opus50();
            expect(model.config.effort).to.equal(100);

            const options = {
                ...model.models[0].provider.options,
                model: 'claude-opus-5'
            };
            applyUnifiedEffort(options, model.config, 'anthropic', 'claude-opus-5');
            expect(options.output_config.effort).to.equal('max');
            expect(options.thinking).to.deep.equal({ type: 'adaptive', display: 'summarized' });
        });

        it('Anthropic .effort(50).haiku45() maps to manual budget_tokens', () => {
            const model = ModelMix.new().effort(50).haiku45();
            expect(model.config.effort).to.equal(50);

            const options = {
                ...model.models[0].provider.options,
                model: 'claude-haiku-4-5-20251001'
            };
            applyUnifiedEffort(options, model.config, 'anthropic', 'claude-haiku-4-5-20251001');
            expect(options.thinking).to.deep.equal({ type: 'enabled', budget_tokens: 8192 });
        });

        it('MixGoogle generationConfig includes thinkingConfig from options', async () => {
            const google = new MixGoogle({ config: { apiKey: 'test-key' } });
            let capturedBody;
            const originalFetch = global.fetch;
            const responseBody = JSON.stringify({
                candidates: [{ content: { parts: [{ text: 'ok' }] } }],
                usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 1 }
            });
            global.fetch = async (url, init) => {
                capturedBody = JSON.parse(init.body);
                return {
                    ok: true,
                    status: 200,
                    headers: new Headers({ 'content-type': 'application/json' }),
                    text: async () => responseBody,
                    json: async () => JSON.parse(responseBody)
                };
            };

            try {
                await google.create({
                    config: { system: 'sys' },
                    options: {
                        model: 'gemini-3.7-flash',
                        max_tokens: 100,
                        messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }],
                        thinkingConfig: { thinkingLevel: 'low' }
                    }
                });
            } finally {
                global.fetch = originalFetch;
            }

            expect(capturedBody.generationConfig.thinkingConfig).to.deep.equal({
                thinkingLevel: 'low'
            });
        });
    });

    describe('resolveNamedEffort', () => {
        it('resolves exact names using each provider mapping', () => {
            for (const [family, key, name, expected] of [
                ['openai', 'gpt-6-luna', 'high', { reasoning_effort: 'high' }],
                ['openai', 'gpt-6-luna', 'max', { reasoning_effort: 'max' }],
                ['openai', 'gpt-6-luna', 'none', { reasoning_effort: 'none' }],
                ['anthropic', 'claude-opus-5-5', 'high', {
                    thinking: { type: 'adaptive', display: 'summarized' }, output_config: { effort: 'high' }
                }],
                ['google', 'gemini-3.8-flash', 'high', { thinkingConfig: { thinkingLevel: 'high' } }],
                ['openai', 'deepseek-flash', 'max', { reasoning_effort: 'max', thinking: { type: 'enabled' } }],
                ['openai', 'deepseek-flash', 'disabled', { thinking: { type: 'disabled' } }],
                ['openai', 'MiniMax-M3', 'disabled', { thinking: { type: 'disabled' } }]
            ]) {
                const effort = resolveNamedEffort(family, name, key);
                expect(mapEffort(family, effort, key)).to.deep.equal(expected);
            }
        });

        it('resolves adaptive only where the model exposes it', () => {
            for (const [family, key] of [
                ['anthropic', 'claude-opus-5-5'], ['google', 'gemini-2.5-flash'], ['openai', 'MiniMax-M3']
            ]) {
                expect(resolveNamedEffort(family, 'adaptive', key)).to.equal(-1);
                expect(mapEffort(family, -1, key)).not.to.equal(null);
            }
        });

        it('rejects unavailable exact names and numeric-budget models without approximating', () => {
            for (const [family, key, name] of [
                ['openai', 'gpt-6-luna', 'minimal'], ['google', 'gemini-3.8-flash', 'minimal'],
                ['google', 'gemini-3.8-flash', 'xhigh'], ['google', 'gemini-3.8-flash', 'adaptive'],
                ['openai', 'deepseek-flash', 'adaptive'], ['google', 'gemini-2.5-flash', 'high'],
                ['anthropic', 'claude-haiku-4-5', 'high'], [null, 'sonar-pro', 'high'],
                ['openai', 'gpt-6-luna', 50]
            ]) {
                expect(() => resolveNamedEffort(family, name, key)).to.throw(`Invalid effort ${JSON.stringify(name)} for model "${key}"`);
            }
        });
    });
});
