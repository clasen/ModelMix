/** Synthetic music clips for demo/music.js, rendered as 16-bit mono WAV without dependencies. */

const SAMPLE_RATE = 16000;
const ATTACK = 0.01;
const RELEASE = 0.05;
const TAIL = 0.2;

/** MIDI note numbers. */
const C4 = 60;
const E4 = 64;
const G4 = 67;
const C5 = 72;
const C_MAJOR = [60, 62, 64, 65, 67, 69, 71, 72];

/** direction: 'ascending' or 'descending'. One octave of the C major scale. */
export function scale(direction) {
    const pitches = direction === 'ascending' ? C_MAJOR : C_MAJOR.toReversed();
    return render(pitches.map((midi, i) => ({ at: i * 0.4, duration: 0.35, midi, gain: 0.6 })));
}

/** A steady pulse of short identical notes at the given tempo, about six seconds long. */
export function pulse(bpm) {
    const beat = 60 / bpm;
    return render(Array.from({ length: Math.round(6 / beat) }, (_, i) => ({ at: i * beat, duration: 0.1, midi: C4, gain: 0.7 })));
}

/** quality: 'major' or 'minor'. A C triad, first as an arpeggio and then held as a chord. */
export function triad(quality) {
    const pitches = [C4, quality === 'major' ? E4 : E4 - 1, G4];
    return render([
        ...pitches.map((midi, i) => ({ at: i * 0.4, duration: 0.35, midi, gain: 0.5 })),
        ...pitches.map(midi => ({ at: 1.4, duration: 1.6, midi, gain: 0.3 })),
    ]);
}

/** Four bars at 120 BPM with a louder, higher note on the first beat of each bar. */
export function bars(beatsPerBar) {
    return render(Array.from({ length: beatsPerBar * 4 }, (_, i) => {
        const downbeat = i % beatsPerBar === 0;
        return { at: i * 0.5, duration: 0.12, midi: downbeat ? C5 : C4, gain: downbeat ? 0.8 : 0.3 };
    }));
}

/** direction: 'louder' or 'quieter'. The same note eight times, its volume changing tenfold. */
export function swell(direction) {
    const gains = Array.from({ length: 8 }, (_, i) => 0.08 * 10 ** (i / 7));
    if (direction === 'quieter') gains.reverse();
    return render(gains.map((gain, i) => ({ at: i * 0.4, duration: 0.35, midi: E4, gain })));
}

/** Two notes held together, the upper one the given number of semitones above C4. */
export function interval(semitones) {
    return render([C4, C4 + semitones].map(midi => ({ at: 0, duration: 2, midi, gain: 0.4 })));
}

/** The same note played `count` times with silence in between. */
export function repeated(count) {
    return render(Array.from({ length: count }, (_, i) => ({ at: i * 0.6, duration: 0.3, midi: G4, gain: 0.6 })));
}

/** notes: [{ at, duration, midi, gain }], times in seconds. */
function render(notes) {
    const seconds = Math.max(...notes.map(n => n.at + n.duration)) + TAIL;
    const samples = new Float64Array(Math.ceil(seconds * SAMPLE_RATE));
    for (const { at, duration, midi, gain } of notes) {
        const start = Math.round(at * SAMPLE_RATE);
        const frequency = 440 * 2 ** ((midi - 69) / 12);
        for (let i = 0; i < duration * SAMPLE_RATE; i++) {
            const t = i / SAMPLE_RATE;
            const envelope = Math.min(1, t / ATTACK, (duration - t) / RELEASE);
            const phase = 2 * Math.PI * frequency * t;
            samples[start + i] += gain * envelope * (Math.sin(phase) + 0.4 * Math.sin(2 * phase) + 0.2 * Math.sin(3 * phase)) / 1.6;
        }
    }
    return encodeWAV(samples);
}

function encodeWAV(samples) {
    const wav = Buffer.alloc(44 + samples.length * 2);
    wav.write('RIFF', 0, 'latin1');
    wav.writeUInt32LE(wav.length - 8, 4);
    wav.write('WAVEfmt ', 8, 'latin1');
    wav.writeUInt32LE(16, 16);
    wav.writeUInt16LE(1, 20);
    wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(SAMPLE_RATE, 24);
    wav.writeUInt32LE(SAMPLE_RATE * 2, 28);
    wav.writeUInt16LE(2, 32);
    wav.writeUInt16LE(16, 34);
    wav.write('data', 36, 'latin1');
    wav.writeUInt32LE(samples.length * 2, 40);
    samples.forEach((sample, i) => {
        if (Math.abs(sample) > 1) throw new RangeError(`Sample ${i} clips at ${sample}`);
        wav.writeInt16LE(Math.round(sample * 32767), 44 + i * 2);
    });
    return wav;
}
