import { ModelMix } from '../dist/index.js';
try { process.loadEnvFile(); } catch {}

await ModelMix.new().gpt6luna()
    .addImageFromUrl('https://pbs.twimg.com/media/F6-GsjraAAADDGy?format=jpg')
    .addText('describe')
    .stream((data) => { console.log(data.message); });

await ModelMix.new().sonnet55()
    .addImageFromUrl('https://pbs.twimg.com/media/F6-GsjraAAADDGy?format=jpg')
    .addText('describe')
    .stream((data) => { console.log(data.message); });

await ModelMix.new().gemini38flash()
    .addImageFromUrl('https://pbs.twimg.com/media/F6-GsjraAAADDGy?format=jpg')
    .addText('describe')
    .stream((data) => { console.log(data.message); });

await ModelMix.new().sonar()
    .addText('Who is the president of salvador?')
    .stream((data) => { console.log(data.message); });
