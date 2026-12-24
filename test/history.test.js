const { expect } = require('chai');
const sinon = require('sinon');
const nock = require('nock');
const { ModelMix, MixOpenAI } = require('../dist/index.js');

describe('Conversation History Tests', () => {

    if (global.setupTestHooks) {
        global.setupTestHooks();
    }

    afterEach(() => {
        nock.cleanAll();
        sinon.restore();
    });

    describe('Assistant Response Persistence', () => {
        let model;

        beforeEach(() => {
            model = ModelMix.new({
                config: { debug: false, max_history: 10 }
            });
        });

        it('should add assistant response to message history after message()', async () => {
            model.attach('gpt-5.4-mini', new MixOpenAI()).addText('Hello');

            nock('https://api.openai.com')
                .post('/v1/chat/completions')
                .reply(200, {
                    choices: [{
                        message: {
                            role: 'assistant',
                            content: 'Hi there!'
                        }
                    }]
                });

            await model.message();

            // After the call, messages should contain both user and assistant
            expect(model.messages).to.have.length(2);
            expect(model.messages[0].role).to.equal('user');
            expect(model.messages[1].role).to.equal('assistant');
            expect(model.messages[1].content[0].text).to.equal('Hi there!');
        });

        it('should add assistant response to message history after raw()', async () => {
            model.sonnet5().addText('Hello');

            nock('https://api.anthropic.com')
                .post('/v1/messages')
                .reply(200, {
                    content: [{
                        type: 'text',
                        text: 'Hi from Claude!'
                    }]
                });

            await model.raw();

            expect(model.messages).to.have.length(2);
            expect(model.messages[0].role).to.equal('user');
            expect(model.messages[1].role).to.equal('assistant');
            expect(model.messages[1].content[0].text).to.equal('Hi from Claude!');
        });
    });

    describe('Multi-turn Conversations', () => {

        it('should include previous assistant response in second API call (OpenAI)', async () => {
            const model = ModelMix.new({
                config: { debug: false, max_history: 10 }
            });
            model.attach('gpt-5.4-mini', new MixOpenAI());

            // First turn
            model.addText('Capital of France?');

            nock('https://api.openai.com')
                .post('/v1/chat/completions')
                .reply(200, {
                    choices: [{
                        message: {
                            role: 'assistant',
                            content: 'The capital of France is Paris.'
                        }
                    }]
                });

            await model.message();

            // Second turn - capture the request body to verify history
            let capturedBody;
            nock('https://api.openai.com')
                .post('/v1/chat/completions', (body) => {
                    capturedBody = body;
                    return true;
                })
                .reply(200, {
                    choices: [{
                        message: {
                            role: 'assistant',
                            content: 'The capital of Germany is Berlin.'
                        }
                    }]
                });

            model.addText('Capital of Germany?');
            await model.message();

            // Verify the second request includes system + user + assistant + user
            expect(capturedBody.messages).to.have.length(4); // system + 3 conversation messages
            expect(capturedBody.messages[0].role).to.equal('system');
            expect(capturedBody.messages[1].role).to.equal('user');
            expect(capturedBody.messages[2].role).to.equal('assistant');
            // OpenAI content is an array of {type, text} objects
            const assistantContent = capturedBody.messages[2].content;
            const assistantText = Array.isArray(assistantContent)
                ? assistantContent[0].text
                : assistantContent;
            expect(assistantText).to.include('Paris');
            expect(capturedBody.messages[3].role).to.equal('user');
        });

        it('should include previous assistant response in second API call (Anthropic)', async () => {
            const model = ModelMix.new({
                config: { debug: false, max_history: 10 }
            });
            model.sonnet5();

            // First turn
            model.addText('Capital of France?');

            nock('https://api.anthropic.com')
                .post('/v1/messages')
                .reply(200, {
                    content: [{
                        type: 'text',
                        text: 'The capital of France is Paris.'
                    }]
                });

            await model.message();

            // Second turn - capture the request body
            let capturedBody;
            nock('https://api.anthropic.com')
                .post('/v1/messages', (body) => {
                    capturedBody = body;
                    return true;
                })
                .reply(200, {
                    content: [{
                        type: 'text',
                        text: 'The capital of Germany is Berlin.'
                    }]
                });

            model.addText('Capital of Germany?');
            await model.message();

            // Anthropic: system is separate, messages should be user/assistant/user
            expect(capturedBody.messages).to.have.length(3);
            expect(capturedBody.messages[0].role).to.equal('user');
            expect(capturedBody.messages[1].role).to.equal('assistant');
            expect(capturedBody.messages[1].content[0].text).to.include('Paris');
            expect(capturedBody.messages[2].role).to.equal('user');
        });

        it('should not merge consecutive user messages when assistant response is between them', async () => {
            const model = ModelMix.new({
                config: { debug: false, max_history: 10 }
            });
            model.attach('gpt-5.4-mini', new MixOpenAI());

            model.addText('First question');

            nock('https://api.openai.com')
                .post('/v1/chat/completions')
                .reply(200, {
                    choices: [{
                        message: {
                            role: 'assistant',
                            content: 'First answer'
                        }
                    }]
                });

            await model.message();

            // Capture second request
            let capturedBody;
            nock('https://api.openai.com')
                .post('/v1/chat/completions', (body) => {
                    capturedBody = body;
                    return true;
                })
                .reply(200, {
                    choices: [{
                        message: {
                            role: 'assistant',
                            content: 'Second answer'
                        }
                    }]
                });

            model.addText('Second question');
            await model.message();

            // The two user messages must NOT be merged into one
            const userMessages = capturedBody.messages.filter(m => m.role === 'user');
            expect(userMessages).to.have.length(2);
            expect(userMessages[0].content[0].text).to.equal('First question');
            expect(userMessages[1].content[0].text).to.equal('Second question');
        });

        it('should maintain correct alternating roles across 3 turns', async () => {
            const model = ModelMix.new({
                config: { debug: false, max_history: 20 }
            });
            model.attach('gpt-5.4-mini', new MixOpenAI());

            const turns = [
                { user: 'Question 1', assistant: 'Answer 1' },
                { user: 'Question 2', assistant: 'Answer 2' },
                { user: 'Question 3', assistant: 'Answer 3' },
            ];

            let capturedBody;

            for (const turn of turns) {
                model.addText(turn.user);

                nock('https://api.openai.com')
                    .post('/v1/chat/completions', (body) => {
                        capturedBody = body;
                        return true;
                    })
                    .reply(200, {
                        choices: [{
                            message: {
                                role: 'assistant',
                                content: turn.assistant
                            }
                        }]
                    });

                await model.message();
            }

            // After 3 turns, the last request should have system + 5 messages (u/a/u/a/u)
            const msgs = capturedBody.messages.filter(m => m.role !== 'system');
            expect(msgs).to.have.length(5);
            expect(msgs.map(m => m.role)).to.deep.equal([
                'user', 'assistant', 'user', 'assistant', 'user'
            ]);
        });
    });

    describe('max_history Limits', () => {

        it('should be stateless with max_history=0 (default)', async () => {
            const model = ModelMix.new({
                config: { debug: false } // max_history defaults to 0
            });
            model.attach('gpt-5.4-mini', new MixOpenAI());

            model.addText('Question 1');
            nock('https://api.openai.com')
                .post('/v1/chat/completions')
                .reply(200, {
                    choices: [{
                        message: { role: 'assistant', content: 'Answer 1' }
                    }]
                });
            await model.message();

            // After call, messages should be cleared (stateless)
            expect(model.messages).to.have.length(0);
        });

        it('should not send history on second call with max_history=0', async () => {
            const model = ModelMix.new({
                config: { debug: false, max_history: 0 }
            });
            model.attach('gpt-5.4-mini', new MixOpenAI());

            // First turn
            model.addText('Question 1');
            nock('https://api.openai.com')
                .post('/v1/chat/completions')
                .reply(200, {
                    choices: [{
                        message: { role: 'assistant', content: 'Answer 1' }
                    }]
                });
            await model.message();

            // Second turn - capture request
            let capturedBody;
            model.addText('Question 2');
            nock('https://api.openai.com')
                .post('/v1/chat/completions', (body) => {
                    capturedBody = body;
                    return true;
                })
                .reply(200, {
                    choices: [{
                        message: { role: 'assistant', content: 'Answer 2' }
                    }]
                });
            await model.message();

            // Only system + current user message, no history from turn 1
            const msgs = capturedBody.messages.filter(m => m.role !== 'system');
            expect(msgs).to.have.length(1);
            expect(msgs[0].role).to.equal('user');
            expect(msgs[0].content[0].text).to.equal('Question 2');
        });

        it('should trim old messages when max_history is reached', async () => {
            const model = ModelMix.new({
                config: { debug: false, max_history: 2 }
            });
            model.attach('gpt-5.4-mini', new MixOpenAI());

            // Turn 1
            model.addText('Question 1');
            nock('https://api.openai.com')
                .post('/v1/chat/completions')
                .reply(200, {
                    choices: [{
                        message: { role: 'assistant', content: 'Answer 1' }
                    }]
                });
            await model.message();

            // Turn 2 - capture request
            let capturedBody;
            model.addText('Question 2');
            nock('https://api.openai.com')
                .post('/v1/chat/completions', (body) => {
                    capturedBody = body;
                    return true;
                })
                .reply(200, {
                    choices: [{
                        message: { role: 'assistant', content: 'Answer 2' }
                    }]
                });
            await model.message();

            // With max_history=2, only the last 2 messages should be sent (assistant + user)
            const msgs = capturedBody.messages.filter(m => m.role !== 'system');
            expect(msgs.length).to.be.at.most(2);
            // The last message should be the current user question
            expect(msgs[msgs.length - 1].role).to.equal('user');
            expect(msgs[msgs.length - 1].content[0].text).to.equal('Question 2');
        });

        describe('Anthropic thinking blocks after trimming', () => {
            const thinking = turn => ({ type: 'thinking', thinking: '', signature: `sig-${turn}` });
            const text = value => ({ type: 'text', text: value });
            const toolUse = { type: 'tool_use', id: 'toolu_1', name: 'lookup', input: {} };

            async function runTurns(shortcut, turns, setup = () => {}) {
                const requests = [];
                const responses = turns.flatMap(turn => turn.responses);
                sinon.stub(global, 'fetch').callsFake(async (url, request) => {
                    requests.push(JSON.parse(request.body).messages);
                    const content = responses.shift();
                    return Response.json({
                        content,
                        stop_reason: content.includes(toolUse) ? 'tool_use' : 'end_turn',
                        usage: { input_tokens: 1, output_tokens: 1 }
                    });
                });
                const model = ModelMix.new({
                    config: { debug: false, max_history: 3, bottleneck: { minTime: 0 } }
                })[shortcut]({
                    config: { apiKey: 'test-key' }
                });
                setup(model);
                for (const { question } of turns) await model.addText(question).message();
                return requests;
            }

            const blockTypes = messages => messages.map(({ content }) => content.map(({ type }) => type));
            const chat = [1, 2, 3].map(turn => ({
                question: `Question ${turn}`,
                responses: [[thinking(turn), text(`Answer ${turn}`)]]
            }));

            for (const shortcut of ['fable52', 'fable51', 'opus56', 'opus55', 'sonnet56', 'sonnet55', 'haiku55']) {
                it(`should drop thinking bound to trimmed turns for ${shortcut}`, async () => {
                    const requests = await runTurns(shortcut, chat);

                    expect(blockTypes(requests[1])).to.deep.equal([['text'], ['thinking', 'text'], ['text']]);
                    expect(blockTypes(requests[2])).to.deep.equal([['text'], ['text'], ['text']]);
                    expect(requests[2].map(({ content }) => content[0].text)).to.deep.equal([
                        'Question 2', 'Answer 2', 'Question 3'
                    ]);
                });
            }

            it('should keep thinking on models that do not bind it to earlier turns', async () => {
                const requests = await runTurns('opus50', chat);

                expect(blockTypes(requests[2])).to.deep.equal([['text'], ['thinking', 'text'], ['text']]);
            });

            it('should wait for an open tool loop to finish before trimming', async () => {
                const requests = await runTurns('opus56', [
                    { question: 'Question 1', responses: [[thinking(1), text('Answer 1')]] },
                    { question: 'Question 2', responses: [[thinking(2), toolUse], [thinking(3), text('Answer 2')]] },
                    { question: 'Question 3', responses: [[thinking(4), text('Answer 3')]] }
                ], model => model.addTool({
                    name: 'lookup',
                    description: 'Look something up.',
                    inputSchema: { type: 'object', properties: {} }
                }, async () => 'found'));

                expect(blockTypes(requests[2])).to.deep.equal([
                    ['text'], ['thinking', 'text'], ['text'], ['thinking', 'tool_use'], ['tool_result']
                ]);
                expect(blockTypes(requests[3])).to.deep.equal([
                    ['text'], ['tool_use'], ['tool_result'], ['text'], ['text']
                ]);
                expect(requests[3][0].content[0].text).to.equal('Question 2');
            });
        });

        describe('Anthropic thinking blocks after a system or tools change', () => {
            const tool = name => [{
                name,
                description: 'Look something up.',
                inputSchema: { type: 'object', properties: {} }
            }, async () => 'found'];

            function createChat(shortcut, config = {}) {
                const requests = [];
                sinon.stub(global, 'fetch').callsFake(async (url, request) => {
                    requests.push(JSON.parse(request.body));
                    return Response.json({
                        content: [
                            { type: 'thinking', thinking: '', signature: `sig-${requests.length}` },
                            { type: 'text', text: '{"answer":1}' }
                        ],
                        usage: { input_tokens: 1, output_tokens: 1 }
                    });
                });
                const model = ModelMix.new({
                    config: { debug: false, max_history: -1, bottleneck: { minTime: 0 }, ...config }
                })[shortcut]({ config: { apiKey: 'test-key' } });
                return { model, requests };
            }

            const signatures = ({ messages }) => messages
                .flatMap(({ content }) => content)
                .filter(({ type }) => type === 'thinking')
                .map(({ signature }) => signature);

            it('should drop earlier thinking for good when json() extends the system prompt', async () => {
                const { model, requests } = createChat('opus56');

                await model.addText('Question 1').message();
                await model.addText('Question 2').json({ answer: 1 });
                await model.addText('Question 3').json({ answer: 1 });
                await model.addText('Question 4').message();

                expect(requests.map(signatures)).to.deep.equal([[], [], ['sig-2'], []]);
                expect(requests[3].messages).to.have.length(7);
            });

            it('should drop earlier thinking when a tool is added', async () => {
                const { model, requests } = createChat('opus56');
                model.addTool(...tool('first'));

                await model.addText('Question 1').message();
                await model.addText('Question 2').message();
                model.addTool(...tool('second'));
                await model.addText('Question 3').message();

                expect(requests.map(signatures)).to.deep.equal([[], ['sig-1'], []]);
            });

            it('should drop earlier thinking for requests that go through plugins', async () => {
                const { model, requests } = createChat('opus56');
                model.use({ name: 'passthrough', execute: (context, next) => next() });

                await model.addText('Question 1').message();
                await model.addText('Question 2').json({ answer: 1 });
                await model.addText('Question 3').json({ answer: 1 });

                expect(requests.map(signatures)).to.deep.equal([[], [], ['sig-2']]);
            });

            it('should keep thinking on models that do not bind it to the system prompt', async () => {
                const { model, requests } = createChat('opus50');

                await model.addText('Question 1').message();
                await model.addText('Question 2').json({ answer: 1 });

                expect(signatures(requests[1])).to.deep.equal(['sig-1']);
            });

            it('should keep the history and its prefix when the changed request fails', async () => {
                const { model, requests } = createChat('opus56');

                await model.addText('Question 1').message();
                global.fetch.onSecondCall().callsFake(async (url, request) => {
                    requests.push(JSON.parse(request.body));
                    return Response.json({ error: { message: 'overloaded' } }, { status: 529 });
                });
                await model.addText('Question 2').json({ answer: 1 }).then(
                    () => expect.fail('Expected the request to fail'),
                    () => {}
                );
                await model.message();

                expect(requests.map(signatures)).to.deep.equal([[], [], ['sig-1']]);
            });
        });

        it('should keep full history when max_history is large enough', async () => {
            const model = ModelMix.new({
                config: { debug: false, max_history: 100 }
            });
            model.attach('gpt-5.4-mini', new MixOpenAI());

            // Turn 1
            model.addText('Q1');
            nock('https://api.openai.com')
                .post('/v1/chat/completions')
                .reply(200, {
                    choices: [{
                        message: { role: 'assistant', content: 'A1' }
                    }]
                });
            await model.message();

            // Turn 2
            let capturedBody;
            model.addText('Q2');
            nock('https://api.openai.com')
                .post('/v1/chat/completions', (body) => {
                    capturedBody = body;
                    return true;
                })
                .reply(200, {
                    choices: [{
                        message: { role: 'assistant', content: 'A2' }
                    }]
                });
            await model.message();

            // All 3 messages should be present (user, assistant, user)
            const msgs = capturedBody.messages.filter(m => m.role !== 'system');
            expect(msgs).to.have.length(3);
        });

        it('should handle max_history=-1 (unlimited)', async () => {
            const model = ModelMix.new({
                config: { debug: false, max_history: -1 }
            });
            model.attach('gpt-5.4-mini', new MixOpenAI());

            for (let i = 1; i <= 5; i++) {
                model.addText(`Question ${i}`);
                nock('https://api.openai.com')
                    .post('/v1/chat/completions')
                    .reply(200, {
                        choices: [{
                            message: { role: 'assistant', content: `Answer ${i}` }
                        }]
                    });
                await model.message();
            }

            // After 5 turns, all 10 messages should be in history (5 user + 5 assistant)
            expect(model.messages).to.have.length(10);
        });
    });

    describe('Cross-provider History', () => {

        it('should maintain history when using Anthropic provider', async () => {
            const model = ModelMix.new({
                config: { debug: false, max_history: 10 }
            });
            model.haiku45();

            model.addText('Hello');
            nock('https://api.anthropic.com')
                .post('/v1/messages')
                .reply(200, {
                    content: [{ type: 'text', text: 'Hi there!' }]
                });
            await model.message();

            let capturedBody;
            model.addText('How are you?');
            nock('https://api.anthropic.com')
                .post('/v1/messages', (body) => {
                    capturedBody = body;
                    return true;
                })
                .reply(200, {
                    content: [{ type: 'text', text: 'I am well!' }]
                });
            await model.message();

            // Anthropic sends system separately; messages should be u/a/u
            expect(capturedBody.messages).to.have.length(3);
            expect(capturedBody.messages[0].role).to.equal('user');
            expect(capturedBody.messages[1].role).to.equal('assistant');
            expect(capturedBody.messages[1].content[0].text).to.equal('Hi there!');
            expect(capturedBody.messages[2].role).to.equal('user');
        });

        it('should replay omitted thinking blocks with empty string (not null) on Anthropic', async () => {
            // Opus 5 / Sonnet 5 / Fable 5 default to display "omitted":
            // thinking blocks arrive as thinking: "" + signature.
            // Replaying thinking: null causes Anthropic 400 invalid_request_error.
            const model = ModelMix.new({
                config: { debug: false, max_history: 10 }
            });
            model.opus50();

            model.addText('Capital of France?');
            nock('https://api.anthropic.com')
                .post('/v1/messages')
                .reply(200, {
                    content: [{
                        type: 'thinking',
                        thinking: '',
                        signature: 'sig-omitted-turn1'
                    }, {
                        type: 'text',
                        text: 'Paris.'
                    }]
                });
            await model.message();

            expect(model.messages[1].content[0]).to.deep.equal({
                type: 'thinking',
                thinking: '',
                signature: 'sig-omitted-turn1'
            });
            expect(model.messages[1].content[0].thinking).to.be.a('string');
            expect(model.messages[1].content[0].thinking).to.not.equal(null);

            let capturedBody;
            model.addText('Capital of Germany?');
            nock('https://api.anthropic.com')
                .post('/v1/messages', (body) => {
                    capturedBody = body;
                    return true;
                })
                .reply(200, {
                    content: [{
                        type: 'thinking',
                        thinking: '',
                        signature: 'sig-omitted-turn2'
                    }, {
                        type: 'text',
                        text: 'Berlin.'
                    }]
                });
            await model.message();

            const assistantMsg = capturedBody.messages.find(m => m.role === 'assistant');
            expect(assistantMsg).to.exist;
            expect(assistantMsg.content[0]).to.deep.equal({
                type: 'thinking',
                thinking: '',
                signature: 'sig-omitted-turn1'
            });
            expect(assistantMsg.content[0].thinking).to.equal('');
            expect(assistantMsg.content[1].text).to.equal('Paris.');
        });

        it('should replay summarized thinking blocks unchanged on Anthropic', async () => {
            const model = ModelMix.new({
                config: { debug: false, max_history: 10 }
            });
            model.effort(100).opus50();

            model.addText('2+2?');
            nock('https://api.anthropic.com')
                .post('/v1/messages')
                .reply(200, {
                    content: [{
                        type: 'thinking',
                        thinking: 'Simple arithmetic.',
                        signature: 'sig-summarized-turn1'
                    }, {
                        type: 'text',
                        text: '4'
                    }]
                });
            await model.message();

            let capturedBody;
            model.addText('3+3?');
            nock('https://api.anthropic.com')
                .post('/v1/messages', (body) => {
                    capturedBody = body;
                    return true;
                })
                .reply(200, {
                    content: [{
                        type: 'thinking',
                        thinking: 'Also simple.',
                        signature: 'sig-summarized-turn2'
                    }, {
                        type: 'text',
                        text: '6'
                    }]
                });
            await model.message();

            const assistantMsg = capturedBody.messages.find(m => m.role === 'assistant');
            expect(assistantMsg.content[0]).to.deep.equal({
                type: 'thinking',
                thinking: 'Simple arithmetic.',
                signature: 'sig-summarized-turn1'
            });
        });

        it('should maintain history when using Google provider', async () => {
            const model = ModelMix.new({
                config: { debug: false, max_history: 10 }
            });
            model.gemini37flash();

            model.addText('Hello');
            nock('https://generativelanguage.googleapis.com')
                .post(/.*generateContent/)
                .reply(200, {
                    candidates: [{
                        content: {
                            parts: [{ text: 'Hi from Gemini!' }]
                        }
                    }]
                });
            await model.message();

            let capturedBody;
            model.addText('How are you?');
            nock('https://generativelanguage.googleapis.com')
                .post(/.*generateContent/, (body) => {
                    capturedBody = body;
                    return true;
                })
                .reply(200, {
                    candidates: [{
                        content: {
                            parts: [{ text: 'Great, thanks!' }]
                        }
                    }]
                });
            await model.message();

            // Google sends messages in contents array with user/model roles
            const userMsgs = capturedBody.contents.filter(m => m.role === 'user');
            const modelMsgs = capturedBody.contents.filter(m => m.role === 'model');
            expect(userMsgs).to.have.length(2);
            expect(modelMsgs).to.have.length(1);
        });
    });

    describe('Edge Cases', () => {

        it('should handle single turn without breaking', async () => {
            const model = ModelMix.new({
                config: { debug: false, max_history: 10 }
            });
            model.attach('gpt-5.4-mini', new MixOpenAI()).addText('Just one question');

            nock('https://api.openai.com')
                .post('/v1/chat/completions')
                .reply(200, {
                    choices: [{
                        message: { role: 'assistant', content: 'Just one answer' }
                    }]
                });

            const response = await model.message();
            expect(response).to.equal('Just one answer');
            expect(model.messages).to.have.length(2);
        });

        it('should reject an empty assistant response without adding it to history', async () => {
            const model = ModelMix.new({
                config: { debug: false, max_history: 10 }
            });
            model.attach('gpt-5.4-mini', new MixOpenAI()).addText('Hello');

            nock('https://api.openai.com')
                .post('/v1/chat/completions')
                .reply(200, {
                    choices: [{
                        message: { role: 'assistant', content: '' }
                    }]
                });

            let failure;
            try { await model.message(); } catch (error) { failure = error; }
            expect(failure).to.include({ statusCode: 502 });
            expect(failure.message).to.include('no text or tool calls');
            expect(model.messages).to.have.length(1);
            expect(model.messages[0].role).to.equal('user');
        });

        it('should handle multiple addText before first message()', async () => {
            const model = ModelMix.new({
                config: { debug: false, max_history: 10 }
            });
            model.attach('gpt-5.4-mini', new MixOpenAI());

            model.addText('Part 1');
            model.addText('Part 2');

            let capturedBody;
            nock('https://api.openai.com')
                .post('/v1/chat/completions', (body) => {
                    capturedBody = body;
                    return true;
                })
                .reply(200, {
                    choices: [{
                        message: { role: 'assistant', content: 'Response' }
                    }]
                });

            await model.message();

            // Two consecutive user messages should be grouped into one by groupByRoles
            const userMsgs = capturedBody.messages.filter(m => m.role === 'user');
            expect(userMsgs).to.have.length(1);
            expect(userMsgs[0].content).to.have.length(2);
            expect(userMsgs[0].content[0].text).to.equal('Part 1');
            expect(userMsgs[0].content[1].text).to.equal('Part 2');
        });
    });
});
