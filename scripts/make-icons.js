import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const OUT = path.join(ROOT, 'public', 'assets');
await fs.mkdir(OUT, { recursive: true });

const base = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="#f3f1ea"/>
  <path d="M76 76h360v360H76z" fill="#161616"/>
  <path d="M110 110h292v60H182v68h188v58H182v70h220v62H110z" fill="#f3f1ea"/>
  <path d="M366 366h72v72h-72z" fill="#ffb31f"/>
  <path d="M438 438 366 438 438 366z" fill="#f3f1ea"/>
</svg>`;

await sharp(Buffer.from(base)).resize(512, 512).png().toFile(path.join(OUT, 'icon-512.png'));
await sharp(Buffer.from(base)).resize(192, 192).png().toFile(path.join(OUT, 'icon-192.png'));
await sharp(Buffer.from(base)).resize(180, 180).png().toFile(path.join(OUT, 'apple-touch-icon.png'));

const maskable = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="#161616"/>
  <path d="M132 132h248v52H192v52h160v50H192v58h188v52H132z" fill="#f3f1ea"/>
  <path d="M316 316h64v64h-64z" fill="#ffb31f"/>
</svg>`;
await sharp(Buffer.from(maskable)).resize(512, 512).png().toFile(path.join(OUT, 'icon-maskable-512.png'));

// Android launcher icon (one 512 master is enough for the manual APK build).
const androidDir = path.join(ROOT, 'android', 'res', 'mipmap-xxxhdpi');
await fs.mkdir(androidDir, { recursive: true });
await sharp(Buffer.from(base)).resize(192, 192).png().toFile(path.join(androidDir, 'ic_launcher.png'));

console.log('icons written');
