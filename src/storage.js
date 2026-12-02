import { randomUUID } from 'node:crypto';
import { rename, writeFile } from 'node:fs/promises';

export function createMutationQueue() {
  let tail = Promise.resolve();
  return operation => {
    const result = tail.then(operation);
    tail = result.catch(() => {});
    return result;
  };
}

// Callers prepare and validate the parent directory before publishing a record.
export async function writeJsonAtomic(path, value, indent) {
  const temporary = path + '.' + randomUUID() + '.tmp';
  await writeFile(temporary, JSON.stringify(value, null, indent));
  await rename(temporary, path);
}
