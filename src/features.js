import { join } from 'node:path';
import names from './feature-names.json' with { type: 'json' };
import { readConfigObject } from './storage.js';

export function resolveFeatures(settings, disabled = '') {
  const overrides = new Set(disabled.toLowerCase().split(',').map(value => value.trim()));
  return Object.fromEntries(Object.entries(names).map(([name, id]) => [
    name,
    settings?.[name] !== false && settings?.[id] !== false && !overrides.has(id) && !overrides.has(name.toLowerCase()),
  ]));
}

export async function readFeatures(home, disabled = process.env.DSH_SKILLNET_DISABLE_FEATURES || '') {
  const settings = await readConfigObject(join(home, 'skillnet', 'settings.json'), {});
  return resolveFeatures(settings.features, disabled);
}
