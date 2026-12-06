const { expect } = require('chai');
const nock = require('nock');
const { ModelMix, MixOpenRouter } = require('../dist/index.js');
const { mapEffort } = require('../dist/effort.js');

describe('Amazon Ergo Model Registration Tests', () => {
    afterEach(() => nock.cleanAll());

    it('registers ergo10 directly and through chain()', () => {
        const direct = ModelMix.new().ergo10({
            config: { apiKey: 'test-key' },
            options: { max_tokens: 4096 }
        });
        const chain = ModelMix.new({ config: { apiKey: 'test-key' } }).chain('ergo10');

        for (const model of [direct, chain]) {
            expect(model.models).to.have.length(1);
            expect(model.models[0].key).to.equal('amazon/ergo-1.0');
            expect(model.models[0].provider).to.be.instanceOf(MixOpenRouter);
        }
        expect(direct.models[0].provider.options.max_tokens).to.equal(4096);
    });

    it('sends Ergo requests through OpenRouter with mapped effort', async () => {
        const api = nock('https://openrouter.ai')
            .post('/api/v1/chat/completions', body => {
                expect(body.model).to.equal('amazon/ergo-1.0');
                expect(body.reasoning_effort).to.equal('low');
                return true;
            })
            .reply(200, {
                choices: [{ message: { content: 'ok' } }],
                usage: { prompt_tokens: 10, completion_tokens: 2, total_tokens: 12 }
            });

        const model = ModelMix.new({ config: { apiKey: 'test-key' }, options: { max_tokens: 2048 } })
            .chain('ergo10@0')
            .addText('Hi');

        expect(await model.message()).to.equal('ok');
        api.done();
    });

    it('clamps Ergo effort to low, medium, and high', () => {
        const key = 'amazon/ergo-1.0';
        expect(mapEffort('openai', 0, key)).to.deep.equal({ reasoning_effort: 'low' });
        expect(mapEffort('openai', 50, key)).to.deep.equal({ reasoning_effort: 'medium' });
        expect(mapEffort('openai', 100, key)).to.deep.equal({ reasoning_effort: 'high' });
    });

    it('prices Ergo 1.0', () => {
        expect(ModelMix.calculateCost('amazon/ergo-1.0', {
            input: 1_000_000, output: 1_000_000
        })).to.equal(4);
    });
});
