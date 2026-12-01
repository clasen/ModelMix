const { expect } = require('chai');
const sinon = require('sinon');
const nock = require('nock');
const { ModelMix, MixGoogle, MixOpenAI, MixOpenAIResponses } = require('../dist/index.js');

function wav() {
    const header = Buffer.alloc(44);
    header.write('RIFF', 0, 'latin1');
    header.writeUInt32LE(36 + 8, 4);
    header.write('WAVEfmt ', 8, 'latin1');
    header.writeUInt32LE(16, 16);
    header.writeUInt16LE(1, 20);
    header.writeUInt16LE(1, 22);
    header.writeUInt32LE(16000, 24);
    header.writeUInt32LE(32000, 28);
    header.writeUInt16LE(2, 32);
    header.writeUInt16LE(16, 34);
    header.write('data', 36, 'latin1');
    header.writeUInt32LE(8, 40);
    return Buffer.concat([header, Buffer.from([1, 0, 2, 0, 3, 0, 4, 0])]);
}

describe('Audio input', () => {
    const clip = wav();
    const audio = { type: 'audio', source: { type: 'base64', media_type: 'audio/wav', data: clip.toString('base64') } };

    afterEach(() => {
        nock.cleanAll();
        sinon.restore();
    });

    it('sends a buffer clip to chat completions as input_audio', async () => {
        let body;
        nock('https://api.openai.com').post('/v1/chat/completions').reply(function (_uri, requestBody) {
            body = requestBody;
            return [200, { choices: [{ message: { role: 'assistant', content: 'three notes' } }] }];
        });
        const answer = await ModelMix.new()
            .attach('gpt-audio-1.5', new MixOpenAI())
            .addText('How many notes?')
            .addAudioFromBuffer(clip)
            .message();
        expect(answer).to.equal('three notes');
        const parts = body.messages.at(-1).content;
        expect(parts.find(part => part.type === 'input_audio')).to.deep.equal({
            type: 'input_audio',
            input_audio: { data: clip.toString('base64'), format: 'wav' }
        });
    });

    it('sends a clip to Google as inline data with its MIME type', async () => {
        const bodies = [];
        sinon.stub(global, 'fetch').callsFake(async (_url, input) => {
            bodies.push(JSON.parse(input.body));
            return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'minor' }] } }] }), { status: 200 });
        });
        await ModelMix.new({ config: { apiKey: 'test-key' } }).gemini38flash()
            .addText('Major or minor?')
            .addAudioFromBuffer(clip)
            .message();
        const parts = bodies[0].contents.flatMap(content => content.parts);
        expect(parts).to.deep.include({ inline_data: { mime_type: 'audio/wav', data: clip.toString('base64') } });
    });

    it('converts audio parts per provider', () => {
        expect(MixGoogle.convertMessages([{ role: 'user', content: [audio] }])[0].parts).to.deep.equal([
            { inline_data: { mime_type: 'audio/wav', data: audio.source.data } }
        ]);
        const mp3 = { type: 'audio', source: { type: 'base64', media_type: 'audio/mpeg', data: 'AAAA' } };
        expect(MixOpenAI.convertMessages([{ role: 'user', content: [mp3] }], {}).at(-1).content).to.deep.equal([
            { type: 'input_audio', input_audio: { data: 'AAAA', format: 'mp3' } }
        ]);
        const flac = { type: 'audio', source: { type: 'base64', media_type: 'audio/flac', data: 'AAAA' } };
        expect(() => MixOpenAI.convertMessages([{ role: 'user', content: [flac] }], {})).to.throw(/audio\/flac/);
    });

    it('forwards audio to the Responses API instead of dropping it', () => {
        const input = MixOpenAIResponses.messagesToResponsesInput([{ role: 'user', content: [{ type: 'text', text: 'Listen' }, audio] }]);
        expect(input.at(-1).content).to.deep.include({
            type: 'input_audio',
            input_audio: { data: audio.source.data, format: 'wav' }
        });
    });

    it('rejects a missing file and a buffer that is not audio', async () => {
        expect(() => ModelMix.new().addAudio('./missing-clip.wav')).to.throw(/Audio file not found/);
        const calls = nock('https://api.openai.com').post('/v1/chat/completions').reply(200, {});
        let error;
        try {
            await ModelMix.new().attach('gpt-audio-1.5', new MixOpenAI())
                .addText('Listen')
                .addAudioFromBuffer(Buffer.from('not audio at all'))
                .message();
        } catch (caught) {
            error = caught;
        }
        expect(error).to.be.an('error');
        expect(error.message).to.match(/audio/i);
        expect(calls.isDone()).to.equal(false);
    });
});
