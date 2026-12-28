const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const BUILD = path.join(ROOT, 'build', 'installer-payload');
const PAYLOAD_APP = path.join(BUILD, 'app');
const DATA = path.join(ROOT, 'data');

const exists = (p) => fs.existsSync(p);
const clean = (p) => fs.rmSync(p, { recursive: true, force: true });
const cp = (src, dst, filter) => {
  if (!exists(src)) return;
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.cpSync(src, dst, { recursive: true, force: true, dereference: true, filter });
};
const notSampleThemes = (src) => !/(^|[\\/])themes-samples([\\/]|$)/.test(src);
const write = (p, s) => {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, s, 'utf8');
};
const copyNodeModules = (dst) => {
  const src = path.join(ROOT, 'node_modules');
  const excluded = new Set(['playwright-core', 'esbuild', '@esbuild', 'three', '@breezystack', 'node-id3']);
  fs.mkdirSync(dst, { recursive: true });
  for (const name of fs.readdirSync(src)) {
    if (name === '.bin' || excluded.has(name)) continue;
    cp(path.join(src, name), path.join(dst, name));
  }
};

clean(BUILD);
fs.rmSync(DATA, { recursive: true, force: true });
fs.mkdirSync(BUILD, { recursive: true });
fs.mkdirSync(PAYLOAD_APP, { recursive: true });
fs.mkdirSync(path.join(BUILD, 'runtime'), { recursive: true });

// Installed runtime: server, web app, built terminal, dependencies, demo library.
cp(path.join(ROOT, 'server'), path.join(PAYLOAD_APP, 'server'));
// Sample theme packages are optional downloads, never part of the installer.
cp(path.join(ROOT, 'public'), path.join(PAYLOAD_APP, 'public'), notSampleThemes);
// Plugins are distributed separately (see plugins/), never inside the installer runtime.
fs.mkdirSync(path.join(PAYLOAD_APP, 'extensions'), { recursive: true });
fs.copyFileSync(path.join(ROOT, 'extensions', 'README.md'), path.join(PAYLOAD_APP, 'extensions', 'README.md'));
cp(path.join(ROOT, 'RhineLab', 'dist'), path.join(PAYLOAD_APP, 'RhineLab', 'dist'));
copyNodeModules(path.join(PAYLOAD_APP, 'node_modules'));
for (const name of ['package.json', 'config.example.json', 'README.md']) {
  cp(path.join(ROOT, name), path.join(PAYLOAD_APP, name));
}
write(path.join(PAYLOAD_APP, 'config.json'), JSON.stringify({ library: 'library', port: 8787, name: 'EFMD ARCHIVE' }, null, 2) + '\n');

const library = path.join(ROOT, 'library');
if (exists(library)) {
  fs.mkdirSync(path.join(BUILD, 'library'), { recursive: true });
  for (const name of fs.readdirSync(library)) {
    if (/^\d{2}\s/.test(name) && fs.statSync(path.join(library, name)).isDirectory()) {
      cp(path.join(library, name), path.join(BUILD, 'library', name));
    }
  }
}

cp(process.execPath, path.join(BUILD, 'runtime', 'node.exe'));
const nodeLicense = path.join(path.dirname(process.execPath), 'LICENSE');
if (exists(nodeLicense)) cp(nodeLicense, path.join(BUILD, 'runtime', 'LICENSE-node.txt'));

// Full source in data/source (both in the workspace and in the installer).
const source = path.join(DATA, 'source');
fs.mkdirSync(source, { recursive: true });
for (const name of ['server', 'scripts', 'docs', 'extensions', 'plugins', 'installer', 'android-server']) cp(path.join(ROOT, name), path.join(source, name), (src) => !/[\\/](build|assets)([\\/]|$)/.test(src) && !src.endsWith('.so') && !/[\\/]project[\\/](public|RhineLab)([\\/]|$)/.test(src));
// Wallpaper source includes its own fonts, icons and contour SVGs; keep assets here.
cp(path.join(ROOT, 'wallpaper'), path.join(source, 'wallpaper'), () => true);
cp(path.join(ROOT, 'public'), path.join(source, 'public'), notSampleThemes);
cp(path.join(ROOT, 'android'), path.join(source, 'android'), (src) => !/[\\/]build([\\/]|$)/.test(src) && !src.endsWith('debug.keystore'));
for (const name of ['README.md', 'package.json', 'package-lock.json', 'config.example.json', '.gitignore', '一键启动.cmd', '启动服务.cmd', '开放防火墙端口.cmd']) {
  cp(path.join(ROOT, name), path.join(source, name));
}
for (const name of ['src', 'public', 'package.json', 'package-lock.json', 'tsconfig.json', 'vite.config.ts', 'index.html', 'LICENSE']) {
  cp(path.join(ROOT, 'RhineLab', name), path.join(source, 'RhineLab', name));
}
write(path.join(source, 'README-源代码.txt'), [
  'EFMD 完整源代码',
  '================',
  '',
  '这里保留 server、public、RhineLab/src、RhineLab/public、android、scripts 和构建配置。',
  '安装版运行时需要 app/、runtime/ 与 library/；这里的源码用于查看、修改和重新构建。',
  '',
  '重新构建终端：',
  '  cd RhineLab',
  '  npm install',
  '  npm run build',
  '',
  '重新构建 Windows 安装包：',
  '  npm install',
  '  npm run installer',
  '',
  '原 RhineLabUI 工程许可见 RhineLab/LICENSE。',
  '',
].join('\r\n'));

cp(path.join(ROOT, 'dist', 'EFMD-Archive.apk'), path.join(DATA, 'EFMD-Archive.apk'));
cp(path.join(source), path.join(BUILD, 'data', 'source'));
cp(path.join(DATA, 'EFMD-Archive.apk'), path.join(BUILD, 'data', 'EFMD-Archive.apk'));
for (const excluded of [
  path.join(PAYLOAD_APP, 'public', 'themes-samples'),
  path.join(source, 'public', 'themes-samples'),
  path.join(source, 'themes-samples'),
]) {
  if (fs.existsSync(excluded)) throw new Error(`sample themes must not be bundled into the installer: ${excluded}`);
}
write(path.join(BUILD, 'data', 'README-源代码.txt'), [
  'data/source 是 EFMD 的完整源代码。',
  'data/EFMD-Archive.apk 是安卓安装包。',
  'library 是演示媒体库；换成自己的文件即可。',
  '',
  '重新构建终端：cd data/source/RhineLab && npm install && npm run build',
  '',
].join('\r\n'));

const launcher = `@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title EFMD Local Media Library
echo.
echo   EFMD Local Media Library
echo   ----------------------------------------
echo   The browser will open automatically.
echo   Close this window to stop the server.
echo.
set "NODE=%~dp0runtime\\node.exe"
if not exist "%NODE%" set "NODE=node"
start "" powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Milliseconds 1800; Start-Process 'http://127.0.0.1:8787/'"
"%NODE%" "%~dp0app\\server\\index.js"
echo.
echo   Server stopped.
pause
`;
write(path.join(BUILD, 'EFMD.cmd'), launcher.replace(/\n/g, '\r\n'));
cp(path.join(ROOT, '开放防火墙端口.cmd'), path.join(BUILD, '开放防火墙端口.cmd'));
write(path.join(BUILD, '安装说明.txt'), [
  'EFMD 本地媒资库',
  '================',
  '',
  '1. 双击 EFMD.cmd 启动；浏览器会自动打开 http://127.0.0.1:8787/。',
  '2. 手机与电脑在同一 Wi-Fi，用窗口里显示的内网地址访问。',
  '3. 媒体库在 library；可以直接放入自己的文件夹和媒体文件。',
  '4. 安卓安装包在 data\\EFMD-Archive.apk。',
  '5. 完整源代码在 data\\source。',
  '6. 第一次被防火墙拦截时，右键“开放防火墙端口.cmd”以管理员身份运行。',
  '',
  '安装位置：%LOCALAPPDATA%\\EFMD',
  '卸载：Windows 设置 → 应用 → EFMD 本地媒资库。',
  '',
].join('\r\n'));

const iscc = path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Inno Setup 6', 'ISCC.exe');
if (exists(iscc)) {
  console.log('Compiling installer...');
  const result = spawnSync(iscc, [path.join(ROOT, 'installer', 'EFMD.iss')], { stdio: 'inherit', cwd: ROOT });
  if (result.status !== 0) process.exit(result.status || 1);
} else {
  console.log('Inno Setup ISCC.exe not found; payload is ready at build/installer-payload');
}
