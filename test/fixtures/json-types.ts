import { ModelMix } from '../../dist/index';

async function readNames(model: ModelMix): Promise<string[]> {
    const rows = await model.json([{ name: '' }]);
    const row = await model.json({ name: '' });
    return rows.map(entry => entry.name || row.name);
}
