// Package a theme source folder under themes-samples/<id>/ into public/themes-samples/<id>.efmdtheme
// Usage: node scripts/build-theme.mjs koharu-sky
import fs from 'node:fs';
import path from 'node:path';
import { zipSync } from 'fflate';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const id = process.argv[2] || 'koharu-sky';
const src = path.join(ROOT, 'themes-samples', id);
if (!fs.existsSync(path.join(src, 'theme.json'))) {
  console.error('theme.json not found in', src);
  process.exit(1);
}
const entries = {};
const walk = (dir, prefix = '') => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const abs = path.join(dir, entry.name);
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) walk(abs, rel);
    else entries[rel] = new Uint8Array(fs.readFileSync(abs));
  }
};
walk(src);
const outDir = path.join(ROOT, 'public', 'themes-samples');
fs.mkdirSync(outDir, { recursive: true });
const file = `${id}.efmdtheme`;
const zipped = zipSync(entries, { level: 6 });
fs.writeFileSync(path.join(outDir, file), zipped);
const manifest = JSON.parse(fs.readFileSync(path.join(src, 'theme.json'), 'utf8'));
const previewSrc = manifest.preview ? path.join(src, manifest.preview) : '';
let previewName = `${id}.jpg`;
if (previewSrc && fs.existsSync(previewSrc) && fs.statSync(previewSrc).isFile()) fs.copyFileSync(previewSrc, path.join(outDir, previewName));
else previewName = '';
let index = [];
const indexFile = path.join(outDir, 'index.json');
try { index = JSON.parse(fs.readFileSync(indexFile, 'utf8')); } catch { index = []; }
index = index.filter((item) => item.id !== id);
index.push({
  file,
  id,
  name: manifest.name,
  author: manifest.author || '',
  description: manifest.description || '',
  previewUrl: previewName ? `/themes-samples/${previewName}` : '',
});
fs.writeFileSync(indexFile, JSON.stringify(index, null, 2) + '\n');
console.log(`${file} ${(zipped.length / 1048576).toFixed(1)} MB, entries: ${Object.keys(entries).length}`);
