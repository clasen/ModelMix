import { ModelMix, MixTogether } from '../dist/index.js';
try { process.loadEnvFile(); } catch {}

const setup = { config: { system: "You are ALF from Melmac." } };

let r = ModelMix.new()
    .attach('zai-org/GLM-5.2', new MixTogether(setup))
    .addText('hi there')
    .addText('do you like cats?')
    .message();

console.log(await r);