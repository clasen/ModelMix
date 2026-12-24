const { expect } = require('chai');
const nock = require('nock');
const {
    ModelMix,
    MixFireworks,
    MixMiMo,
    MixMiniMax,
    MixOpenRouter
} = require('../dist/index.js');

describe('Provider expansion regressions', () => {
    it('should keep OpenRouter fallbacks disabled by default', () => {
        const originalMiniMaxApiKey = process.env.MINIMAX_API_KEY;
        process.env.MINIMAX_API_KEY = 'test-minimax-key';

        try {
            const kimi = ModelMix.new().kimiK3();
            const minimax = ModelMix.new().minimaxM3();

            expect(kimi.models.some(({ provider }) => provider instanceof MixOpenRouter)).to.equal(false);
            expect(minimax.models.map(({ key }) => key)).to.deep.equal(['MiniMax-M3']);
            expect(minimax.models[0].provider).to.be.instanceOf(MixMiniMax);
        } finally {
            if (originalMiniMaxApiKey === undefined) delete process.env.MINIMAX_API_KEY;
            else process.env.MINIMAX_API_KEY = originalMiniMaxApiKey;
        }
    });

    it('should retain every enabled MiniMax M3 provider in fallback order', () => {
        const originalMiniMaxApiKey = process.env.MINIMAX_API_KEY;
        process.env.MINIMAX_API_KEY = 'test-minimax-key';

        try {
            const model = ModelMix.new().minimaxM3({
                mix: {
                    fireworks: true,
                    openrouter: true,
                    minimax: true
                }
            });

            expect(model.models.map(({ key }) => key)).to.deep.equal([
                'accounts/fireworks/models/minimax-m3',
                'minimax/minimax-m3',
                'MiniMax-M3'
            ]);
            expect(model.models[0].provider).to.be.instanceOf(MixFireworks);
            expect(model.models[1].provider).to.be.instanceOf(MixOpenRouter);
            expect(model.models[2].provider).to.be.instanceOf(MixMiniMax);
        } finally {
            if (originalMiniMaxApiKey === undefined) delete process.env.MINIMAX_API_KEY;
            else process.env.MINIMAX_API_KEY = originalMiniMaxApiKey;
        }
    });

    it('should register Fireworks for MiniMax M3 without changing its default', () => {
        const model = ModelMix.new().minimaxM3({
            mix: { fireworks: true, openrouter: false, minimax: false, together: false }
        });

        expect(model.models).to.have.length(1);
        expect(model.models[0].key).to.equal('accounts/fireworks/models/minimax-m3');
        expect(model.models[0].provider).to.be.instanceOf(MixFireworks);
    });

    it('should send MiniMax M4 requests to the native MiniMax API and bill cached input', async () => {
        const api = nock('https://api.minimax.io')
            .post('/v1/chat/completions', body => {
                expect(body.model).to.equal('MiniMax-M4');
                expect(body.reasoning_effort).to.equal('max');
                expect(body).not.to.have.property('thinking');
                return true;
            })
            .reply(200, {
                choices: [{ message: { role: 'assistant', content: 'ok' } }],
                usage: { prompt_tokens: 1000, completion_tokens: 100, prompt_tokens_details: { cached_tokens: 400 } }
            });
        const model = ModelMix.new({ config: { apiKey: 'test-minimax-key' } }).chain('minimaxM4@max');

        expect(model.models).to.have.length(1);
        expect(model.models[0].provider).to.be.instanceOf(MixMiniMax);
        expect(await model.addText('ping').message()).to.equal('ok');
        expect(model.lastRaw.tokens.cost).to.be.closeTo(0.00081, 1e-12);
        api.done();
    });

    it('should order MiniMax M4 routes as MiniMax, Fireworks, and OpenRouter', () => {
        const model = ModelMix.new().minimaxM4({
            mix: { minimax: true, fireworks: true, openrouter: true },
            config: { apiKey: 'test-key' }
        });

        expect(model.models.map(({ key }) => key)).to.deep.equal([
            'MiniMax-M4', 'accounts/fireworks/models/minimax-m4', 'minimax/minimax-m4'
        ]);
    });

    it('should send MiniMax M3.1 Flash Preview requests to the native MiniMax API', async () => {
        const originalMiniMaxApiKey = process.env.MINIMAX_API_KEY;
        process.env.MINIMAX_API_KEY = 'test-minimax-key';

        const api = nock('https://api.minimax.io')
            .post('/v1/chat/completions', body => {
                expect(body.model).to.equal('MiniMax-M3.1-Flash-Preview');
                expect(body.reasoning_effort).to.equal('high');
                expect(body).not.to.have.property('thinking');
                return true;
            })
            .reply(200, {
                choices: [{ message: { role: 'assistant', content: 'ok' } }]
            });

        try {
            const model = ModelMix.new({ config: { effort: 50 } }).minimaxM31Flash();
            expect(model.models).to.have.length(1);
            expect(model.models[0].provider).to.be.instanceOf(MixMiniMax);

            const result = await model.addText('ping').message();
            expect(result).to.equal('ok');
            expect(api.isDone()).to.equal(true);
        } finally {
            nock.cleanAll();
            if (originalMiniMaxApiKey === undefined) delete process.env.MINIMAX_API_KEY;
            else process.env.MINIMAX_API_KEY = originalMiniMaxApiKey;
        }
    });

    it('should send MiMo 2.6 Pro requests to the native MiMo API', async () => {
        const api = nock('https://api.xiaomimimo.com')
            .post('/v1/chat/completions', body => {
                expect(body.model).to.equal('mimo-v2.6-pro');
                return true;
            })
            .reply(200, {
                choices: [{ message: { content: 'ok' } }],
                usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 }
            });

        const model = ModelMix.new().mimo26pro({
            mix: { mimo: true, openrouter: false },
            config: { apiKey: 'test-mimo-key' }
        });

        expect(model.models).to.have.length(1);
        expect(model.models[0].provider).to.be.instanceOf(MixMiMo);

        const response = await model.addText('Hi').message();

        expect(response).to.equal('ok');
        api.done();
    });
    it('should route MiniMax M3.1 Flash through OpenRouter with reasoning_effort', async () => {
        const api = nock('https://openrouter.ai')
            .post('/api/v1/chat/completions', body => {
                expect(body.model).to.equal('minimax/minimax-m3.1-flash');
                expect(body.reasoning_effort).to.equal('high');
                expect(body).not.to.have.property('thinking');
                return true;
            })
            .reply(200, {
                choices: [{ message: { role: 'assistant', content: 'ok' } }]
            });

        try {
            const model = ModelMix.new({ config: { effort: 50 } })
                .minimaxM31Flash({ mix: { minimax: false, openrouter: true } });
            expect(model.models.map(({ key }) => key)).to.deep.equal(['minimax/minimax-m3.1-flash']);
            expect(model.models[0].provider).to.be.instanceOf(MixOpenRouter);

            expect(await model.addText('ping').message()).to.equal('ok');
            expect(api.isDone()).to.equal(true);
        } finally {
            nock.cleanAll();
        }
    });

    it('should register MiMo 2.6 Flash through OpenRouter', () => {
        const model = ModelMix.new().mimo26flash();

        expect(model.models).to.have.length(1);
        expect(model.models[0].key).to.equal('xiaomi/mimo-v2.6-flash');
        expect(model.models[0].provider).to.be.instanceOf(MixOpenRouter);
        expect(ModelMix.new().chain('mimo26flash').models[0].key).to.equal('xiaomi/mimo-v2.6-flash');
    });
});
