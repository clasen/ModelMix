import { ModelMix, MixOpenAI, MixOpenRouter } from '../dist/index.js';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { bars, interval, pulse, repeated, scale, swell, triad } from './music-clips.js';

try { process.loadEnvFile(); } catch {}

// Music understanding benchmark: each model hears a clip and picks one option; answers are graded against a known one.
// node demo/music.js [model …]                      synthetic clips
// node demo/music.js --tracks <dir> [--ambient <dir>]  real tracks named "<Camelot key> - <BPM> - <title>", cut with ffmpeg
const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { tracks: { type: 'string' }, ambient: { type: 'string' } },
});

const MODELS = {
    gemini38flash: mix => mix.gemini38flash(),
    gemini4carbon: mix => mix.gemini4carbon(),
    'gpt-audio-1.5': mix => mix.attach('gpt-audio-1.5', new MixOpenAI()),
    'qwen3.8-omni-flash': mix => mix.attach('qwen/qwen3.8-omni-flash', new MixOpenRouter()),
    'voxtral-small': mix => mix.attach('mistralai/voxtral-small-24b-2507', new MixOpenRouter()),
    museWonder10: mix => mix.museWonder10(),
};
const CLIP_SECONDS = 20;
const TRACKS_PER_CLASS = 20;
const CONCURRENCY = 4;

const DIRECTION = { ascending: 'Each note is higher than the one before', descending: 'Each note is lower than the one before', flat: 'Every note has the same pitch' };
const PULSE = { slow: 'About 60 beats per minute', moderate: 'About 110 beats per minute', fast: 'About 180 beats per minute' };
const MODE = { major: 'Major', minor: 'Minor' };
const METER = { triple: 'Three beats per bar, like a waltz', quadruple: 'Four beats per bar, like a march' };
const DYNAMICS = { louder: 'It gets louder', quieter: 'It gets quieter', steady: 'The volume stays the same' };
const CLASH = { consonant: 'The two notes blend', dissonant: 'The two notes clash' };
const TEMPO = { slow: 'Slow, under 105 beats per minute', fast: 'Fast, 128 beats per minute or more' };
const STYLE = { ambient: 'Ambient: atmospheric, no steady drum beat', dance: 'Dance music with a steady drum beat' };

const synthetic = (id, category, clip, question, options, expected) =>
    ({ id, category, clip, context: 'The audio is a short synthesized music clip.', question, options, expected });
const direction = (id, clip, expected) => synthetic(id, 'direction', clip, 'How does the pitch of the melody move?', DIRECTION, expected);
const pulseOf = (id, clip, expected) => synthetic(id, 'pulse', clip, 'How fast is the pulse?', PULSE, expected);
const chord = (id, clip, expected) => synthetic(id, 'chord', clip, 'Is the chord major or minor?', MODE, expected);
const meter = (id, clip, expected) => synthetic(id, 'meter', clip, 'The first beat of each bar is accented. What is the meter?', METER, expected);
const dynamics = (id, clip, expected) => synthetic(id, 'dynamics', clip, 'How does the volume change over the clip?', DYNAMICS, expected);
const clash = (id, clip, expected) => synthetic(id, 'interval', clip, 'Two notes sound together. Do they blend or clash?', CLASH, expected);
const count = (id, clip, expected) => synthetic(id, 'count', clip, 'How many notes are played?', { 2: 'Two', 3: 'Three', 4: 'Four', 5: 'Five' }, expected);

function syntheticCases() {
    return [
        direction('scale-ascending', scale('ascending'), 'ascending'),
        direction('scale-descending', scale('descending'), 'descending'),
        pulseOf('pulse-slow', pulse(60), 'slow'),
        pulseOf('pulse-fast', pulse(180), 'fast'),
        chord('chord-major', triad('major'), 'major'),
        chord('chord-minor', triad('minor'), 'minor'),
        meter('meter-waltz', bars(3), 'triple'),
        meter('meter-march', bars(4), 'quadruple'),
        dynamics('crescendo', swell('louder'), 'louder'),
        dynamics('decrescendo', swell('quieter'), 'quieter'),
        clash('perfect-fifth', interval(7), 'consonant'),
        clash('minor-second', interval(1), 'dissonant'),
        count('three-notes', repeated(3), '3'),
        count('five-notes', repeated(5), '5'),
    ];
}

const AUDIO = /\.(wav|aiff?|mp3|flac|m4a)$/i;
const walk = dir => readdirSync(dir, { withFileTypes: true }).flatMap(entry =>
    entry.isDirectory() ? walk(path.join(dir, entry.name)) : AUDIO.test(entry.name) ? [path.join(dir, entry.name)] : []);
const spread = (list, n) => (list.length <= n ? list : Array.from({ length: n }, (_, i) => list[Math.floor(i * list.length / n)]));

/** A mono 16 kHz WAV excerpt taken 40% into the track, cached in the temp directory. */
function excerpt(file) {
    const cache = path.join(os.tmpdir(), 'modelmix-music-clips');
    mkdirSync(cache, { recursive: true });
    const wav = path.join(cache, `${createHash('sha1').update(`${file}:${CLIP_SECONDS}`).digest('hex').slice(0, 16)}.wav`);
    if (!existsSync(wav)) {
        const duration = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]).toString());
        execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', String(duration * 0.4), '-t', String(CLIP_SECONDS), '-i', file, '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', wav]);
    }
    return readFileSync(wav);
}

function trackCases(tracksDir, ambientDir) {
    const labeled = [...new Map(walk(tracksDir).sort().flatMap(file => {
        const match = path.basename(file).match(/^\d{1,2}([AB]) - (\d{2,3}) - (.*)\.\w+$/);
        return match ? [[match[3], { file, mode: match[1] === 'A' ? 'minor' : 'major', bpm: Number(match[2]) }]] : [];
    })).values()];
    const club = labeled.filter(track => track.bpm >= 118 && track.bpm <= 126);
    const real = (category, question, options) => (track, expected) => ({
        id: path.basename(track.file), category, clip: excerpt(track.file),
        context: 'The audio is an excerpt of a music track.', question, options, expected,
    });
    const tempo = real('tempo', 'How fast is the beat of this track?', TEMPO);
    const mode = real('mode', 'Is this track in a major or a minor key?', MODE);
    const style = real('style', 'What kind of music is this?', STYLE);
    return [
        ...spread(labeled.filter(track => track.bpm <= 105), TRACKS_PER_CLASS).map(track => tempo(track, 'slow')),
        ...spread(labeled.filter(track => track.bpm >= 128), TRACKS_PER_CLASS).map(track => tempo(track, 'fast')),
        ...spread(club.filter(track => track.mode === 'minor'), TRACKS_PER_CLASS).map(track => mode(track, 'minor')),
        ...spread(club.filter(track => track.mode === 'major'), TRACKS_PER_CLASS).map(track => mode(track, 'major')),
        ...(ambientDir ? [
            ...spread(walk(ambientDir).sort(), TRACKS_PER_CLASS).map(file => style({ file }, 'ambient')),
            ...spread(club, TRACKS_PER_CLASS).map(track => style(track, 'dance')),
        ] : []),
    ];
}

/** The single option the reply names, by key or by its description, or null when it names none or several. */
function pick(reply, options) {
    const text = reply.trim().toLowerCase();
    const mentions = phrase => new RegExp(`(^|[^a-z0-9])${phrase.toLowerCase()}([^a-z0-9]|$)`).test(text);
    const named = Object.entries(options).filter(([key, description]) => mentions(key) || mentions(description)).map(([key]) => key);
    return named.length === 1 ? named[0] : null;
}

async function answer(attach, item) {
    const prompt = `${item.context}\n${item.question}\n${Object.entries(item.options).map(([key, text]) => `- ${key}: ${text}`).join('\n')}\nReply with only the option name.`;
    const startedAt = performance.now();
    try {
        const reply = await attach(ModelMix.new({ config: { debug: 0 } })).addText(prompt).addAudioFromBuffer(item.clip).message();
        return { actual: pick(reply, item.options), reply: reply.trim().slice(0, 200), elapsedMs: Math.round(performance.now() - startedAt) };
    } catch (error) {
        return { error: error.details?.error?.message ?? error.message };
    }
}

const names = positionals.length ? positionals : Object.keys(MODELS);
const unknown = names.filter(name => !MODELS[name]);
if (unknown.length) {
    console.error(`Unknown model: ${unknown.join(', ')}. Available: ${Object.keys(MODELS).join(', ')}`);
    process.exit(1);
}
const cases = values.tracks ? trackCases(values.tracks, values.ambient) : syntheticCases();
console.log(`Music benchmark: ${names.length} models, ${cases.length} clips each.`);

const results = [];
for (const name of names) {
    const queue = [...cases];
    await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
        for (let item; (item = queue.shift());) {
            const { clip, options, context, question, ...labels } = item;
            results.push({ model: name, ...labels, ...(await answer(MODELS[name], item)) });
        }
    }));
    const done = results.filter(result => result.model === name);
    console.log(`${name}: ${done.filter(result => result.actual === result.expected).length}/${done.length} correct, ${done.filter(result => result.error).length} errors`);
}

const categories = [...new Set(cases.map(item => item.category))];
const rate = rows => (rows.length ? `${Math.round(100 * rows.filter(row => row.actual === row.expected).length / rows.length)}%` : '–');
console.table(Object.fromEntries(names.map(name => {
    const rows = results.filter(result => result.model === name && !result.error);
    return [name, {
        ...Object.fromEntries(categories.map(category => [category, rate(rows.filter(row => row.category === category))])),
        all: rate(rows),
        unparsed: rows.filter(row => row.actual === null).length,
        errors: results.filter(result => result.model === name && result.error).length,
    }];
})));

const errors = [...new Set(results.filter(result => result.error).map(result => `${result.model}: ${result.error}`))];
if (errors.length) console.log(`Errors\n${errors.join('\n')}`);

const resultsDirectory = path.join(path.dirname(fileURLToPath(import.meta.url)), 'results', new Date().toISOString().replace(/[:.]/g, '-'));
await mkdir(resultsDirectory, { recursive: true });
await writeFile(path.join(resultsDirectory, 'music.json'), `${JSON.stringify({ models: names, results }, null, 2)}\n`, 'utf8');
console.log(`Full report saved to ${resultsDirectory}/music.json`);
