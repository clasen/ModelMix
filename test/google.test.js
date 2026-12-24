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
});
