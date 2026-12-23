const { expect } = require('chai');
const sinon = require('sinon');
const nock = require('nock');
const { EventEmitter } = require('events');
const { Readable } = require('stream');
const {
    MixCustom,
    MixGoogle,
    MixLMStudio,
    MixOllama,
    MixOpenAI,
    MixOpenAIResponses,
    MixOpenAIWebSocket,
    MixOpenRouter,
    ModelMix
} = require('../dist/index.js');

describe('Provider Fallback Chain Tests', () => {
    describe('Provider response regressions', () => {
        it('round-trips native Ollama messages with system text and image parts', async () => {
            const fetch = sinon.stub(global, 'fetch').resolves(Response.json({
                message: { role: 'assistant', content: 'Hello' }, done: true
            }));
            const result = await ModelMix.new().attach('local', new MixOllama())
                .setSystem('Be brief').addText('Describe').addImageFromUrl('data:image/png;base64,YWJj').raw();

            const { messages } = JSON.parse(fetch.firstCall.args[1].body);
            expect(messages[0]).to.include({ role: 'system', content: 'Be brief' });
            expect(messages[1]).to.deep.equal({ role: 'user', content: 'Describe', images: ['YWJj'] });
            expect(result.message).to.equal('Hello');
            expect(result.response.done).to.equal(true);
        });

        for (const Provider of [MixCustom, MixLMStudio]) {
            it(`reads text and thinking from multipart ${Provider.name} replies`, () => {
                const content = [
                    { type: 'text', text: '<think>plan</think>Hello ' },
                    { type: 'text', text: 'world' }
                ];
                const result = new Provider().processResponse({ data: { choices: [{ message: { content } }] } });
                expect(result).to.include({ message: 'Hello world', think: 'plan' });
            });
        }

        for (const [Provider, empty] of [
            [MixGoogle, { candidates: [] }],
            [MixOpenAIResponses, { status: 'completed', output: [] }]
        ]) {
            it(`falls back after an empty ${Provider.name} response`, async () => {
                const fetch = sinon.stub(global, 'fetch');
                fetch.onFirstCall().resolves(Response.json(empty));
                fetch.onSecondCall().resolves(Response.json({ choices: [{ message: { content: 'backup' } }] }));
                const model = ModelMix.new().attach('first', new Provider()).lmstudio('backup').addText('Hi');
                expect(await model.message()).to.equal('backup');
                expect(fetch.callCount).to.equal(2);
            });
        }

        it('rejects streamed tool calls cut off by the output limit', async () => {
            const call = { index: 0, id: 'a', type: 'function', function: { name: 'run', arguments: '{}' } };
            const events = [
                { delta: { tool_calls: [call] } },
                { delta: {}, finish_reason: 'length' }
            ];
            const data = Readable.from(events.map(choice => 'data: ' + JSON.stringify({ choices: [choice] }) + '\n\n'));
            const failure = await new MixCustom().processStream({ data }).then(() => null, error => error);
            expect(failure).to.include({ statusCode: 502 });
        });

        it('executes interleaved streamed tool calls and resumes with their matching IDs', async () => {
            const stream = (deltas, finish) => {
                const events = deltas.map(delta => ({ delta }));
                events.push({ delta: {}, finish_reason: finish });
                return new Response(events.map(event => 'data: ' + JSON.stringify({ choices: [event] }) + '\n\n').join('') + 'data: [DONE]\n\n');
            };
            const fetch = sinon.stub(global, 'fetch');
            fetch.onFirstCall().resolves(stream([
                { tool_calls: [
                    { index: 0, id: 'a', type: 'function', function: { name: 'double', arguments: '{"n":' } },
                    { index: 1, id: 'b', type: 'function', function: { name: 'double', arguments: '{"n":' } }
                ] },
                { tool_calls: [{ index: 1, function: { arguments: '9}' } }] },
                { tool_calls: [{ index: 0, function: { arguments: '4}' } }] }
            ], 'tool_calls'));
            fetch.onSecondCall().resolves(stream([{ content: 'Done' }], 'stop'));
            const model = ModelMix.new({ config: { bottleneck: { minTime: 0 } } }).lmstudio()
                .addTool({ name: 'double', description: 'Double', inputSchema: { type: 'object' } }, ({ n }) => n * 2)
                .addText('Double both numbers');
            const text = [];
            const result = await model.stream(({ delta }) => text.push(delta));

            expect(result.message).to.equal('Done');
            expect(text.join('')).to.equal('Done');
            const { messages } = JSON.parse(fetch.secondCall.args[1].body);
            expect(messages.slice(-2).map(m => [m.tool_call_id, m.content])).to.deep.equal([['a', '8'], ['b', '18']]);
        });
    });

    describe('Interrupted provider responses', () => {
        it('preserves plain text HTTP error details', async () => {
            sinon.stub(global, 'fetch').resolves(new Response('Busy', { status: 503 }));
            const provider = new MixCustom({ config: { url: 'https://example.test' } });
            const failure = await provider.create().then(() => null, error => error);
            expect(failure).to.include({ statusCode: 503, details: 'Busy' });
        });

        it('decodes UTF-8 characters split across stream chunks', async () => {
            const event = Buffer.from('data: {"choices":[{"delta":{"content":"mañana"},"finish_reason":"stop"}]}\n\n');
            const split = event.indexOf('ñ') + 1;
            const data = Readable.from([event.subarray(0, split), event.subarray(split)]);
            const deltas = [];
            const result = await new MixCustom().processStream({ data }, ({ delta }) => deltas.push(delta));
            expect(deltas.join('')).to.equal('mañana');
            expect(result.message).to.equal('mañana');
        });

        const timeout = {
            id: 'generation-timeout',
            provider: 'Novita',
            error: { code: 504, message: 'Upstream idle timeout exceeded', metadata: { error_type: 'timeout' } },
            choices: [{ finish_reason: 'error', message: { content: '' } }]
        };

        it('rejects HTTP 200 error bodies with their status and generation details', async () => {
            sinon.stub(global, 'fetch').resolves(new Response(JSON.stringify(timeout), { status: 200 }));
            const model = ModelMix.new().deepseekV41Flash().addText('test');
            let failure;
            try { await model.raw(); } catch (error) { failure = error; }
            expect(failure).to.include({ statusCode: 504, message: timeout.error.message });
            expect(failure.details).to.include({ id: timeout.id, provider: 'Novita' });
            expect(failure.details.error.metadata.error_type).to.equal('timeout');
        });

        it('retries HTTP 200 provider errors only under the configured policy', async () => {
            const fetch = sinon.stub(global, 'fetch');
            fetch.onFirstCall().resolves(new Response(JSON.stringify(timeout)));
            fetch.onSecondCall().resolves(new Response(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: 'recovered' } }] })));
            const model = ModelMix.new({ config: { retry: { enabled: true, retries: 1, baseDelayMs: 0, maxDelayMs: 0 } } }).deepseekV41Flash().addText('test');
            expect((await model.raw()).message).to.equal('recovered');
            expect(fetch.callCount).to.equal(2);
        });

        it('falls back when a provider returns only reasoning without completing', async () => {
            const fetch = sinon.stub(global, 'fetch');
            fetch.onFirstCall().resolves(new Response(JSON.stringify({ choices: [{ finish_reason: null, message: { content: '', reasoning: 'partial' } }] })));
            fetch.onSecondCall().resolves(new Response(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: 'fallback' } }] })));
            const model = ModelMix.new().deepseekV41Flash().attach('gpt-5.4-mini', new MixOpenAI()).addText('test');
            expect((await model.raw()).message).to.equal('fallback');
            expect(fetch.callCount).to.equal(2);
        });

        it('rejects a streaming timeout instead of returning partial output', async () => {
            const chunks = [
                { choices: [{ delta: { content: 'partial' } }] },
                timeout
            ];
            sinon.stub(global, 'fetch').resolves(new Response(chunks.map(chunk => `data: ${JSON.stringify(chunk)}\n\n`).join(''), { headers: { 'content-type': 'text/event-stream' } }));
            const model = ModelMix.new().deepseekV41Flash().addText('test');
            let failure;
            try { await model.stream(() => {}); } catch (error) { failure = error; }
            expect(failure).to.include({ statusCode: 504, message: timeout.error.message });
        });

        it('rejects an abruptly ended stream even after some text arrived', async () => {
            sinon.stub(global, 'fetch').resolves(new Response('data: {"choices":[{"delta":{"content":"partial"},"finish_reason":null}]}\n\n'));
            let failure;
            try { await ModelMix.new().deepseekV41Flash().addText('test').stream(() => {}); } catch (error) { failure = error; }
            expect(failure).to.include({ statusCode: 502 });
            expect(failure.message).to.include('without completing');
        });
    });
    
    // Setup test hooks
    if (global.setupTestHooks) {
        global.setupTestHooks();
    }

    afterEach(() => {
        nock.cleanAll();
        sinon.restore();
    });

    describe('Basic Fallback Chain', () => {
        let model;

        beforeEach(() => {
            model = ModelMix.new({
                config: { debug: false }
            });
        });

        it('should attach chain shortcuts from arguments with optional per-model effort', () => {
            model.chain('sonnet5', 'gpt56luna@20', 'gemini38flash@-1');

            expect(model.models.map(({ key }) => key)).to.deep.equal([
                'claude-sonnet-5',
                'gpt-5.6-luna',
                'gemini-3.8-flash'
            ]);
            expect(model.models[0].provider.config).to.not.have.property('effort');
            expect(model.models[1].provider.config.effort).to.equal(20);
            expect(model.models[2].provider.config.effort).to.equal(-1);
        });

        it('should keep the chain default effort when an entry omits it', () => {
            model.effort(60).chain('gpt56luna', 'sonnet5@20');

            expect(model.config.effort).to.equal(60);
            expect(model.models[0].provider.config).to.not.have.property('effort');
            expect(model.models[1].provider.config.effort).to.equal(20);
        });

        it('should send a named chain level to the official endpoint and its fallback', async () => {
            model = ModelMix.new({ mix: { openrouter: true }, config: { bottleneck: { minTime: 0 } } })
                .chain('gpt6luna@high').addText('Hello');
            const official = nock('https://api.openai.com')
                .post('/v1/responses', body => {
                    expect(body.reasoning).to.deep.equal({ effort: 'high' });
                    return true;
                })
                .reply(503, { error: 'Service unavailable' });
            const fallback = nock('https://openrouter.ai')
                .post('/api/v1/chat/completions', body => {
                    expect(body.model).to.equal('openai/gpt-6-luna');
                    expect(body.reasoning_effort).to.equal('high');
                    return true;
                })
                .reply(200, { choices: [{ message: { role: 'assistant', content: 'Hello' } }] });
            expect(await model.message()).to.equal('Hello');
            expect(official.isDone()).to.equal(true);
            expect(fallback.isDone()).to.equal(true);
        });

        it('should register every supported OpenAI text shortcut with its OpenRouter fallback', () => {
            expect(ModelMix.new().mix.openrouter).to.equal(false);
            const shortcuts = [
                ['gpt63astra', 'gpt-6.3-astra', 'openai/gpt-6.3-astra', MixOpenAIResponses],
                ['gpt62astra', 'gpt-6.2-astra', 'openai/gpt-6.2-astra', MixOpenAIResponses],
                ['gpt62sol', 'gpt-6.2-sol', 'openai/gpt-6.2-sol', MixOpenAIResponses],
                ['gpt6astra', 'gpt-6-astra', 'openai/gpt-6-astra', MixOpenAIResponses],
                ['gpt61sol', 'gpt-6.1-sol', 'openai/gpt-6.1-sol', MixOpenAIResponses],
                ['gpt61terra', 'gpt-6.1-terra', 'openai/gpt-6.1-terra', MixOpenAIResponses],
                ['gpt6sol', 'gpt-6-sol', 'openai/gpt-6-sol', MixOpenAIResponses],
                ['gpt6luna', 'gpt-6-luna', 'openai/gpt-6-luna', MixOpenAIResponses],
                ['gpt52', 'gpt-5.2', 'openai/gpt-5.2', MixOpenAIResponses],
                ['gpt54', 'gpt-5.4', 'openai/gpt-5.4', MixOpenAIResponses],
                ['gpt54mini', 'gpt-5.4-mini', 'openai/gpt-5.4-mini', MixOpenAIResponses],
                ['gpt54nano', 'gpt-5.4-nano', 'openai/gpt-5.4-nano', MixOpenAIResponses],
                ['gpt54pro', 'gpt-5.4-pro', 'openai/gpt-5.4-pro', MixOpenAIResponses],
                ['gpt55', 'gpt-5.5', 'openai/gpt-5.5', MixOpenAIResponses],
                ['gpt55pro', 'gpt-5.5-pro', 'openai/gpt-5.5-pro', MixOpenAIResponses],
                ['gpt56sol', 'gpt-5.6-sol', 'openai/gpt-5.6-sol', MixOpenAIResponses],
                ['gpt56terra', 'gpt-5.6-terra', 'openai/gpt-5.6-terra', MixOpenAIResponses],
                ['gpt56luna', 'gpt-5.6-luna', 'openai/gpt-5.6-luna', MixOpenAIResponses]
            ];

            for (const [shortcut, officialKey, openRouterKey, OfficialProvider] of shortcuts) {
                const official = ModelMix.new()[shortcut]();
                expect(official.models.map(({ key }) => key)).to.deep.equal([officialKey]);
                expect(official.models[0].provider).to.be.instanceOf(OfficialProvider);

                const routed = ModelMix.new()[shortcut]({ mix: { openrouter: true } });
                expect(routed.models.map(({ key }) => key)).to.deep.equal([officialKey, openRouterKey]);
                expect(routed.models[0].provider).to.be.instanceOf(OfficialProvider);
                expect(routed.models[1].provider).to.be.instanceOf(MixOpenRouter);

                const globallyRouted = ModelMix.new({ mix: { openrouter: true } })[shortcut]();
                expect(globallyRouted.models.map(({ key }) => key)).to.deep.equal([officialKey, openRouterKey]);
            }

            const locallyDisabled = ModelMix.new({ mix: { openrouter: true } })
                .gpt56sol({ mix: { openrouter: false } });
            expect(locallyDisabled.models.map(({ key }) => key)).to.deep.equal(['gpt-5.6-sol']);

            const inherited = ModelMix.new({ mix: { openrouter: true } }).new().gpt54mini();
            expect(inherited.models.map(({ key }) => key)).to.deep.equal([
                'gpt-5.4-mini',
                'openai/gpt-5.4-mini'
            ]);
        });

        it('should append OpenRouter GPT fallbacks in chain() only when enabled globally', () => {
            const official = ModelMix.new().chain('gpt6astra@100');
            expect(official.models.map(({ key }) => key)).to.deep.equal(['gpt-6-astra']);

            const routed = ModelMix.new({ mix: { openrouter: true } }).chain('gpt6astra@100');
            expect(routed.models.map(({ key }) => key)).to.deep.equal([
                'gpt-6-astra',
                'openai/gpt-6-astra'
            ]);
            expect(routed.models.map(({ provider }) => provider.config.effort)).to.deep.equal([100, 100]);
        });

        it('should fallback from the official GPT-5.6 Sol endpoint to OpenRouter', async () => {
            let openRouterRequest;
            model.gpt56sol({ mix: { openrouter: true } }).addText('Hello');

            nock('https://api.openai.com')
                .post('/v1/responses')
                .reply(503, { error: 'Service unavailable' });

            nock('https://openrouter.ai')
                .post('/api/v1/chat/completions', body => {
                    openRouterRequest = body;
                    return true;
                })
                .reply(200, {
                    choices: [{
                        message: {
                            role: 'assistant',
                            content: 'Hello from GPT-5.6 Sol through OpenRouter!'
                        }
                    }]
                });

            expect(await model.message()).to.equal('Hello from GPT-5.6 Sol through OpenRouter!');
            expect(openRouterRequest.model).to.equal('openai/gpt-5.6-sol');
            expect(openRouterRequest.max_completion_tokens).to.equal(8192);
            expect(openRouterRequest).to.not.have.property('temperature');
        });

        it('should fallback from the official GPT-6 Astra endpoint to OpenRouter', async () => {
            let openRouterRequest;
            model.effort(100).gpt6astra({ mix: { openrouter: true } }).addText('Hello');

            nock('https://api.openai.com')
                .post('/v1/responses', body => {
                    expect(body.model).to.equal('gpt-6-astra');
                    expect(body.reasoning).to.deep.equal({ effort: 'max' });
                    expect(body.max_output_tokens).to.equal(8192);
                    expect(body).to.not.have.property('temperature');
                    return true;
                })
                .reply(503, { error: 'Service unavailable' });

            nock('https://openrouter.ai')
                .post('/api/v1/chat/completions', body => {
                    openRouterRequest = body;
                    return true;
                })
                .reply(200, {
                    choices: [{
                        message: {
                            role: 'assistant',
                            content: 'Hello from GPT-6 Astra through OpenRouter!'
                        }
                    }]
                });

            expect(await model.message()).to.equal('Hello from GPT-6 Astra through OpenRouter!');
            expect(openRouterRequest.model).to.equal('openai/gpt-6-astra');
            expect(openRouterRequest.max_completion_tokens).to.equal(8192);
            expect(openRouterRequest).to.not.have.property('temperature');
        });

        it('should fallback from the official GPT-6.1 Sol, GPT-6 Sol, and Luna endpoints to OpenRouter', async () => {
            const cases = [
                ['gpt61sol', 'gpt-6.1-sol', 'Hello from GPT-6.1 Sol through OpenRouter!'],
                ['gpt6sol', 'gpt-6-sol', 'Hello from GPT-6 Sol through OpenRouter!'],
                ['gpt6luna', 'gpt-6-luna', 'Hello from GPT-6 Luna through OpenRouter!']
            ];

            for (const [shortcut, officialKey, content] of cases) {
                let openRouterRequest;
                const instance = ModelMix.new().effort(100);
                instance[shortcut]({ mix: { openrouter: true } }).addText('Hello');

                nock('https://api.openai.com')
                    .post('/v1/responses', body => {
                        expect(body.model).to.equal(officialKey);
                        expect(body.reasoning).to.deep.equal({ effort: 'max' });
                        expect(body.max_output_tokens).to.equal(8192);
                        expect(body).to.not.have.property('temperature');
                        return true;
                    })
                    .reply(503, { error: 'Service unavailable' });

                nock('https://openrouter.ai')
                    .post('/api/v1/chat/completions', body => {
                        openRouterRequest = body;
                        return true;
                    })
                    .reply(200, {
                        choices: [{
                            message: {
                                role: 'assistant',
                                content
                            }
                        }]
                    });

                expect(await instance.message()).to.equal(content);
                expect(openRouterRequest.model).to.equal(`openai/${officialKey}`);
                expect(openRouterRequest.max_completion_tokens).to.equal(8192);
                expect(openRouterRequest).to.not.have.property('temperature');
            }
        });

        it('should keep the default fable51 chain on Anthropic', () => {
            model.chain('fable51@80');

            expect(model.models.map(({ key }) => key)).to.deep.equal(['claude-fable-5-1']);
            expect(model.models[0].provider.config.effort).to.equal(80);
        });

        it('should reject invalid chains before attaching any model', () => {
            expect(() => model.chain('gpt56luna', 'unknownModel'))
                .to.throw('Unknown model shortcut "unknownModel" in chain().');
            expect(model.models).to.have.length(0);

            expect(() => model.chain('gpt56luna@101'))
                .to.throw(/Invalid effort/);
            expect(() => model.chain())
                .to.throw('chain() requires at least one model shortcut string.');
            expect(() => model.chain(['gpt56luna']))
                .to.throw('Invalid chain model at index 0: expected a model shortcut string.');
        });

        it('should reject removed shortcuts from the public chain API', () => {
            for (const shortcut of [
                'gpt41', 'gpt41mini', 'gpt41nano',
                'gemini25flash', 'gemini25pro', 'gemini3pro', 'gemini3flash',
                'minimaxM25', 'qwen3', 'GLM51'
            ]) {
                expect(model[shortcut]).to.equal(undefined);
                expect(() => model.chain(shortcut))
                    .to.throw(`Unknown model shortcut "${shortcut}" in chain().`);
            }
        });

        it('should use primary provider when available', async () => {
            model.attach('gpt-5.4-mini', new MixOpenAI()).sonnet5().addText('Hello');

            // Mock successful OpenAI response
            nock('https://api.openai.com')
                .post('/v1/chat/completions')
                .reply(200, {
                    choices: [{
                        message: {
                            role: 'assistant',
                            content: 'Hello from GPT-5 mini!'
                        }
                    }]
                });

            const response = await model.message();

            expect(response).to.include('Hello from GPT-5 mini!');
        });

        it('should fallback to secondary provider when primary fails', async () => {
            model.attach('gpt-5.4-mini', new MixOpenAI()).sonnet5().addText('Hello');

            // Mock failed OpenAI response (GPT-5 mini)
            nock('https://api.openai.com')
                .post('/v1/chat/completions')
                .reply(500, { error: 'Server error' });

            // Mock successful Anthropic response (Sonnet 4)
            nock('https://api.anthropic.com')
                .post('/v1/messages')
                .reply(200, {
                    content: [{
                        type: 'text',
                        text: 'Hello from Claude Sonnet 4!'
                    }]
                });

            const response = await model.message();

            expect(response).to.include('Hello from Claude Sonnet 4!');
        });

        it('should translate neutral cache breakpoints independently across providers', async () => {
            let openAIRequest;
            let anthropicRequest;
            model
                .gpt56luna({
                    options: {
                        prompt_cache_key: 'shared-prefix',
                        prompt_cache_options: { mode: 'explicit', ttl: '30m' }
                    }
                })
                .haiku45({
                    options: {
                        cache_control: { type: 'ephemeral', ttl: '1h' }
                    }
                })
                .addText('Stable prefix', { cache: { breakpoint: true } })
                .addText('Variable request');

            nock('https://api.openai.com')
                .post('/v1/responses', body => {
                    openAIRequest = body;
                    return true;
                })
                .reply(500, { error: 'Server error' });

            nock('https://api.anthropic.com')
                .post('/v1/messages', body => {
                    anthropicRequest = body;
                    return true;
                })
                .reply(200, {
                    content: [{ type: 'text', text: 'Cached fallback response' }],
                    usage: { input_tokens: 2, output_tokens: 3 }
                });

            const response = await model.message();

            expect(response).to.equal('Cached fallback response');
            expect(openAIRequest.prompt_cache_options).to.deep.equal({ mode: 'explicit', ttl: '30m' });
            expect(openAIRequest.input[1].content[0].prompt_cache_breakpoint).to.deep.equal({ mode: 'explicit' });
            expect(openAIRequest.input[1].content[0]).to.not.have.property('cache');
            expect(anthropicRequest).to.not.have.property('prompt_cache_options');
            expect(anthropicRequest).to.not.have.property('prompt_cache_key');
            expect(anthropicRequest).to.not.have.property('cache_control');
            expect(anthropicRequest.messages[0].content[0]).to.deep.equal({
                type: 'text',
                text: 'Stable prefix',
                cache_control: { type: 'ephemeral', ttl: '1h' }
            });
            expect(anthropicRequest.messages[0].content[1]).to.deep.equal({
                type: 'text',
                text: 'Variable request'
            });
        });

        it('should preserve neutral cache metadata after an older OpenAI fallback attempt', async () => {
            let openAIRequest;
            let anthropicRequest;
            model
                .attach('gpt-5.4-mini', new MixOpenAI())
                .haiku45({ options: { cache_control: { type: 'ephemeral' } } })
                .addText('Stable prefix', { cache: { breakpoint: true } })
                .addText('Variable request');

            nock('https://api.openai.com')
                .post('/v1/chat/completions', body => {
                    openAIRequest = body;
                    return true;
                })
                .reply(500, { error: 'Server error' });

            nock('https://api.anthropic.com')
                .post('/v1/messages', body => {
                    anthropicRequest = body;
                    return true;
                })
                .reply(200, {
                    content: [{ type: 'text', text: 'Fallback preserved cache' }],
                    usage: { input_tokens: 2, output_tokens: 3 }
                });

            const response = await model.message();

            expect(response).to.equal('Fallback preserved cache');
            expect(openAIRequest.messages[1].content[0]).to.not.have.property('cache');
            expect(openAIRequest.messages[1].content[0]).to.not.have.property('cache_control');
            expect(anthropicRequest.messages[0].content[0].cache_control).to.deep.equal({
                type: 'ephemeral'
            });
        });

        it('should cascade through multiple fallbacks', async () => {
            model.attach('gpt-5.4-mini', new MixOpenAI()).sonnet5().gemini37flash().addText('Hello');

            // Mock failed OpenAI response
            nock('https://api.openai.com')
                .post('/v1/chat/completions')
                .reply(429, { error: 'Rate limit exceeded' });

            // Mock failed Anthropic response
            nock('https://api.anthropic.com')
                .post('/v1/messages')
                .reply(401, { error: 'Unauthorized' });

            // Mock successful Google response
            nock('https://generativelanguage.googleapis.com')
                .post(/.*generateContent/)
                .reply(200, {
                    candidates: [{
                        content: {
                            parts: [{
                                text: 'Hello from Google Gemini 2.5 Flash!'
                            }]
                        }
                    }]
                });

            const response = await model.message();

            expect(response).to.include('Hello from Google Gemini 2.5 Flash!');
        });

        it('should throw error when all providers fail', async () => {
            model.attach('gpt-5.4-mini', new MixOpenAI()).sonnet5().addText('Hello');

            // Mock all providers failing
            nock('https://api.openai.com')
                .post('/v1/chat/completions')
                .reply(500, { error: 'All servers down' });

            nock('https://api.anthropic.com')
                .post('/v1/messages')
                .reply(500, { error: 'All servers down' });

            try {
                await model.message();
                expect.fail('Should have thrown an error');
            } catch (error) {
                expect(error.message).to.include('500');
            }
        });
    });

    describe('Cross-Provider Fallback', () => {
        let model;

        beforeEach(() => {
            model = ModelMix.new({
                config: { debug: false }
            });
        });

        it('should fallback from OpenAI to Anthropic', async () => {
            model.attach('gpt-5.4-mini', new MixOpenAI()).sonnet5().addText('Test message');

            // Mock OpenAI failure
            nock('https://api.openai.com')
                .post('/v1/chat/completions')
                .reply(503, { error: 'Service unavailable' });

            // Mock Anthropic success
            nock('https://api.anthropic.com')
                .post('/v1/messages')
                .reply(200, {
                    content: [{
                        type: 'text',
                        text: 'Response from Anthropic'
                    }]
                });

            const response = await model.message();

            expect(response).to.include('Response from Anthropic');
        });

        it('should fallback from Anthropic to Google', async () => {
            model.sonnet5().gemini37flash().addText('Test message');

            // Mock Anthropic failure
            nock('https://api.anthropic.com')
                .post('/v1/messages')
                .reply(401, { error: 'Unauthorized' });

            // Mock Google success
            nock('https://generativelanguage.googleapis.com')
                .post(/.*generateContent/)
                .reply(200, {
                    candidates: [{
                        content: {
                            parts: [{
                                text: 'Response from Google Gemini 2.5 Flash'
                            }]
                        }
                    }]
                });

            const response = await model.message();

            expect(response).to.include('Response from Google Gemini 2.5 Flash');
        });

        it('should handle network timeout fallback', async () => {
            model.attach('gpt-5.4-mini', new MixOpenAI()).sonnet5().addText('Hello');

            // Mock timeout error on first provider (using 408 Request Timeout)
            nock('https://api.openai.com')
                .post('/v1/chat/completions')
                .reply(408, { error: 'Request timeout' });

            // Mock successful response on fallback (Anthropic)
            nock('https://api.anthropic.com')
                .post('/v1/messages')
                .reply(200, {
                    content: [{
                        type: 'text',
                        text: 'Quick fallback response from Claude'
                    }]
                });

            const response = await model.message();

            expect(response).to.include('Quick fallback response from Claude');
        });
    });

    describe('Fallback with Different Response Formats', () => {
        let model;

        beforeEach(() => {
            model = ModelMix.new({
                config: { debug: false }
            });
        });

        it('should handle JSON fallback correctly', async () => {
            const schema = { name: 'Alice', age: 30 };
            model.attach('gpt-5.4-mini', new MixOpenAI()).sonnet5().addText('Generate user data');

            // Mock OpenAI failure
            nock('https://api.openai.com')
                .post('/v1/chat/completions')
                .reply(400, { error: 'Bad request' });

            // Mock Anthropic success with JSON
            nock('https://api.anthropic.com')
                .post('/v1/messages')
                .reply(200, {
                    content: [{
                        type: 'text',
                        text: JSON.stringify({ name: 'Bob', age: 25 })
                    }]
                });

            const result = await model.json(schema);

            expect(result).to.have.property('name');
            expect(result).to.have.property('age');
            expect(result.name).to.equal('Bob');
            expect(result.age).to.equal(25);
        });

        it('should preserve message history through fallbacks', async () => {
            model.attach('gpt-5.4-mini', new MixOpenAI()).sonnet5()
                .addText('First message')
                .addText('Second message');

            // Mock first provider failure
            nock('https://api.openai.com')
                .post('/v1/chat/completions')
                .reply(500, { error: 'Server error' });

            // Mock second provider success (Anthropic)
            nock('https://api.anthropic.com')
                .post('/v1/messages')
                .reply(200, {
                    content: [{
                        type: 'text',
                        text: 'Fallback response with context from Claude'
                    }]
                });

            const response = await model.message();

            expect(response).to.include('Fallback response with context from Claude');
        });
    });

    describe('Retry Opt-In Before Fallback', () => {
        it('sends identical messages on retries after provider conversion', async () => {
            const fetch = sinon.stub(global, 'fetch');
            fetch.onFirstCall().resolves(new Response('Busy', { status: 503 }));
            fetch.onSecondCall().resolves(Response.json({ choices: [{ message: { content: 'OK' } }] }));
            const model = ModelMix.new({
                config: { retry: { enabled: true, retries: 1, baseDelayMs: 0 } }
            }).lmstudio().addText('Hello');

            expect(await model.message()).to.equal('OK');
            const [first, second] = fetch.args.map(([, request]) => JSON.parse(request.body));
            expect(second.messages).to.deep.equal(first.messages);
        });

        it('should keep immediate fallback when retry is disabled', async () => {
            const model = ModelMix.new({
                config: { debug: false, retry: { enabled: false } }
            });

            model.attach('gpt-5.4-mini', new MixOpenAI()).sonnet5().addText('Hello');

            nock('https://api.openai.com')
                .post('/v1/chat/completions')
                .reply(503, { error: 'Service unavailable' });

            nock('https://api.anthropic.com')
                .post('/v1/messages')
                .reply(200, {
                    content: [{
                        type: 'text',
                        text: 'Fallback without retry'
                    }]
                });

            const response = await model.message();
            expect(response).to.include('Fallback without retry');
        });

        it('should retry same provider on retryable errors when enabled', async () => {
            const model = ModelMix.new({
                config: { debug: false, retry: { enabled: true, retries: 2, baseDelayMs: 0, maxDelayMs: 0 } }
            });

            model.attach('gpt-5.4-mini', new MixOpenAI()).addText('Hello');

            nock('https://api.openai.com')
                .post('/v1/chat/completions')
                .reply(503, { error: 'Temporary outage' })
                .post('/v1/chat/completions')
                .reply(200, {
                    choices: [{
                        message: {
                            role: 'assistant',
                            content: 'Recovered after retry'
                        }
                    }]
                });

            const response = await model.message();
            expect(response).to.include('Recovered after retry');
        });

        it('should skip retry and fallback immediately on non-retryable errors', async () => {
            const model = ModelMix.new({
                config: { debug: false, retry: { enabled: true, retries: 2, baseDelayMs: 0, maxDelayMs: 0 } }
            });

            model.attach('gpt-5.4-mini', new MixOpenAI()).sonnet5().addText('Hello');

            nock('https://api.openai.com')
                .post('/v1/chat/completions')
                .reply(401, { error: 'Unauthorized' });

            nock('https://api.anthropic.com')
                .post('/v1/messages')
                .reply(200, {
                    content: [{
                        type: 'text',
                        text: 'Immediate fallback from non-retryable error'
                    }]
                });

            const response = await model.message();
            expect(response).to.include('Immediate fallback from non-retryable error');
        });

        it('should fallback after retry attempts are exhausted', async () => {
            const model = ModelMix.new({
                config: { debug: false, retry: { enabled: true, retries: 1, baseDelayMs: 0, maxDelayMs: 0 } }
            });

            model.attach('gpt-5.4-mini', new MixOpenAI()).sonnet5().addText('Hello');

            nock('https://api.openai.com')
                .post('/v1/chat/completions')
                .times(2)
                .reply(503, { error: 'Still unavailable' });

            nock('https://api.anthropic.com')
                .post('/v1/messages')
                .reply(200, {
                    content: [{
                        type: 'text',
                        text: 'Fallback after exhausted retries'
                    }]
                });

            const response = await model.message();
            expect(response).to.include('Fallback after exhausted retries');
        });
    });

    describe('Fallback Configuration', () => {
        it('should respect custom provider configurations in fallback', async () => {
            const model = ModelMix.new({
                config: { debug: false },
                options: { temperature: 0.5 }
            });

            // Configure with custom temperature for fallback
            model.attach('gpt-5.4-mini', new MixOpenAI({ options: { temperature: 0.6 } }))
                 .haiku45({ options: { temperature: 0.7 } })
                 .addText('Creative response');

            // Mock first provider failure
            nock('https://api.openai.com')
                .post('/v1/chat/completions')
                .reply(503, { error: 'Service unavailable' });

            // Mock second provider success - verify temperature in request (Anthropic)
            nock('https://api.anthropic.com')
                .post('/v1/messages')
                .reply(function(uri, requestBody) {
                    const body = typeof requestBody === 'string' ? JSON.parse(requestBody) : requestBody;
                    expect(body.temperature).to.equal(0.7);
                    return [200, {
                        content: [{
                            type: 'text',
                            text: 'Creative fallback response from Claude'
                        }]
                    }];
                });

            const response = await model.message();

            expect(response).to.include('Creative fallback response from Claude');
        });

        it('should handle provider-specific options in fallback chain', async () => {
            const model = ModelMix.new({
                config: { debug: false }
            });

            model.attach('gpt-5.4-mini', new MixOpenAI({ options: { max_tokens: 100 } }))
                .sonnet5({ options: { max_tokens: 200 } })
                .addText('Generate text');

            // Mock OpenAI failure
            nock('https://api.openai.com')
                .post('/v1/chat/completions')
                .reply(429, { error: 'Rate limited' });

            // Mock Anthropic success - verify max_tokens
            nock('https://api.anthropic.com')
                .post('/v1/messages')
                .reply(function (uri, body) {
                    expect(body.max_tokens).to.equal(200);
                    return [200, {
                        content: [{
                            type: 'text',
                            text: 'Fallback with correct max_tokens'
                        }]
                    }];
                });

            const response = await model.message();

            expect(response).to.include('Fallback with correct max_tokens');
        });
    });

    describe('Error Handling in Fallback', () => {
        let model;

        beforeEach(() => {
            model = ModelMix.new({
                config: { debug: false }
            });
        });

        it('should not expose provider configuration or options in errors', () => {
            const provider = new MixCustom({
                config: { apiKey: 'secret-test-key' },
                options: { user: 'private-user-id' }
            });

            const error = provider.handleError(new Error('Request failed'));

            expect(error).to.not.have.property('config');
            expect(error).to.not.have.property('options');
            expect(JSON.stringify(error)).to.not.include('secret-test-key');
            expect(JSON.stringify(error)).to.not.include('private-user-id');
        });

        it('should redact Gemini API keys from HTTP errors', async () => {
            const apiKey = 'secret-test-key';
            const provider = new MixGoogle({ config: { apiKey } });

            nock('https://generativelanguage.googleapis.com')
                .post('/v1beta/models/gemini-test:generateContent')
                .query({ key: apiKey })
                .reply(401, {
                    error: 'Unauthorized',
                    requestUrl: `https://example.test?key=${apiKey}`
                });

            let error;
            try {
                await provider.create({
                    config: { system: 'Test system' },
                    options: { model: 'gemini-test', messages: [] }
                });
            } catch (caught) {
                error = caught;
            }

            expect(error).to.exist;
            expect(error.message).to.not.include(apiKey);
            expect(error.details.requestUrl).to.include('[REDACTED]');
            expect(error.stack).to.not.include(apiKey);
            expect(JSON.stringify(error)).to.not.include(apiKey);
        });

        for (const [model, effort, options, expected] of [
            ['gpt-realtime-2.1', 60, { max_tokens: 8000 }, { max_output_tokens: 8000, reasoning: { effort: 'high' } }],
            ['gpt-realtime-2.1-mini', 0, { max_tokens: 64000 }, { max_output_tokens: 32000, reasoning: { effort: 'none' } }],
            ['gpt-realtime', 60, { max_tokens: 8000 }, { max_output_tokens: 4096 }],
            ['gpt-realtime-2025-08-28', 60, { max_tokens: 8000 }, { max_output_tokens: 4096 }]
        ]) {
            it(`sends the effort and output limits ${model} supports`, async () => {
                const sent = [];
                class FakeWebSocket extends EventEmitter {
                    constructor() {
                        super();
                        process.nextTick(() => this.emit('open'));
                    }
                    send(raw) {
                        const event = JSON.parse(raw);
                        sent.push(event);
                        if (event.type !== 'response.create') return;
                        process.nextTick(() => this.emit('message', JSON.stringify({
                            type: 'response.done',
                            response: {
                                output: [{ type: 'message', content: [{ type: 'output_text', text: 'ok' }] }],
                                usage: { input_tokens: 10, output_tokens: 28, output_token_details: { reasoning_tokens: 23 } }
                            }
                        })));
                    }
                    close() {}
                }
                const provider = new MixOpenAIWebSocket({ config: { apiKey: 'test-key' } });
                provider._createWebSocket = () => new FakeWebSocket();

                const { message, tokens } = await ModelMix.new({ config: { effort }, options })
                    .attach(model, provider).addText('Hi').raw();

                expect(message).to.equal('ok');
                expect(tokens).to.include({ thinking: 23, output: 5 });
                expect(sent.at(-1).response).to.deep.equal({ output_modalities: ['text'], ...expected });
            });
        }

        it('registers the GPT Realtime 2.1 shortcuts', () => {
            const model = ModelMix.new().chain('gptRealtime21', 'gptRealtime21Mini');

            expect(model.models.map(({ key }) => key)).to.deep.equal(['gpt-realtime-2.1', 'gpt-realtime-2.1-mini']);
            for (const { provider } of model.models) expect(provider).to.be.instanceOf(MixOpenAIWebSocket);
        });

        it('should not expose config or options when realtime closes early', async () => {
            class ClosingWebSocket extends EventEmitter {
                constructor() {
                    super();
                    queueMicrotask(() => this.emit('close'));
                }

                close() {}
                send() {}
            }

            const apiKey = 'secret-realtime-key';
            const provider = new MixOpenAIWebSocket({ config: { apiKey } });
            provider._createWebSocket = () => new ClosingWebSocket();
            let error;
            try {
                await provider.create({
                    config: { system: 'private system prompt' },
                    options: {
                        model: 'gpt-realtime-mini',
                        messages: [{ role: 'user', content: 'private prompt' }]
                    }
                });
            } catch (caught) {
                error = caught;
            }

            expect(error).to.deep.equal({
                message: 'Realtime WebSocket closed before response.done',
                statusCode: null,
                details: null
            });
            const serialized = JSON.stringify(error);
            expect(serialized).to.not.include(apiKey);
            expect(serialized).to.not.include('private system prompt');
            expect(serialized).to.not.include('private prompt');
        });

        it('should provide detailed error information when all fallbacks fail', async () => {
            model.attach('gpt-5.4-mini', new MixOpenAI()).sonnet5().gemini37flash().addText('Test');

            // Mock all providers failing with different errors
            nock('https://api.openai.com')
                .post('/v1/chat/completions')
                .reply(500, { error: 'OpenAI server error' });

            nock('https://api.anthropic.com')
                .post('/v1/messages')
                .reply(401, { error: 'Anthropic auth error' });

            nock('https://generativelanguage.googleapis.com')
                .post(/.*generateContent/)
                .reply(403, { error: 'Google forbidden' });

            try {
                await model.message();
                expect.fail('Should have thrown an error');
            } catch (error) {
                // Should contain information about the final error
                expect(error.message).to.be.a('string');
            }
        });

        it('should handle malformed responses in fallback', async () => {
            model.attach('gpt-5.4-mini', new MixOpenAI()).sonnet5().addText('Test');

            // Mock malformed response from first provider
            nock('https://api.openai.com')
                .post('/v1/chat/completions')
                .reply(200, { invalid: 'response' });

            // Mock valid response from fallback (Anthropic)
            nock('https://api.anthropic.com')
                .post('/v1/messages')
                .reply(200, {
                    content: [{
                        type: 'text',
                        text: 'Valid fallback response from Claude'
                    }]
                });

            const response = await model.message();

            expect(response).to.include('Valid fallback response from Claude');
        });
    });
});
