import { mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { createMutationQueue, readConfigObject, writeJsonAtomic } from '../storage.js';

export const validWorkspaceState = state => state.libraries === undefined || Array.isArray(state.libraries) &&
  state.libraries.every(item => item && typeof item.id === 'string' && typeof item.sourcePath === 'string');

export function createWorkspaceState(root) {
  function read(name, fallback) {
    return readConfigObject(join(root, name), fallback, name === 'workspace.json' ? validWorkspaceState : undefined);
  }
  async function save(name, value) {
    const path = join(root, name);
    await mkdir(dirname(path), { recursive: true });
    await writeJsonAtomic(path, value, 2);
  }
  return { read, save, serial: createMutationQueue() };
}
