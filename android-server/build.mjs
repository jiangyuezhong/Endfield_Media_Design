import fs from 'node:fs';
import path from 'node:path';
import { build } from '../RhineLab/node_modules/esbuild/lib/main.js';
await build({
  entryPoints: ['server/index.js'],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node18',
  outfile: 'android-server/project/server.cjs',
  alias: { sharp: './android-server/sharp-stub.cjs' },
  define: { 'import.meta.url': '"file:///android"' },
  logLevel: 'warning',
});
let code = fs.readFileSync('android-server/project/server.cjs', 'utf8');
code = code.replace('var ID_START = /^[$_\\p{ID_Start}]$/u;', 'var ID_START = /^[$_A-Za-z]$/;');
code = code.replace('var ID_CONTINUE = /^[$\\u200c\\u200d\\p{ID_Continue}]$/u;', 'var ID_CONTINUE = /^[$_A-Za-z0-9]$/;');
code = code.replace('var ID = /^[$_\\p{ID_Start}][$\\u200c\\u200d\\p{ID_Continue}]*$/u;', 'var ID = /^[$_A-Za-z][$_A-Za-z0-9]*$/;');
fs.writeFileSync('android-server/project/server.cjs', code);
console.log('built (ascii route regex fallback)');

// Plugins are NOT bundled into the APK: they ship separately in plugins/ and are
// installed from the admin page (127.0.0.1:8788) after the server is running.
const extensionDir = path.join('android-server', 'project', 'extensions');
fs.rmSync(extensionDir, { recursive: true, force: true });
fs.mkdirSync(extensionDir, { recursive: true });
fs.copyFileSync(path.join('extensions', 'README.md'), path.join(extensionDir, 'README.md'));
console.log('extensions left empty for mobile (install from plugins/)');

// Always refresh the web UI inside the phone project so APK assets never go stale.
fs.rmSync(path.join('android-server', 'project', 'public'), { recursive: true, force: true });
// Sample theme packages are optional downloads, never part of the APK payload.
const notSampleThemes = (src) => {
  const rel = path.relative('public', src).replace(/\\/g, '/');
  return rel !== 'themes-samples' && !rel.startsWith('themes-samples/');
};
fs.cpSync('public', path.join('android-server', 'project', 'public'), { recursive: true, filter: notSampleThemes });
if (fs.existsSync(path.join('android-server', 'project', 'public', 'themes-samples'))) {
  throw new Error('themes-samples must not be bundled into the server APK');
}
console.log('public refreshed for mobile (sample themes excluded)');
