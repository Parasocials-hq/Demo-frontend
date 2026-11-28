import { cp, access } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const slug = process.argv[2]?.toLowerCase().trim();
if (!slug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
  console.error('Usage: npm run add-creator -- <creator-slug>');
  process.exit(1);
}
const source = join(root, 'apps', 'creator-template');
const destination = join(root, 'apps', slug);
try { await access(destination); console.error(`Already exists: apps/${slug}`); process.exit(1); } catch {}
await cp(source, destination, { recursive: true });
console.log(`Created apps/${slug}`);
console.log('Next: use the creator-social-frontend skill with the creator URL/reference to customize it.');
