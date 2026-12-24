const { expect } = require('chai');
const { ModelMix, MixOpenRouter, MixTogether } = require('../dist/index.js');

describe('GLM Model Registration Tests', () => {
    it('should register only Together GLM 5.2 by default', () => {
        const model = ModelMix.new();
        model.GLM52();

        expect(model.models.map(({ key }) => key)).to.deep.equal(['zai-org/GLM-5.2']);
        expect(model.models[0].provider).to.be.instanceOf(MixTogether);
    });

    it('should register every requested GLM 5.2 provider', () => {
        const model = ModelMix.new().GLM52({
            mix: { together: true, openrouter: true }
        });

        expect(model.models.map(({ key }) => key)).to.deep.equal([
            'zai-org/GLM-5.2',
            'z-ai/glm-5.2'
        ]);
        expect(model.models[0].provider).to.be.instanceOf(MixTogether);
        expect(model.models[1].provider).to.be.instanceOf(MixOpenRouter);
    });

    it('should register GLM 5.4 through OpenRouter', () => {
        const model = ModelMix.new().GLM54();

        expect(model.models).to.have.length(1);
        expect(model.models[0].key).to.equal('z-ai/glm-5.4');
        expect(model.models[0].provider).to.be.instanceOf(MixOpenRouter);
        expect(ModelMix.calculateCost('z-ai/glm-5.4', {
            input: 1_000_000,
            cached: 500_000,
            output: 1_000_000
        })).to.equal(5.23);
    });

    it('should support GLM 5.4 in chain()', () => {
        const model = ModelMix.new().chain('GLM54');

        expect(model.models).to.have.length(1);
        expect(model.models[0].key).to.equal('z-ai/glm-5.4');
    });

    it('should register GLM 5.3 through OpenRouter', () => {
        const model = ModelMix.new().GLM53();

        expect(model.models).to.have.length(1);
        expect(model.models[0].key).to.equal('z-ai/glm-5.3');
        expect(model.models[0].provider).to.be.instanceOf(MixOpenRouter);
        expect(ModelMix.calculateCost('z-ai/glm-5.3', {
            input: 1_000_000,
            cached: 500_000,
            output: 1_000_000
        })).to.equal(5.23);
    });

    it('should support GLM 5.3 in chain()', () => {
        const model = ModelMix.new().chain('GLM53');

        expect(model.models).to.have.length(1);
        expect(model.models[0].key).to.equal('z-ai/glm-5.3');
    });

    it('should register GLM 5.3 Flash through OpenRouter', () => {
        const model = ModelMix.new().GLM53Flash();

        expect(model.models).to.have.length(1);
        expect(model.models[0].key).to.equal('z-ai/glm-5.3-flash');
        expect(model.models[0].provider).to.be.instanceOf(MixOpenRouter);
        expect(ModelMix.calculateCost('z-ai/glm-5.3-flash', {
            input: 1_000_000,
            cached: 500_000,
            output: 1_000_000
        })).to.equal(0.295);
    });

    it('should support GLM 5.3 Flash in chain()', () => {
        const model = ModelMix.new().chain('GLM53Flash');

        expect(model.models).to.have.length(1);
        expect(model.models[0].key).to.equal('z-ai/glm-5.3-flash');
    });
});
