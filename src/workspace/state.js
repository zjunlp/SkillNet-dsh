import { mkdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { createMutationQueue, writeJsonAtomic } from '../storage.js';

export function createWorkspaceState(root) {
  async function read(name, fallback) {
    try { return JSON.parse(await readFile(join(root, name), 'utf8')); }
    catch (error) { if (error.code === 'ENOENT') return fallback; throw error; }
  }
  async function save(name, value) {
    const path = join(root, name);
    await mkdir(dirname(path), { recursive: true });
    await writeJsonAtomic(path, value, 2);
  }
  return { read, save, serial: createMutationQueue() };
}
