import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TOOLS = process.env.EFMD_TOOLS_DIR || path.join(ROOT, 'tools');
const SDK = process.env.ANDROID_SDK_ROOT || process.env.ANDROID_HOME || path.join(TOOLS, 'android-sdk');
const BUILD = path.join(ROOT, 'android-server', 'build');
const SRC = path.join(ROOT, 'android-server', 'src');
const RES = path.join(ROOT, 'android-server', 'res');
const ASSETS = path.join(ROOT, 'android-server', 'assets');
const PROJECT = path.join(ROOT, 'android-server', 'project');
const JNI = path.join(ROOT, 'android-server', 'jni', 'arm64-v8a');
const OUT = path.join(ROOT, 'dist', 'EFMD-Server.apk');
const ANDROID_JAR = path.join(SDK, 'platforms', 'android-35', 'android.jar');
const BUILD_TOOLS = path.join(SDK, 'build-tools', '35.0.0');
const JDK = process.env.JAVA_HOME || path.join(TOOLS, 'jdk', 'jdk-17.0.21+9');
const KEYSTORE = path.join(ROOT, 'android', 'debug.keystore');

const run = (bin, args) => {
  console.log(`> ${path.basename(bin)} ${args.join(' ')}`);
  const env = { ...process.env, JAVA_HOME: JDK, PATH: `${path.join(JDK, 'bin')};${process.env.PATH}` };
  if (bin.toLowerCase().endsWith('.bat')) execFileSync('cmd.exe', ['/c', bin, ...args], { stdio: 'inherit', env });
  else execFileSync(bin, args, { stdio: 'inherit', env });
};

fs.rmSync(BUILD, { recursive: true, force: true });
fs.mkdirSync(BUILD, { recursive: true });
fs.mkdirSync(ASSETS, { recursive: true });

fs.mkdirSync(path.join(PROJECT, 'dist'), { recursive: true });
fs.copyFileSync(path.join(ROOT, 'dist', 'EFMD-Archive.apk'), path.join(PROJECT, 'dist', 'EFMD-Archive.apk'));

// Build node bundle fresh, then stage node project assets (server bundle + web UI + v3).
execFileSync(process.execPath, [path.join(ROOT, 'android-server', 'build.mjs')], { stdio: 'inherit', cwd: ROOT });
const assetProject = path.join(ASSETS, 'nodejs-project');
fs.rmSync(assetProject, { recursive: true, force: true });
fs.cpSync(PROJECT, assetProject, { recursive: true });
// Package the project as one asset zip; Android AssetManager and zip paths use forward slashes.
execFileSync(process.execPath, [path.join(ROOT, 'android-server', 'zip-project.mjs'), PROJECT, path.join(ASSETS, 'nodejs-project.zip')], { stdio: 'inherit' });
fs.rmSync(assetProject, { recursive: true, force: true });

// Copy native libs under a staging lib dir.
const libDir = path.join(BUILD, 'lib', 'arm64-v8a');
fs.mkdirSync(libDir, { recursive: true });
for (const name of ['libnode.so', 'libefmd_node.so', 'libc++_shared.so']) {
  fs.copyFileSync(path.join(JNI, name), path.join(libDir, name));
}

// Compile resources.
const resZip = path.join(BUILD, 'res.zip');
run(path.join(BUILD_TOOLS, 'aapt2.exe'), ['compile', '--dir', RES, '-o', resZip]);

const unsigned = path.join(BUILD, 'unsigned.apk');
run(path.join(BUILD_TOOLS, 'aapt2.exe'), [
  'link', '-o', unsigned,
  '-I', ANDROID_JAR,
  '--manifest', path.join(ROOT, 'android-server', 'AndroidManifest.xml'),
  '-R', resZip,
  '-A', ASSETS,
  '--auto-add-overlay',
  '--min-sdk-version', '24',
  '--target-sdk-version', '35',
  '--version-code', '7',
  '--version-name', '1.4.1',
]);

// Compile Java.
const classes = path.join(BUILD, 'classes');
fs.mkdirSync(classes, { recursive: true });
const javaFiles = [
  'MainActivity.java',
  'ServerService.java',
  'PlaybackService.java',
  'AssetExtractor.java',
  'NodeRunner.java',
].map((name) => path.join(SRC, 'com', 'efmd', 'server', name));
run(path.join(JDK, 'bin', 'javac.exe'), ['-encoding', 'UTF-8', '-source', '11', '-target', '11', '-classpath', ANDROID_JAR, '-d', classes, ...javaFiles]);

const dexDir = path.join(BUILD, 'dex');
fs.mkdirSync(dexDir, { recursive: true });
const classFiles = [];
const walk = (dir) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.name.endsWith('.class')) classFiles.push(full);
  }
};
walk(classes);
run(path.join(BUILD_TOOLS, 'd8.bat'), ['--lib', ANDROID_JAR, '--min-api', '24', '--output', dexDir, ...classFiles]);

// Add dex and native libs to APK.
run(path.join(JDK, 'bin', 'jar.exe'), ['uf0', unsigned, '-C', dexDir, 'classes.dex', '-C', BUILD, 'lib']);

const aligned = path.join(BUILD, 'aligned.apk');
run(path.join(BUILD_TOOLS, 'zipalign.exe'), ['-f', '4', unsigned, aligned]);
run(path.join(BUILD_TOOLS, 'apksigner.bat'), ['sign', '--ks', KEYSTORE, '--ks-key-alias', 'androiddebugkey', '--ks-pass', 'pass:android', '--key-pass', 'pass:android', '--out', OUT, aligned]);
run(path.join(BUILD_TOOLS, 'apksigner.bat'), ['verify', '--verbose', OUT]);

console.log(`\nAPK ${OUT} (${(fs.statSync(OUT).size / 1024 / 1024).toFixed(1)} MB)`);
