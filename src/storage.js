import { randomUUID } from 'node:crypto';
import { readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { setTimeout } from 'node:timers/promises';

export function createMutationQueue() {
  let tail = Promise.resolve();
  return operation => {
    const result = tail.then(operation);
    tail = result.catch(() => {});
    return result;
  };
}

export function parseConfigObject(text, path, validate = () => true) {
  let value;
  try {
    value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(text));
  } catch { /* Report the file without including its contents. */ }
  if (!value || typeof value !== 'object' || Array.isArray(value) || !validate(value)) {
    throw Object.assign(new Error(`无法读取 SkillNet 的 ${basename(path)}：${path}。请修复 JSON，或先备份该文件再移出此目录并重新配置。`),
      { code: 'INVALID_CONFIG' });
  }
  return value;
}

export async function readConfigObject(path, fallback, validate) {
  try { return parseConfigObject(await readFile(path), path, validate); }
  catch (error) { if (error.code === 'ENOENT') return fallback; throw error; }
}

// Antivirus and indexers can briefly hold a file open during a Windows rename.
async function retryFileMutation(operation) {
  for (const delay of [25, 50, 100, 0]) {
    try { await operation(); return; }
    catch (error) {
      if (!delay || process.platform !== 'win32' || !['EPERM', 'EBUSY', 'EACCES'].includes(error.code)) throw error;
      await setTimeout(delay);
    }
  }
}

export const replaceFile = (temporary, path) => retryFileMutation(() => rename(temporary, path));

// Callers prepare and validate the parent directory before publishing a record.
export async function writeJsonAtomic(path, value, indent) {
  const temporary = path + '.' + randomUUID() + '.tmp';
  try {
    await writeFile(temporary, JSON.stringify(value, null, indent), { flag: 'wx' });
    await replaceFile(temporary, path);
  } finally {
    await retryFileMutation(() => unlink(temporary)).catch(() => {});
  }
}
