import { cp, mkdir, rm, readdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const appsDir = join(root, 'apps');
const outputDir = join(root, 'public');

if (process.argv.includes('--clean')) {
  await rm(outputDir, { recursive: true, force: true });
  process.exit(0);
}

await rm(outputDir, { recursive: true, force: true });
await mkdir(join(outputDir, 'demos'), { recursive: true });
await cp(join(root, 'api'), join(outputDir, 'api'), { recursive: true });

for (const slug of (await readdir(appsDir, { withFileTypes: true }))
  .filter(entry => entry.isDirectory() && !entry.name.startsWith('.'))
  .map(entry => entry.name)) {
  await cp(join(appsDir, slug), join(outputDir, 'demos', slug), { recursive: true });
}

const landing = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Parasocials demos</title><meta http-equiv="refresh" content="0; url=/demos/leomessi/">`;
await writeFile(join(outputDir, 'index.html'), landing);
console.log(`Built ${await readdir(join(outputDir, 'demos')) .then(entries => entries.length)} demos into public/demos`);
