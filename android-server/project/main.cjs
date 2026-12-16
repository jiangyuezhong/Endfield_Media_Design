const fs = require('node:fs');
process.env.EFMD_ROOT = process.cwd();
process.env.EFMD_LIBRARY = process.env.EFMD_LIBRARY || '/sdcard/EFMD/library';
process.env.EFMD_NO_SHARP = '1';
process.env.EFMD_SHARED = '/sdcard/EFMD/files';
try { fs.mkdirSync(process.env.EFMD_SHARED, { recursive: true }); } catch {}
try { fs.mkdirSync(process.env.EFMD_LIBRARY, { recursive: true }); } catch {}
require('./server.cjs');
