const { expect } = require('chai');
const sinon = require('sinon');
const nock = require('nock');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { ModelMix, MixOpenAI } = require('../dist/index.js');
const generateJsonSchema = require('../dist/schema.js');


describe('JSON Schema and Structured Output Tests', () => {
    
    // Setup test hooks
    if (global.setupTestHooks) {
        global.setupTestHooks();
    }
    
    afterEach(() => {
        nock.cleanAll();
        sinon.restore();
    });

    describe('JSON response formatting', () => {
        it('infers top-level array results in a TypeScript consumer', () => {
            const compiler = path.join(path.dirname(require.resolve('typescript/package.json')), 'bin/tsc');
            execFileSync(process.execPath, [
                compiler,
                '--ignoreConfig', '--noEmit', '--strict', '--skipLibCheck', '--module', 'nodenext',
                '--target', 'es2023', path.join(__dirname, 'fixtures/json-types.ts')
            ]);
        });

        it('accepts a direct array for an array example', async () => {
            const mix = ModelMix.new();
            sinon.stub(mix, 'execute').resolves({ message: '[{"name":"Ada"}]' });
            expect(await mix.json([{ name: '' }])).to.deep.equal([{ name: 'Ada' }]);
        });

        it('rejects missing or malformed array wrappers', async () => {
            for (const message of ['{}', '{"out":"oops"}', 'null']) {
                const mix = ModelMix.new();
                sinon.stub(mix, 'execute').resolves({ message });
                const failure = await mix.json([0]).then(() => null, error => error);
                expect(failure).to.be.instanceOf(TypeError);
                expect(failure.message).to.include('array');
            }
        });

        for (const suffix of ['', '```', '\n```\n']) {
            it(`preserves embedded Markdown with trailing delimiter ${JSON.stringify(suffix)}`, async () => {
                const value = { text: 'Use ```text\ncontent\n``` here.' };
                const message = JSON.stringify(value) + suffix;
                const mix = ModelMix.new();
                const result = { message };
                sinon.stub(mix, 'execute').resolves(result);
                expect(await mix.json()).to.deep.equal(value);
                expect(result.message).to.equal(message);
            });
        }

        async function parseFailure(message, options) {
            const mix = ModelMix.new();
            sinon.stub(mix, 'execute').resolves({ message });
            try {
                await mix.json(null, {}, options);
            } catch (error) {
                return error;
            }
            return null;
        }

        for (const message of [
            '[Note] {"ok":true}',
            '{"ok":true} extra ```json\n{"ok":false}\n```',
            '{"ok":true} explanation```',
            '{"ok":true}{"other":true}```',
            '{"ok":true}\n{"ok":false}',
            '{"ok":true}\n}',
            'Here it is:\n{"ok":true}\nHope it helps.',
        ]) {
            it(`repairs by default to the first complete JSON value: ${JSON.stringify(message)}`, async () => {
                const mix = ModelMix.new();
                sinon.stub(mix, 'execute').resolves({ message });
                expect(await mix.json()).to.deep.equal({ ok: true });
            });

            it(`rejects trailing or leading content with repair off: ${JSON.stringify(message)}`, async () => {
                expect(await parseFailure(message, { repair: false })).to.be.instanceOf(SyntaxError);
            });
        }

        it('ignores braces and fences inside strings while repairing', async () => {
            const value = { text: 'a } and ``` and \\" quote {' };
            const mix = ModelMix.new();
            sinon.stub(mix, 'execute').resolves({ message: JSON.stringify(value) + ' trailing' });
            expect(await mix.json()).to.deep.equal(value);
        });

        for (const message of ['{"ok"":true}```', '{"ok":true', 'no json here']) {
            it(`rejects content without a valid JSON value: ${JSON.stringify(message)}`, async () => {
                expect(await parseFailure(message)).to.be.instanceOf(SyntaxError);
            });
        }
    });

    describe('JSON Schema Generation', () => {
        it('should generate schema for simple object', () => {
            const example = {
                name: 'Alice',
                age: 30,
                isAdmin: false
            };
            
            const schema = generateJsonSchema(example);
            
            expect(schema).to.deep.equal({
                type: 'object',
                properties: {
                    name: { type: 'string' },
                    age: { type: 'integer' },
                    isAdmin: { type: 'boolean' }
                },
                required: ['name', 'age', 'isAdmin']
            });
        });

        it('should generate schema with email format detection', () => {
            const example = { email: 'test@example.com' };
            const schema = generateJsonSchema(example);
            
            expect(schema.properties.email).to.deep.equal({
                type: 'string',
                format: 'email'
            });
        });

        it('should generate schema with date format detection', () => {
            const example = { birthDate: '1990-01-01' };
            const schema = generateJsonSchema(example);
            
            expect(schema.properties.birthDate).to.deep.equal({
                type: 'string',
                format: 'date',
                description: 'Date in format YYYY-MM-DD'
            });
        });

        it('should generate schema with time format detection', () => {
            const example = { 
                time1: '14:30',
                time2: '09:15:45'
            };
            const schema = generateJsonSchema(example);
            
            expect(schema.properties.time1).to.deep.equal({
                type: 'string',
                format: 'time',
                description: 'Time in format HH:MM'
            });
            
            expect(schema.properties.time2).to.deep.equal({
                type: 'string',
                format: 'time',
                description: 'Time in format HH:MM:SS'
            });
        });

        it('should handle nested objects', () => {
            const example = {
                user: {
                    name: 'Bob',
                    preferences: {
                        theme: 'dark'
                    }
                }
            };
            
            const schema = generateJsonSchema(example);
            
            expect(schema.properties.user.type).to.equal('object');
            expect(schema.properties.user.properties.name).to.deep.equal({ type: 'string' });
            expect(schema.properties.user.properties.preferences.type).to.equal('object');
        });

        it('should handle arrays of objects', () => {
            const example = {
                users: [{
                    name: 'Alice',
                    age: 30
                }]
            };
            
            const schema = generateJsonSchema(example);
            
            expect(schema.properties.users).to.deep.equal({
                type: 'array',
                items: {
                    type: 'object',
                    properties: {
                        name: { type: 'string' },
                        age: { type: 'integer' }
                    },
                    required: ['name', 'age']
                }
            });
        });

        it('should handle arrays of primitives', () => {
            const example = {
                tags: ['admin', 'user'],
                numbers: [1, 2, 3]
            };
            
            const schema = generateJsonSchema(example);
            
            expect(schema.properties.tags).to.deep.equal({
                type: 'array',
                items: { type: 'string' }
            });
            
            expect(schema.properties.numbers).to.deep.equal({
                type: 'array',
                items: { type: 'integer' }
            });
        });

        it('should handle custom descriptions', () => {
            const example = { name: 'Alice', age: 30 };
            const descriptions = {
                name: 'Full name of the user',
                age: 'User age in years'
            };
            
            const schema = generateJsonSchema(example, descriptions);
            
            expect(schema.properties.name.description).to.equal('Full name of the user');
            expect(schema.properties.age.description).to.equal('User age in years');
        });

        it('should handle null values', () => {
            const example = { data: null };
            const schema = generateJsonSchema(example);
            
            expect(schema.properties.data).to.deep.equal({ type: 'null' });
        });

        it('should distinguish between integer and float', () => {
            const example = {
                count: 42,
                price: 19.99
            };
            
            const schema = generateJsonSchema(example);
            
            expect(schema.properties.count).to.deep.equal({ type: 'integer' });
            expect(schema.properties.price).to.deep.equal({ type: 'number' });
        });

        it('should handle empty arrays', () => {
            const example = { items: [] };
            const schema = generateJsonSchema(example);
            
            expect(schema.properties.items).to.deep.equal({
                type: 'array',
                items: {}
            });
        });
    });

    describe('Enhanced Descriptor Descriptions', () => {
        it('should support required: false (not in required + nullable)', () => {
            const example = { name: 'Alice', nickname: 'Ali' };
            const descriptions = {
                name: 'Full name',
                nickname: { description: 'Optional nickname', required: false }
            };
            const schema = generateJsonSchema(example, descriptions);

            expect(schema.required).to.deep.equal(['name']);
            expect(schema.properties.nickname).to.deep.equal({
                type: ['string', 'null'],
                description: 'Optional nickname'
            });
            expect(schema.properties.name).to.deep.equal({
                type: 'string',
                description: 'Full name'
            });
        });

        it('should support enum', () => {
            const example = { status: 'active' };
            const descriptions = {
                status: { description: 'Account status', enum: ['active', 'inactive', 'banned'] }
            };
            const schema = generateJsonSchema(example, descriptions);

            expect(schema.properties.status).to.deep.equal({
                type: 'string',
                description: 'Account status',
                enum: ['active', 'inactive', 'banned']
            });
            expect(schema.required).to.deep.equal(['status']);
        });

        it('should make type nullable when enum includes null', () => {
            const example = { sex: 'm' };
            const descriptions = {
                sex: { description: 'Gender', enum: ['m', 'f', null] }
            };
            const schema = generateJsonSchema(example, descriptions);

            expect(schema.properties.sex).to.deep.equal({
                type: ['string', 'null'],
                description: 'Gender',
                enum: ['m', 'f', null]
            });
        });

        it('should support default value', () => {
            const example = { theme: 'light' };
            const descriptions = {
                theme: { description: 'UI theme', default: 'light', enum: ['light', 'dark'] }
            };
            const schema = generateJsonSchema(example, descriptions);

            expect(schema.properties.theme).to.deep.equal({
                type: 'string',
                description: 'UI theme',
                default: 'light',
                enum: ['light', 'dark']
            });
        });

        it('should mix string and descriptor descriptions', () => {
            const example = { name: 'martin', age: 22, sex: 'm' };
            const descriptions = {
                name: { description: 'Name of the actor', required: false },
                age: 'Age of the actor',
                sex: { description: 'Gender', enum: ['m', 'f', null], default: 'm' }
            };
            const schema = generateJsonSchema(example, descriptions);

            expect(schema.required).to.deep.equal(['age', 'sex']);
            expect(schema.properties.name).to.deep.equal({
                type: ['string', 'null'],
                description: 'Name of the actor'
            });
            expect(schema.properties.age).to.deep.equal({
                type: 'integer',
                description: 'Age of the actor'
            });
            expect(schema.properties.sex).to.deep.equal({
                type: ['string', 'null'],
                description: 'Gender',
                enum: ['m', 'f', null],
                default: 'm'
            });
        });

        it('should not apply descriptor as nested descriptions for objects', () => {
            const example = { user: { name: 'Alice', age: 30 } };
            const descriptions = {
                user: { description: 'User details', required: false }
            };
            const schema = generateJsonSchema(example, descriptions);

            expect(schema.required).to.deep.equal([]);
            expect(schema.properties.user.description).to.equal('User details');
            expect(schema.properties.user.properties.name).to.deep.equal({ type: 'string' });
            expect(schema.properties.user.properties.age).to.deep.equal({ type: 'integer' });
        });

        it('should pass nested descriptions correctly for objects', () => {
            const example = { user: { name: 'Alice', age: 30 } };
            const descriptions = {
                user: { name: 'User name', age: 'User age' }
            };
            const schema = generateJsonSchema(example, descriptions);

            expect(schema.properties.user.properties.name).to.deep.equal({
                type: 'string',
                description: 'User name'
            });
            expect(schema.properties.user.properties.age).to.deep.equal({
                type: 'integer',
                description: 'User age'
            });
        });

        it('should handle array descriptions in array format', () => {
            const example = {
                countries: [{ name: 'France', capital: 'Paris' }]
            };
            const descriptions = {
                countries: [{ name: 'Country name', capital: 'Capital city' }]
            };
            const schema = generateJsonSchema(example, descriptions);

            expect(schema.properties.countries.type).to.equal('array');
            expect(schema.properties.countries.items.properties.name.description).to.equal('Country name');
            expect(schema.properties.countries.items.properties.capital.description).to.equal('Capital city');
        });

        it('should handle descriptor for array field itself', () => {
            const example = { tags: ['admin'] };
            const descriptions = {
                tags: { description: 'User tags', required: false }
            };
            const schema = generateJsonSchema(example, descriptions);

            expect(schema.properties.tags.description).to.equal('User tags');
            expect(schema.required).to.deep.equal([]);
        });

        it('should not double-add null to type', () => {
            const example = { status: 'active' };
            const descriptions = {
                status: { required: false, enum: ['active', null] }
            };
            const schema = generateJsonSchema(example, descriptions);

            const nullCount = schema.properties.status.type.filter(t => t === 'null').length;
            expect(nullCount).to.equal(1);
        });
    });

    describe('ModelMix JSON Output', () => {
        let model;

        beforeEach(() => {
            model = ModelMix.new({
                config: { debug: false }
            });
        });

        it('should prepare JSON schema for structured output', async () => {
            const example = {
                countries: [{
                    name: 'France',
                    capital: 'Paris'
                }]
            };
            
            model.gpt52().addText('List 3 countries');
            
            nock('https://api.openai.com')
                .post('/v1/responses')
                .reply(200, testUtils.createMockResponse('openai-responses', JSON.stringify({
                    countries: [
                        { name: 'France', capital: 'Paris' },
                        { name: 'Germany', capital: 'Berlin' },
                        { name: 'Spain', capital: 'Madrid' }
                    ]
                })));

            const result = await model.json(example);
            
            expect(result).to.have.property('countries');
            expect(result.countries).to.be.an('array');
            expect(result.countries).to.have.length(3);
            expect(result.countries[0]).to.have.property('name');
            expect(result.countries[0]).to.have.property('capital');
        });

        it('should send JSON mode and system instructions in Responses API request', async () => {
            const example = {
                countries: [{
                    name: 'France',
                    capital: 'Paris'
                }]
            };

            model.gpt52().addText('Name and capital of 3 South American countries.');

            let capturedBody;
            nock('https://api.openai.com')
                .post('/v1/responses', (body) => {
                    capturedBody = body;
                    return true;
                })
                .reply(200, testUtils.createMockResponse('openai-responses', JSON.stringify({
                    countries: [
                        { name: 'Argentina', capital: 'BUENOS AIRES' },
                        { name: 'Brazil', capital: 'BRASILIA' },
                        { name: 'Colombia', capital: 'BOGOTA' }
                    ]
                })));

            const result = await model.json(example);

            expect(result.countries).to.be.an('array');
            expect(result.countries).to.have.length(3);
            expect(capturedBody).to.be.an('object');
            expect(capturedBody.text).to.be.an('object');
            expect(capturedBody.text.format).to.deep.equal({ type: 'json_object' });
            expect(capturedBody.input).to.be.an('array').that.is.not.empty;
            expect(capturedBody.input[0].role).to.equal('developer');
            expect(capturedBody.input[0].content[0].text).to.include('JSON');
        });

        it('should handle complex nested JSON schema', async () => {
            const example = {
                user: {
                    personal: {
                        name: 'John',
                        age: 25
                    },
                    contact: {
                        email: 'john@example.com',
                        phone: '123-456-7890'
                    },
                    preferences: {
                        notifications: true,
                        theme: 'dark'
                    }
                },
                metadata: {
                    createdAt: '2023-01-01',
                    tags: ['premium', 'verified']
                }
            };

            model.sonnet5().addText('Generate user data');
            
            // Mock the API response
            nock('https://api.anthropic.com')
                .post('/v1/messages')
                .reply(200, {
                    content: [{
                        type: 'text',
                        text: JSON.stringify(example)
                    }]
                });

            const result = await model.json(example);
            
            expect(result.user.personal.name).to.equal('John');
            expect(result.user.contact.email).to.equal('john@example.com');
            expect(result.metadata.tags).to.be.an('array');
            expect(result.metadata.tags).to.deep.equal(['premium', 'verified']);
        });

        it('should handle JSON parsing errors gracefully', async () => {
            model.gpt52().addText('Generate invalid JSON');
            
            nock('https://api.openai.com')
                .post('/v1/responses')
                .reply(200, testUtils.createMockResponse('openai-responses', 'This is not valid JSON'));

            try {
                await model.json({ name: 'test' });
                expect.fail('Should have thrown an error');
            } catch (error) {
                expect(error.message).to.include('JSON');
            }
        });

        it('should auto-wrap top-level array and unwrap on return', async () => {
            model.gpt52().addText('List 3 countries');

            nock('https://api.openai.com')
                .post('/v1/responses')
                .reply(200, testUtils.createMockResponse('openai-responses', JSON.stringify({
                    out: [
                        { name: 'France' },
                        { name: 'Germany' },
                        { name: 'Spain' }
                    ]
                })));

            const result = await model.json([{ name: 'France' }]);

            expect(result).to.be.an('array');
            expect(result).to.have.length(3);
            expect(result[0]).to.have.property('name', 'France');
            expect(result[2]).to.have.property('name', 'Spain');
        });
    });

    describe('Enforced JSON Schema', () => {
        const strict = { type: 'json_schema' };

        function mockOpenAI(route, reply) {
            const bodies = [];
            nock('https://api.openai.com')
                .post(route, body => bodies.push(body))
                .reply(200, reply);
            return bodies;
        }

        it('sends a strict schema through the Responses API', async () => {
            const bodies = mockOpenAI('/v1/responses', testUtils.createMockResponse('openai-responses', '{"users":[{"name":"Ana","nick":null}]}'));

            const result = await ModelMix.new().gpt52().addText('List users').json(
                { users: [{ name: 'Bob', nick: 'bobby' }] },
                { users: [{ nick: { required: false } }] },
                strict
            );

            expect(result).to.deep.equal({ users: [{ name: 'Ana', nick: null }] });
            expect(bodies[0].text.format).to.deep.equal({
                type: 'json_schema',
                name: 'response',
                strict: true,
                schema: {
                    type: 'object',
                    properties: {
                        users: {
                            type: 'array',
                            items: {
                                type: 'object',
                                properties: {
                                    name: { type: 'string' },
                                    nick: { type: ['string', 'null'] }
                                },
                                required: ['name', 'nick'],
                                additionalProperties: false
                            }
                        }
                    },
                    required: ['users'],
                    additionalProperties: false
                }
            });
        });

        it('sends a strict schema through Chat Completions', async () => {
            const bodies = mockOpenAI('/v1/chat/completions', testUtils.createMockResponse('openai', '{"name":"Ana"}'));

            await ModelMix.new().attach('gpt-5.4-mini', new MixOpenAI()).addText('A user').json({ name: 'Bob' }, {}, strict);

            expect(bodies[0].response_format).to.deep.equal({
                type: 'json_schema',
                json_schema: {
                    name: 'response',
                    strict: true,
                    schema: {
                        type: 'object',
                        properties: { name: { type: 'string' } },
                        required: ['name'],
                        additionalProperties: false
                    }
                }
            });
        });

        it('wraps and unwraps top-level arrays', async () => {
            const bodies = mockOpenAI('/v1/responses', testUtils.createMockResponse('openai-responses', '{"out":[{"name":"Ana"}]}'));

            const result = await ModelMix.new().gpt52().addText('List users').json([{ name: 'Bob' }], {}, strict);

            expect(result).to.deep.equal([{ name: 'Ana' }]);
            expect(bodies[0].text.format.schema.required).to.deep.equal(['out']);
        });

        it('keeps the prompt schema unchanged while adapting the enforced one', async () => {
            const bodies = mockOpenAI('/v1/responses', testUtils.createMockResponse('openai-responses', '{"status":null,"at":"10:30"}'));
            const example = { status: 'active', at: '10:30' };
            const descriptions = { status: { required: false, enum: ['active', 'banned'], default: 'active' } };

            await ModelMix.new().gpt52().addText('Status').json(example, descriptions, strict);

            expect(bodies[0].text.format.schema.properties).to.deep.equal({
                status: { type: ['string', 'null'], enum: ['active', 'banned', null] },
                at: { type: 'string', description: 'Time in format HH:MM' }
            });
            expect(bodies[0].input[0].content[0].text)
                .to.include(JSON.stringify(generateJsonSchema(example, descriptions)));
        });

        it('falls back to JSON mode on providers without enforcement', async () => {
            nock('https://api.openai.com').post('/v1/responses').reply(500, { error: { message: 'down' } });
            const bodies = [];
            nock('https://openrouter.ai')
                .post('/api/v1/chat/completions', body => bodies.push(body))
                .reply(200, testUtils.createMockResponse('openai', '{"name":"Ana"}'));

            const result = await ModelMix.new({ mix: { openrouter: true } })
                .gpt52({ config: { apiKey: 'test-key' } })
                .addText('A user')
                .json({ name: 'Bob' }, {}, strict);

            expect(result).to.deep.equal({ name: 'Ana' });
            expect(bodies[0].response_format).to.deep.equal({ type: 'json_object' });
        });

        it('preserves a complete response_format supplied by the caller', async () => {
            const bodies = mockOpenAI('/v1/chat/completions', testUtils.createMockResponse('openai', '{"n":1}'));
            const response_format = { type: 'json_schema', json_schema: { name: 'custom', schema: { type: 'object' } } };

            await ModelMix.new().attach('gpt-5.4-mini', new MixOpenAI({ options: { response_format } })).addText('A number').message();

            expect(bodies[0].response_format).to.deep.equal(response_format);
        });

        for (const [name, example, path] of [
            ['an empty array', { user: { tags: [] } }, 'user.tags[]'],
            ['a null value', { users: [{ nick: null }] }, 'users[].nick'],
            ['an empty object', { meta: {} }, 'meta'],
            ['no example', null, 'example']
        ]) {
            it(`rejects ${name} before calling the provider`, async () => {
                const bodies = mockOpenAI('/v1/responses', testUtils.createMockResponse('openai-responses', '{}'));
                let error;
                try {
                    await ModelMix.new().gpt52().addText('Data').json(example, {}, strict);
                } catch (caught) {
                    error = caught;
                }
                expect(error).to.be.instanceOf(TypeError);
                expect(error.message).to.include(path);
                expect(bodies).to.deep.equal([]);
            });
        }

        it('reports the refusal text from the Responses API', async () => {
            mockOpenAI('/v1/responses', {
                status: 'completed',
                output: [{ type: 'message', content: [{ type: 'refusal', refusal: 'I cannot help with that.' }] }]
            });
            let error;
            try {
                await ModelMix.new().gpt52().addText('Data').json({ name: 'Bob' }, {}, strict);
            } catch (caught) {
                error = caught;
            }
            expect(error.message).to.include('I cannot help with that.');
        });
    });
});
