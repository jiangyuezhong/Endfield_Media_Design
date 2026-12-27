import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const TOOLS = process.env.EFMD_TOOLS_DIR || path.join(ROOT, 'tools');
const JDK = process.env.JAVA_HOME || path.join(TOOLS, 'jdk', 'jdk-17.0.21+9');
const SDK = process.env.ANDROID_SDK_ROOT || process.env.ANDROID_HOME || path.join(TOOLS, 'android-sdk');
const BT_ROOT = path.join(SDK, 'build-tools');
const btVersions = fs.existsSync(BT_ROOT)
  ? fs.readdirSync(BT_ROOT).filter((n) => /^\d+\.\d+\.\d+$/.test(n)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
  : [];
const BT = path.join(BT_ROOT, btVersions.at(-1) || '35.0.0');
const platform = process.env.ANDROID_PLATFORM || 'android-35';
const ANDROID_JAR = path.join(SDK, 'platforms', platform, 'android.jar');
const ANDROID = path.join(ROOT, 'android');
const BUILD = path.join(ANDROID, 'build');
const DIST = path.join(ROOT, 'dist');
const PUBLIC_DOWNLOAD = path.join(ROOT, 'public', 'download');
const APK = path.join(DIST, 'EFMD-Archive.apk');
const KEYSTORE = path.join(ANDROID, 'debug.keystore');

const exe = (p) => path.join(JDK, 'bin', p);
const env = { ...process.env, JAVA_HOME: JDK, PATH: `${path.join(JDK, 'bin')};${process.env.PATH || ''}` };
const run = (cmd, args, opts = {}) => {
  console.log('>', path.basename(cmd), args.join(' '));
  execFileSync(cmd, args, { stdio: 'inherit', env, ...opts });
};

function requireFile(p, label) {
  if (!fs.existsSync(p)) {
    console.error(`missing ${label}: ${p}`);
    process.exit(1);
  }
}

requireFile(ANDROID_JAR, 'android.jar');
requireFile(path.join(BT, 'aapt2.exe'), 'aapt2');
requireFile(path.join(BT, 'd8.bat'), 'd8');
requireFile(path.join(BT, 'zipalign.exe'), 'zipalign');
requireFile(path.join(BT, 'apksigner.bat'), 'apksigner');
requireFile(exe('javac.exe'), 'javac');
requireFile(path.join(ANDROID, 'assets', 'discovery.html'), 'discovery.html');
requireFile(path.join(ANDROID, 'res', 'mipmap-xxxhdpi', 'ic_launcher.png'), 'launcher icon');

await fsp.rm(BUILD, { recursive: true, force: true });
await fsp.mkdir(path.join(BUILD, 'classes'), { recursive: true });
await fsp.mkdir(path.join(BUILD, 'dex'), { recursive: true });
await fsp.mkdir(path.join(BUILD, 'stage'), { recursive: true });
await fsp.mkdir(DIST, { recursive: true });
await fsp.mkdir(PUBLIC_DOWNLOAD, { recursive: true });

// 1. resources
run(path.join(BT, 'aapt2.exe'), ['compile', '--dir', path.join(ANDROID, 'res'), '-o', path.join(BUILD, 'res.zip')]);
run(path.join(BT, 'aapt2.exe'), [
  'link',
  '-o', path.join(BUILD, 'unsigned.apk'),
  '-I', ANDROID_JAR,
  '--manifest', path.join(ANDROID, 'AndroidManifest.xml'),
  '-R', path.join(BUILD, 'res.zip'),
  '--auto-add-overlay',
  '--min-sdk-version', '23',
  '--target-sdk-version', '35',
  '--version-code', '3',
  '--version-name', '1.2.0',
]);

// 2. java -> dex
const javaFiles = [];
async function collect(dir) {
  for (const entry of await fsp.readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) await collect(full);
    else if (entry.name.endsWith('.java')) javaFiles.push(full);
  }
}
await collect(path.join(ANDROID, 'src'));
run(exe('javac.exe'), [
  '-encoding', 'UTF-8',
  '-source', '11',
  '-target', '11',
  '-classpath', ANDROID_JAR,
  '-d', path.join(BUILD, 'classes'),
  ...javaFiles,
]);
const classFiles = [];
async function collectClasses(dir) {
  for (const entry of await fsp.readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) await collectClasses(full);
    else if (entry.name.endsWith('.class')) classFiles.push(full);
  }
}
await collectClasses(path.join(BUILD, 'classes'));
run('cmd.exe', ['/c', path.join(BT, 'd8.bat'), '--lib', ANDROID_JAR, '--min-api', '23', '--output', path.join(BUILD, 'dex'), ...classFiles]);

// 3. assets + dex into the resource apk
await fsp.cp(path.join(ANDROID, 'assets'), path.join(BUILD, 'stage', 'assets'), { recursive: true });
run(exe('jar.exe'), [
  'uf0', path.join(BUILD, 'unsigned.apk'),
  '-C', path.join(BUILD, 'dex'), 'classes.dex',
  '-C', path.join(BUILD, 'stage'), 'assets',
]);

// 4. align + sign
run(path.join(BT, 'zipalign.exe'), ['-f', '4', path.join(BUILD, 'unsigned.apk'), path.join(BUILD, 'aligned.apk')]);

if (!fs.existsSync(KEYSTORE)) {
  run(exe('keytool.exe'), [
    '-genkeypair',
    '-keystore', KEYSTORE,
    '-storepass', 'android',
    '-alias', 'androiddebugkey',
    '-keypass', 'android',
    '-dname', 'CN=Android Debug,O=Android,C=US',
    '-keyalg', 'RSA',
    '-keysize', '2048',
    '-validity', '10000',
  ]);
}

run('cmd.exe', [
  '/c', path.join(BT, 'apksigner.bat'), 'sign',
  '--ks', KEYSTORE,
  '--ks-key-alias', 'androiddebugkey',
  '--ks-pass', 'pass:android',
  '--key-pass', 'pass:android',
  '--out', APK,
  path.join(BUILD, 'aligned.apk'),
]);
run('cmd.exe', ['/c', path.join(BT, 'apksigner.bat'), 'verify', '--verbose', '--print-certs', APK]);

await fsp.copyFile(APK, path.join(PUBLIC_DOWNLOAD, 'EFMD-Archive.apk'));
const size = (await fsp.stat(APK)).size;
console.log(`\nAPK ${APK} (${(size / 1024 / 1024).toFixed(2)} MB)`);
console.log(`web copy ${path.join(PUBLIC_DOWNLOAD, 'EFMD-Archive.apk')}`);
