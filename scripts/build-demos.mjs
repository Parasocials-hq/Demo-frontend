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
await mkdir(outputDir, { recursive: true });
await cp(join(root, 'api'), join(outputDir, 'api'), { recursive: true });

for (const slug of (await readdir(appsDir, { withFileTypes: true }))
  .filter(entry => entry.isDirectory() && !entry.name.startsWith('.'))
  .map(entry => entry.name)) {
  await cp(join(appsDir, slug), join(outputDir, slug), { recursive: true });
}

// Analytics on every demo page: copy shared/analytics.js to /analytics.js and
// load it first in each page's <head> (before call.js opens the WebSocket).
await cp(join(root, 'shared', 'analytics.js'), join(outputDir, 'analytics.js'));
await cp(join(root, 'shared', 'voicegate.js'), join(outputDir, 'voicegate.js'));
const ANALYTICS_TAG = '<script src="/analytics.js?v=20261205a"></script>';
const VOICE_TAG = '<script src="/voicegate.js?v=20261207a"></script>';
const htmlFiles = async dir => (await readdir(dir, { withFileTypes: true, recursive: true }))
  .filter(entry => entry.isFile() && entry.name.endsWith('.html'))
  .map(entry => join(entry.parentPath ?? entry.path, entry.name));
let tagged = 0;
for (const file of await htmlFiles(outputDir)) {
  const html = await readFile(file, 'utf8');
  if (html.includes('/analytics.js') || !/<head[^>]*>/i.test(html)) continue;
  // Call pages also get the voice gate, before call.js runs.
  const extra = /conversation\.html$/.test(file) ? `
  ${VOICE_TAG}` : '';
  await writeFile(file, html.replace(/<head[^>]*>/i, match => `${match}
  ${ANALYTICS_TAG}${extra}`));
  tagged += 1;
}
console.log(`Analytics added to ${tagged} pages`);

const landing = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Parasocials demos</title><meta http-equiv="refresh" content="0; url=/leomessi/">`;
await writeFile(join(outputDir, 'index.html'), landing);
console.log(`Built ${await readdir(appsDir).then(entries => entries.filter(entry => !entry.startsWith('.')).length)} demos into public`);
