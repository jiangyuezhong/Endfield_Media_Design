import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import NodeID3 from 'node-id3';
import { Mp3Encoder } from '@breezystack/lamejs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const LIB = path.join(ROOT, 'library');
const force = process.argv.includes('--force');

const PALETTES = {
  snow: { sky: '#e9e7df', far: '#b8b9b2', mid: '#6e706b', ink: '#242521', accent: '#d8b36a' },
  night: { sky: '#11151b', far: '#28313b', mid: '#172028', ink: '#07090c', accent: '#e9a63a' },
  paper: { sky: '#e8e2d5', far: '#cfc6b4', mid: '#9f9480', ink: '#2b2821', accent: '#b56f3f' },
  dusk: { sky: '#d9cfc1', far: '#8f8880', mid: '#4f504e', ink: '#1c1f1e', accent: '#d77d42' },
};

const rnd = (seed) => {
  let s = seed >>> 0;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) / 4294967296);
  };
};

const grain = (r, w, h, n = 700, opacity = 0.1) => {
  let out = '';
  for (let i = 0; i < n; i++) {
    out += `<circle cx="${(r() * w).toFixed(1)}" cy="${(r() * h).toFixed(1)}" r="${(r() * 1.8 + 0.3).toFixed(2)}" fill="#161616" opacity="${(r() * opacity).toFixed(3)}"/>`;
  }
  return out;
};

function ridgeSvg(seed, w, h) {
  const r = rnd(seed);
  const p = PALETTES.snow;
  let layers = '';
  for (let l = 0; l < 5; l++) {
    const base = h * (0.38 + l * 0.11);
    let d = `M0 ${h} L0 ${base.toFixed(0)}`;
    for (let x = 0; x <= w; x += w / 14) {
      const y = base + Math.sin((x / w) * Math.PI * (2 + l * 0.7) + seed + l) * (h * 0.045) + (r() - 0.5) * h * 0.035;
      d += ` L${x.toFixed(0)} ${y.toFixed(0)}`;
    }
    d += ` L${w} ${h} Z`;
    const fill = [p.far, '#d4d4cd', '#a4a59e', '#7e807a', '#5c5e59'][l];
    layers += `<path d="${d}" fill="${fill}" opacity="${0.55 + l * 0.08}"/>`;
    layers += `<path d="${d}" fill="none" stroke="${p.ink}" stroke-width="1" opacity="0.18"/>`;
  }
  let contours = '';
  for (let i = 0; i < 16; i++) {
    const y = h * (0.18 + i * 0.038);
    let d = `M${-40} ${y}`;
    for (let x = 0; x <= w + 40; x += 80) d += ` Q${x + 40} ${y + Math.sin(x / 160 + i) * 22} ${x + 80} ${y}`;
    contours += `<path d="${d}" fill="none" stroke="${p.ink}" stroke-width="0.8" opacity="0.12"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
    <defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.sky}"/><stop offset="1" stop-color="#f4f2ea"/></linearGradient>
    <filter id="soft"><feGaussianBlur stdDeviation="18"/></filter></defs>
    <rect width="${w}" height="${h}" fill="url(#sky)"/>
    <circle cx="${w * 0.72}" cy="${h * 0.24}" r="${h * 0.075}" fill="${p.accent}" opacity="0.55" filter="url(#soft)"/>
    ${contours}
    ${layers}
    <rect x="${w * 0.09}" y="${h * 0.12}" width="${w * 0.22}" height="2" fill="${p.ink}" opacity="0.55"/>
    <rect x="${w * 0.09}" y="${h * 0.135}" width="${w * 0.1}" height="2" fill="${p.ink}" opacity="0.3"/>
    ${grain(r, w, h, 1200, 0.12)}
  </svg>`;
}

function nightSvg(seed, w, h) {
  const r = rnd(seed);
  const p = PALETTES.night;
  let blocks = '';
  const n = 16;
  for (let i = 0; i < n; i++) {
    const bw = w / n + 4;
    const bh = h * (0.18 + r() * 0.5);
    const x = i * (w / n);
    const y = h - bh;
    blocks += `<rect x="${x}" y="${y}" width="${bw}" height="${bh}" fill="${i % 3 ? p.far : p.mid}" opacity="${0.55 + r() * 0.4}"/>`;
    for (let row = 0; row < Math.floor(bh / 26); row++) {
      for (let col = 0; col < 3; col++) {
        if (r() > 0.58) continue;
        blocks += `<rect x="${x + 8 + col * 12}" y="${y + 14 + row * 24}" width="5" height="7" fill="${p.accent}" opacity="${0.35 + r() * 0.6}"/>`;
      }
    }
  }
  let wires = '';
  for (let i = 0; i < 7; i++) {
    const y = h * (0.1 + i * 0.045);
    wires += `<path d="M0 ${y} Q${w * 0.5} ${y + 40} ${w} ${y - 10}" fill="none" stroke="${p.ink}" stroke-width="${1 + (i % 2)}" opacity="0.6"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
    <defs><linearGradient id="n" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0c1015"/><stop offset="0.55" stop-color="${p.sky}"/><stop offset="1" stop-color="#20252a"/></linearGradient>
    <filter id="glow"><feGaussianBlur stdDeviation="24"/></filter></defs>
    <rect width="${w}" height="${h}" fill="url(#n)"/>
    <ellipse cx="${w * 0.3}" cy="${h * 0.62}" rx="${w * 0.2}" ry="${h * 0.08}" fill="${p.accent}" opacity="0.18" filter="url(#glow)"/>
    ${blocks}
    ${wires}
    <rect y="${h * 0.9}" width="${w}" height="${h * 0.1}" fill="#080a0c" opacity="0.6"/>
    ${grain(r, w, h, 1500, 0.2)}
  </svg>`;
}

function paperSvg(seed, w, h) {
  const r = rnd(seed);
  const p = PALETTES.paper;
  let sheets = '';
  for (let i = 0; i < 4; i++) {
    const x = w * (0.08 + i * 0.045);
    const y = h * (0.1 + i * 0.03);
    const sw = w * 0.72;
    const sh = h * 0.7;
    sheets += `<g transform="rotate(${(i - 1.5) * 1.1} ${x + sw / 2} ${y + sh / 2})">
      <rect x="${x + 12}" y="${y + 14}" width="${sw}" height="${sh}" fill="#1c1a16" opacity="0.10"/>
      <rect x="${x}" y="${y}" width="${sw}" height="${sh}" fill="${i === 3 ? '#f6f1e6' : '#e8e1d2'}" stroke="${p.ink}" stroke-opacity="0.18"/>
    </g>`;
  }
  let lines = '';
  for (let i = 0; i < 26; i++) {
    const y = h * 0.2 + i * h * 0.021;
    const lw = w * (0.2 + r() * 0.45);
    lines += `<rect x="${w * 0.16}" y="${y}" width="${lw}" height="${1.2 + r() * 1.4}" fill="${p.ink}" opacity="${0.18 + r() * 0.28}"/>`;
  }
  let contour = '';
  for (let i = 0; i < 8; i++) {
    contour += `<path d="M${w * 0.15} ${h * (0.63 + i * 0.026)} q${w * 0.1} -${h * 0.02} ${w * 0.2} 0 t${w * 0.2} 0 t${w * 0.2} 0" fill="none" stroke="${p.ink}" stroke-width="1" opacity="0.28"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
    <rect width="${w}" height="${h}" fill="${p.sky}"/>
    ${sheets}${lines}${contour}
    <rect x="${w * 0.15}" y="${h * 0.15}" width="${w * 0.1}" height="4" fill="${p.accent}" opacity="0.8"/>
    ${grain(r, w, h, 900, 0.1)}
  </svg>`;
}

function duskSvg(seed, w, h) {
  const r = rnd(seed);
  const p = PALETTES.dusk;
  let towers = '';
  for (let i = 0; i < 9; i++) {
    const tw = w * (0.03 + r() * 0.04);
    const th = h * (0.12 + r() * 0.35);
    const x = w * (0.05 + i * 0.1);
    towers += `<rect x="${x}" y="${h - th}" width="${tw}" height="${th}" fill="${p.mid}" opacity="${0.25 + r() * 0.25}"/>
      <rect x="${x + tw * 0.45}" y="${h - th - h * 0.12}" width="2" height="${h * 0.12}" fill="${p.ink}" opacity="0.45"/>`;
  }
  let d = `M0 ${h * 0.62}`;
  for (let x = 0; x <= w; x += w / 20) d += ` L${x} ${h * (0.62 + Math.sin(x / 90) * 0.04)}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
    <defs><linearGradient id="d" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c9bcae"/><stop offset="1" stop-color="#efe7db"/></linearGradient></defs>
    <rect width="${w}" height="${h}" fill="url(#d)"/>
    <circle cx="${w * 0.25}" cy="${h * 0.32}" r="${h * 0.09}" fill="${p.accent}" opacity="0.35"/>
    ${towers}
    <path d="${d} L${w} ${h} L0 ${h} Z" fill="${p.ink}" opacity="0.55"/>
    ${grain(r, w, h, 1100, 0.14)}
  </svg>`;
}

function coverSvg(seed, title, palette = 'snow') {
  const w = 1000;
  const h = 1000;
  const p = PALETTES[palette];
  const r = rnd(seed);
  let rings = '';
  for (let i = 0; i < 7; i++) {
    rings += `<circle cx="${w * 0.5}" cy="${h * 0.48}" r="${90 + i * 52}" fill="none" stroke="${p.ink}" stroke-width="${i === 2 ? 3 : 1}" opacity="${0.45 - i * 0.045}"/>`;
  }
  let ticks = '';
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    const r1 = 430;
    const r2 = i % 4 === 0 ? 400 : 418;
    ticks += `<line x1="${w / 2 + Math.cos(a) * r1}" y1="${h * 0.48 + Math.sin(a) * r1}" x2="${w / 2 + Math.cos(a) * r2}" y2="${h * 0.48 + Math.sin(a) * r2}" stroke="${p.ink}" stroke-width="2" opacity="0.55"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
    <rect width="${w}" height="${h}" fill="${palette === 'night' ? '#14181d' : '#e7e4db'}"/>
    ${rings}${ticks}
    <rect x="64" y="72" width="120" height="5" fill="${p.accent}"/>
    <text x="64" y="860" font-family="Segoe UI, Arial, sans-serif" font-size="64" font-weight="700" letter-spacing="4" fill="${p.ink}">${title}</text>
    <text x="66" y="906" font-family="Consolas, monospace" font-size="22" letter-spacing="6" fill="${p.ink}" opacity="0.55">OBSERVATORY STATION</text>
    <circle cx="${w * 0.5}" cy="${h * 0.48}" r="7" fill="${p.accent}"/>
    ${grain(r, w, h, 600, 0.12)}
  </svg>`;
}

const stroke = (svg) => sharp(Buffer.from(svg)).jpeg({ quality: 90, chromaSubsampling: '4:4:4' }).toBuffer();

async function writeImage(rel, svg, date) {
  const abs = path.join(LIB, rel);
  await fsp.mkdir(path.dirname(abs), { recursive: true });
  await fsp.writeFile(abs, await stroke(svg));
  const d = new Date(date);
  await fsp.utimes(abs, d, d);
}

function synth({ seconds, seed, notes, bpm = 58 }) {
  const sr = 44100;
  const n = Math.floor(seconds * sr);
  const data = new Float32Array(n);
  const r = rnd(seed);
  const chordLen = (60 / bpm) * 8;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const ci = Math.floor(t / chordLen) % notes.length;
    const chord = notes[ci];
    const local = t % chordLen;
    let v = 0;
    for (let k = 0; k < chord.length; k++) {
      const f = chord[k];
      const detune = 1 + (k - 1) * 0.0015;
      v += Math.sin(2 * Math.PI * f * detune * t + k) * (0.16 / (1 + k * 0.25));
      v += Math.sin(2 * Math.PI * f * 2 * t) * 0.026;
    }
    const pulse = 0.06 * Math.sin(2 * Math.PI * (0.07 + seed * 0.0001) * t) + 0.04;
    const env = Math.min(1, local / 2.4) * Math.min(1, (chordLen - local) / 2.2 + 0.15);
    const noise = (r() - 0.5) * 0.006;
    data[i] = (v * (0.72 + pulse) + noise) * env;
  }
  let peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(data[i]));
  const gain = peak > 0 ? 0.82 / peak : 1;
  const pcm = new Int16Array(n);
  const fade = Math.min(sr * 2, n / 4);
  for (let i = 0; i < n; i++) {
    let g = gain;
    if (i < fade) g *= i / fade;
    if (i > n - fade) g *= (n - i) / fade;
    pcm[i] = Math.max(-32768, Math.min(32767, Math.round(data[i] * g * 32767)));
  }
  return pcm;
}

function encodeMp3(pcm, sr = 44100) {
  const enc = new Mp3Encoder(1, sr, 128);
  const blockSize = 1152;
  const chunks = [];
  for (let i = 0; i < pcm.length; i += blockSize) {
    const chunk = pcm.subarray(i, i + blockSize);
    const buf = enc.encodeBuffer(chunk);
    if (buf.length) chunks.push(Buffer.from(buf));
  }
  const end = enc.flush();
  if (end.length) chunks.push(Buffer.from(end));
  return Buffer.concat(chunks);
}

const tracks = [
  {
    dir: '04 观测站电台',
    file: '01 低频信标.mp3',
    title: '低频信标',
    artist: '观测站',
    album: '夜间频段',
    year: 2026,
    seconds: 52,
    seed: 307,
    palette: 'night',
    coverTitle: '低频信标',
    notes: [
      [110, 164.81, 220, 277.18],
      [98, 146.83, 196, 246.94],
      [123.47, 185, 246.94, 311.13],
      [110, 164.81, 220, 329.63],
    ],
    date: '2026-04-08T22:14:00+08:00',
    lrc: `[ti:低频信标]
[ar:观测站]
[al:夜间频段]
[by:EFMD]
[00:00.00]低频信标 / 观测站
[00:06.50]冰层下面还有一段频率
[00:14.00]我们把耳朵贴在铁轨上
[00:22.50]数着它经过的间隔
[00:31.00]三短 一长 三短
[00:39.50]像有人从很远的地方
[00:46.00]敲了敲这口井
[00:50.00]（持续音）`,
  },
  {
    dir: '04 观测站电台',
    file: '02 远岸.mp3',
    title: '远岸',
    artist: '观测站',
    album: '夜间频段',
    year: 2026,
    seconds: 58,
    seed: 811,
    palette: 'snow',
    coverTitle: '远岸',
    notes: [
      [130.81, 196, 261.63, 329.63],
      [146.83, 220, 293.66, 369.99],
      [130.81, 196, 261.63, 392],
      [116.54, 174.61, 233.08, 349.23],
    ],
    date: '2026-04-08T22:22:00+08:00',
    lrc: `[ti:远岸]
[ar:观测站]
[al:夜间频段]
[by:EFMD]
[00:00.00]远岸 / 观测站
[00:08.00]灯光在雾里只剩一个轮廓
[00:17.00]我们沿着防波堤走
[00:25.00]鞋底沾着白色的盐
[00:34.00]你说对岸也在听
[00:43.00]只是比我们慢半拍
[00:52.00]（渐弱）`,
  },
  {
    dir: '04 观测站电台',
    file: '03 无人值守.mp3',
    title: '无人值守',
    artist: '观测站',
    album: '夜间频段',
    year: 2026,
    seconds: 47,
    seed: 143,
    palette: 'dusk',
    coverTitle: '无人值守',
    notes: [
      [98, 146.83, 196, 293.66],
      [110, 164.81, 220, 329.63],
      [87.31, 130.81, 174.61, 261.63],
      [98, 146.83, 196, 293.66],
    ],
    date: '2026-04-08T22:31:00+08:00',
    lrc: `[ti:无人值守]
[ar:观测站]
[al:夜间频段]
[by:EFMD]
[00:00.00]无人值守 / 观测站
[00:07.00]交接本上写着天气正常
[00:15.50]下一行是空白
[00:24.00]热水壶还亮着红灯
[00:32.50]窗外的天线转向北方
[00:41.00]（记录结束）`,
  },
  {
    dir: '05 雨棚录音',
    file: '01 雨落铁皮.mp3',
    title: '雨落铁皮',
    artist: '雨棚现场',
    album: '六月录音',
    year: 2026,
    seconds: 44,
    seed: 505,
    palette: 'paper',
    coverTitle: '雨落铁皮',
    notes: [
      [116.54, 174.61, 233.08, 293.66],
      [103.83, 155.56, 207.65, 261.63],
      [110, 164.81, 220, 277.18],
      [98, 146.83, 196, 246.94],
    ],
    date: '2026-06-12T21:05:00+08:00',
    lrc: `[ti:雨落铁皮]
[ar:雨棚现场]
[al:六月录音]
[by:EFMD]
[00:00.00]雨落铁皮 / 雨棚现场
[00:05.00]先是零星的几下
[00:12.00]然后整片屋顶开始回应
[00:20.00]录音笔放在工具箱上
[00:28.00]电平表偶尔碰到红区
[00:36.00]（雨还在下）`,
  },
  {
    dir: '05 雨棚录音',
    file: '02 收线.mp3',
    title: '收线',
    artist: '雨棚现场',
    album: '六月录音',
    year: 2026,
    seconds: 40,
    seed: 909,
    palette: 'night',
    coverTitle: '收线',
    notes: [
      [123.47, 185, 246.94, 311.13],
      [110, 164.81, 220, 277.18],
      [98, 146.83, 196, 246.94],
      [116.54, 174.61, 233.08, 293.66],
    ],
    date: '2026-06-12T21:12:00+08:00',
    lrc: null,
  },
];

const covers = new Map();

async function makeMusic() {
  const coverDir = path.join(LIB, '04 观测站电台');
  await fsp.mkdir(coverDir, { recursive: true });
  for (const t of tracks.slice(0, 3)) {
    const p = path.join(coverDir, `cover-${t.title}.jpg`);
    await fsp.writeFile(p, await stroke(coverSvg(t.seed, t.coverTitle, t.palette)));
    covers.set(t.title, p);
  }
  const folderCover = path.join(LIB, '05 雨棚录音', 'cover.jpg');
  await fsp.mkdir(path.dirname(folderCover), { recursive: true });
  await fsp.writeFile(folderCover, await stroke(coverSvg(505, '雨棚录音', 'paper')));
  const d = new Date('2026-06-12T20:40:00+08:00');
  await fsp.utimes(folderCover, d, d);

  return folderCover;
}

async function writeTracks(folderCover) {
  for (const t of tracks) {
    const dir = path.join(LIB, t.dir);
    await fsp.mkdir(dir, { recursive: true });
    const abs = path.join(dir, t.file);
    const pcm = synth({ seconds: t.seconds, seed: t.seed, notes: t.notes });
    const mp3 = encodeMp3(pcm);
    await fsp.writeFile(abs, mp3);
    const cover = covers.get(t.title) || folderCover;
    const tags = {
      title: t.title,
      artist: t.artist,
      album: t.album,
      year: String(t.year),
      genre: 'Ambient',
      trackNumber: t.file.slice(0, 2).replace(/^0/, ''),
      image: cover,
    };
    NodeID3.write(tags, abs);
    const dt = new Date(t.date);
    await fsp.utimes(abs, dt, dt);
    if (t.lrc) {
      const lrcPath = path.join(dir, t.file.replace(/\.[^.]+$/, '.lrc'));
      await fsp.writeFile(lrcPath, t.lrc + '\n', 'utf8');
      await fsp.utimes(lrcPath, dt, dt);
    }
  }
}

async function main() {
  if (fs.existsSync(path.join(LIB, '.demo')) && !force) {
    console.log('demo library already exists (use --force to regenerate)');
    return;
  }
  await fsp.mkdir(LIB, { recursive: true });
  const images = [
    ['01 北境勘测/2026-03-18 0742 雪线以北.jpg', ridgeSvg(12, 1600, 1067), '2026-03-18T07:42:00+08:00'],
    ['01 北境勘测/2026-03-18 0815 观测桩 No.07.jpg', ridgeSvg(77, 1200, 1600), '2026-03-18T08:15:00+08:00'],
    ['01 北境勘测/2026-04-02 1650 风口剖面.jpg', duskSvg(33, 1600, 900), '2026-04-02T16:50:00+08:00'],
    ['01 北境勘测/2026-04-02 1722 背风坡.jpg', ridgeSvg(91, 1500, 1500), '2026-04-02T17:22:00+08:00'],
    ['02 旧城夜行/2026-05-11 2210 第七码头.jpg', nightSvg(21, 1600, 900), '2026-05-11T22:10:00+08:00'],
    ['02 旧城夜行/2026-05-12 0038 雨棚下.jpg', nightSvg(54, 1200, 1600), '2026-05-12T00:38:00+08:00'],
    ['02 旧城夜行/2026-06-01 1946 远处的高架.jpg', nightSvg(88, 1800, 1000), '2026-06-01T19:46:00+08:00'],
    ['03 档案翻拍/2026-01-09 1030 手写页 04.jpg', paperSvg(4, 1600, 1200), '2026-01-09T10:30:00+08:00'],
    ['03 档案翻拍/2026-01-09 1042 折痕.jpg', paperSvg(42, 1200, 1600), '2026-01-09T10:42:00+08:00'],
    ['03 档案翻拍/2026-02-14 1520 长幅地形.jpg', paperSvg(64, 2000, 900), '2026-02-14T15:20:00+08:00'],
    ['06 回收站/2026-05-20 1130 备用电池.jpg', paperSvg(19, 1400, 1050), '2026-05-20T11:30:00+08:00'],
    ['06 回收站/2026-05-20 1148 箱内清单.jpg', duskSvg(72, 1200, 1500), '2026-05-20T11:48:00+08:00'],
  ];
  for (const [rel, svg, date] of images) {
    await writeImage(rel, svg, date);
    console.log('image', rel);
  }
  const folderCover = await makeMusic();
  await writeTracks(folderCover);
  const mixed = '06 回收站/01 旧机测试.mp3';
  const mixedAbs = path.join(LIB, mixed);
  const pcm = synth({ seconds: 36, seed: 404, notes: [[98, 146.83, 196, 246.94], [110, 164.81, 220, 277.18]] });
  await fsp.writeFile(mixedAbs, encodeMp3(pcm));
  NodeID3.write({ title: '旧机测试', artist: '维护组', album: '回收记录', year: '2026', image: folderCover }, mixedAbs);
  const md = new Date('2026-05-20T12:02:00+08:00');
  await fsp.utimes(mixedAbs, md, md);
  await fsp.writeFile(path.join(LIB, '.demo'), 'EFMD demo library\n', 'utf8');
  console.log('demo library ready:', LIB);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
