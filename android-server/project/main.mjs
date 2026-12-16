import fs from 'node:fs';
process.env.EFMD_ROOT = process.cwd();
process.env.EFMD_LIBRARY = process.env.EFMD_LIBRARY || '/sdcard/EFMD/library';
process.env.EFMD_NO_SHARP = '1';
try { fs.mkdirSync(process.env.EFMD_LIBRARY, { recursive: true }); } catch {}
await import('./server.mjs');
