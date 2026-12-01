import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
const readme = await readFile(path.join(root, 'README.md'), 'utf8');
const refs = new Set([...readme.matchAll(/(?:src|srcset)="(\.\/assets\/[^"\s]+)"/g)].map(m=>m[1]));
if (!refs.size) throw new Error('No local assets found');
for (const ref of refs) {
  const file = path.resolve(root, ref);
  if (!file.startsWith(path.join(root, 'assets') + path.sep)) throw new Error(`Invalid asset: ${ref}`);
  const info = await stat(file);
  if (!info.isFile() || !info.size) throw new Error(`Empty or invalid asset: ${ref}`);
}
for (const required of ['Welcome to my world','Bienvenue dans mon univers','website-en-light.svg','website-fr-light.svg','social-gitlab-light.svg']) {
  if (!readme.includes(required)) throw new Error(`Missing ${required}`);
}
console.log(`Validated ${refs.size} local asset references (no remote writes).`);
