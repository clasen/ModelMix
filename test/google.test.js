const { expect } = require('chai');
const sinon = require('sinon');
const { MixGoogle, ModelMix } = require('../dist/index');

describe('Google message and JSON contracts', () => {
    afterEach(() => sinon.restore());

    it('sends Gemini 4 Neon xhigh requests and bills cached input and thinking', async () => {
        const fetch = sinon.stub(global, 'fetch').resolves(Response.json({
            candidates: [{ content: { parts: [{ text: 'OK' }] } }],
            usageMetadata: {
                promptTokenCount: 3000, cachedContentTokenCount: 2000,
                candidatesTokenCount: 100, thoughtsTokenCount: 400
            }
        }));
        const result = await ModelMix.new().chain('gemini4neon@xhigh').addText('Hi').raw();
        const [url, request] = fetch.firstCall.args;
        expect(new URL(url).pathname).to.equal('/v1beta/models/gemini-4-neon:generateContent');
        expect(JSON.parse(request.body).generationConfig.thinkingConfig).to.deep.equal({ thinkingLevel: 'xhigh' });
        expect(result.tokens.costBreakdown).to.include({
            uncachedInput: 0.003, cachedInput: 0.0003, output: 0.0075, total: 0.0108
        });
    });

    it('sends Gemini Helium xhigh requests and bills cached input and thinking', async () => {
        const fetch = sinon.stub(global, 'fetch').resolves(Response.json({
            candidates: [{ content: { parts: [{ text: 'OK' }] } }],
            usageMetadata: {
                promptTokenCount: 3000, cachedContentTokenCount: 2000,
                candidatesTokenCount: 100, thoughtsTokenCount: 400
            }
        }));
        const result = await ModelMix.new().chain('geminiHelium@xhigh').addText('Hi').raw();
        const [url, request] = fetch.firstCall.args;
        expect(new URL(url).pathname).to.equal('/v1beta/models/gemini-helium:generateContent');
        expect(JSON.parse(request.body).generationConfig.thinkingConfig).to.deep.equal({ thinkingLevel: 'xhigh' });
        expect(result.tokens.costBreakdown.total).to.be.closeTo(0.0054, 1e-9);
    });

    for (const temperature of [0, 0.4]) {
        it(`forwards Gemini temperature ${temperature} and zero top_p`, async () => {
            const fetch = sinon.stub(global, 'fetch').resolves(Response.json({
                candidates: [{ content: { parts: [{ text: 'OK' }] } }]
            }));
            await ModelMix.new({ options: { temperature, top_p: 0 } }).gemini38flash().addText('Hi').message();
            const { generationConfig } = JSON.parse(fetch.firstCall.args[1].body);
            expect(generationConfig).to.include({ temperature, topP: 0 });
        });
    }

    it('converts string user and assistant messages without changing their inputs', () => {
        const messages = [
            { role: 'user', content: 'Request' },
            { role: 'assistant', content: 'Answer' },
            { role: 'user', content: [{ type: 'text', text: 'Follow-up' }] }
        ];
        expect(MixGoogle.convertMessages(messages)).to.deep.equal([
            { role: 'user', parts: [{ text: 'Request' }] },
            { role: 'model', parts: [{ text: 'Answer' }] },
            { role: 'user', parts: [{ text: 'Follow-up' }] }
        ]);
        expect(messages[0]).to.deep.equal({ role: 'user', content: 'Request' });
    });

    it('sends child text messages and JSON mode through the real Google adapter', async () => {
        const bodies = [];
        sinon.stub(global, 'fetch').callsFake(async (_url, input) => {
            bodies.push(JSON.parse(input.body));
            return new Response(JSON.stringify({
                candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }]
            }), { status: 200 });
        });
        const worker = ModelMix.new({ config: { apiKey: 'test-key' } }).gemini38flash();
        const result = await ModelMix.new().use({
            name: 'child-json',
            execute: context => context.invoke({
                model: worker,
                system: 'Return JSON.',
                messages: [{ role: 'user', content: 'Evaluate this response.' }],
                options: { response_format: { type: 'json_object' } },
                plugins: 'none'
            })
        }).addText('Task').json();
        expect(result).to.deep.equal({ ok: true });
        expect(bodies[0].contents).to.deep.equal([
            { role: 'user', parts: [{ text: 'Evaluate this response.' }] }
        ]);
        expect(bodies[0].generationConfig.responseMimeType).to.equal('application/json');
    });

    it('combines answer text parts without including thought parts', () => {
        expect(MixGoogle.extractMessage({ candidates: [{ content: { parts: [
            { thought: true, text: 'Internal analysis' },
            { text: '{"ok":' },
            { text: 'true}' }
        ] } }] })).to.equal('{"ok":true}');
    });

    describe('streaming', () => {
        const chunk = (parts, extra = {}, usage = {}) => ({
            candidates: [{ content: { parts, role: 'model' }, index: 0, ...extra }],
            usageMetadata: { promptTokenCount: 46, thoughtsTokenCount: 245, ...usage }
        });
        const done = chunk([{ text: '', thoughtSignature: 'final' }], { finishReason: 'STOP' }, { candidatesTokenCount: 9, totalTokenCount: 300 });
        const sse = (...chunks) => new Response(chunks.map(data => `data: ${JSON.stringify(data)}\r\n\r\n`).join(''), {
            headers: { 'content-type': 'text/event-stream' }
        });
        const failureOf = promise => promise.then(() => null, error => error);

        it('streams answer text without thoughts and keeps the final usage', async () => {
            const fetch = sinon.stub(global, 'fetch').resolves(sse(
                chunk([{ text: 'Planning', thought: true }]),
                chunk([{ text: '1, 2,' }], {}, { candidatesTokenCount: 5, totalTokenCount: 296 }),
                chunk([{ text: ' 3' }], {}, { candidatesTokenCount: 9, totalTokenCount: 300 }),
                done
            ));
            const deltas = [];
            const model = ModelMix.new({ config: { max_history: 10 } }).geminiHelium().addText('Count');
            const result = await model.stream(({ delta }) => deltas.push(delta));

            const url = new URL(fetch.firstCall.args[0]);
            expect(url.pathname).to.equal('/v1beta/models/gemini-helium:streamGenerateContent');
            expect(url.searchParams.get('alt')).to.equal('sse');
            expect(deltas.join('')).to.equal('1, 2, 3');
            expect(result.message).to.equal('1, 2, 3');
            expect(result.tokens).to.include({ input: 46, output: 9, thinking: 245, total: 300 });
            expect(model.messages.at(-1).role).to.equal('assistant');
        });

        it('runs parallel tool calls and streams the final answer', async () => {
            const call = (city, id, extra) => chunk([{ functionCall: { name: 'get_code', args: { city }, id }, ...extra }]);
            const fetch = sinon.stub(global, 'fetch');
            fetch.onFirstCall().resolves(sse(call('Rome', 'call_1', { thoughtSignature: 'sig' }), call('Paris', 'call_2'), done));
            fetch.onSecondCall().resolves(sse(chunk([{ text: 'Done' }]), done));
            const cities = [];
            const deltas = [];
            const model = ModelMix.new({ config: { max_history: 10 } }).geminiHelium().addText('Codes');
            model.addTool({
                name: 'get_code', description: 'Code for a city',
                inputSchema: { type: 'object', properties: { city: { type: 'string' } }, required: ['city'] }
            }, async ({ city }) => { cities.push(city); return `${city}-code`; });
            const result = await model.stream(({ delta }) => deltas.push(delta));

            expect(cities).to.have.members(['Rome', 'Paris']);
            expect(deltas.join('')).to.equal('Done');
            expect(result.message).to.equal('Done');
            const { contents } = JSON.parse(fetch.secondCall.args[1].body);
            expect(contents[1].parts).to.deep.equal([
                { functionCall: { name: 'get_code', args: { city: 'Rome' } }, thoughtSignature: 'sig' },
                { functionCall: { name: 'get_code', args: { city: 'Paris' } } }
            ]);
            expect(contents.slice(2).map(({ parts }) => parts[0].functionResponse.response.output)).to.deep.equal(['Rome-code', 'Paris-code']);
        });

        it('returns partial text when the output limit ends the stream', async () => {
            sinon.stub(global, 'fetch').resolves(sse(chunk([{ text: 'Word' }]), chunk([{ text: '' }], { finishReason: 'MAX_TOKENS' })));
            const result = await ModelMix.new().geminiHelium().addText('Essay').stream(() => {});
            expect(result.message).to.equal('Word');
        });

        it('rejects a stream that ends without a finish reason', async () => {
            sinon.stub(global, 'fetch').resolves(sse(chunk([{ text: 'partial' }])));
            const failure = await failureOf(ModelMix.new().geminiHelium().addText('Hi').stream(() => {}));
            expect(failure).to.include({ statusCode: 502, message: 'Provider stream ended without completing.' });
        });

        it('rejects an error sent after partial text', async () => {
            sinon.stub(global, 'fetch').resolves(sse(chunk([{ text: 'partial' }]), { error: { code: 503, message: 'Overloaded', status: 'UNAVAILABLE' } }));
            const failure = await failureOf(ModelMix.new().geminiHelium().addText('Hi').stream(() => {}));
            expect(failure).to.include({ statusCode: 503, message: 'Overloaded' });
        });

        it('rejects a blocked prompt with the provider feedback', async () => {
            const blocked = { promptFeedback: { blockReason: 'SAFETY' } };
            sinon.stub(global, 'fetch').resolves(sse(blocked));
            const failure = await failureOf(ModelMix.new().geminiHelium().addText('Hi').stream(() => {}));
            expect(failure.statusCode).to.equal(502);
            expect(failure.details).to.deep.equal(blocked);
        });
    });
});
