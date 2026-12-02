import { resolve } from 'node:path';

export const pathKey = path => process.platform === 'win32' ? path.toLowerCase() : path;
export const samePath = (a, b) => pathKey(resolve(a)) === pathKey(resolve(b));
export const matchesPath = (a, b) => Boolean(a && b) && samePath(a, b);
