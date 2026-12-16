/* Minimal Standard MIDI File parser + browser synth + piano-roll renderer.
   No external dependency; the MIDI file never leaves the local server. */
(function (global) {
  const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

  function readVar(data, pos, end) {
    let value = 0;
    for (let i = 0; i < 4 && pos < end; i++) {
      const byte = data.getUint8(pos++);
      value = (value << 7) | (byte & 0x7f);
      if (!(byte & 0x80)) return [value, pos];
    }
    return [value, pos];
  }

  function readAscii(data, pos, length) {
    let out = '';
    for (let i = 0; i < length; i++) out += String.fromCharCode(data.getUint8(pos + i));
    return out;
  }

  function parse(buffer) {
    const data = new DataView(buffer);
    if (data.byteLength < 14 || readAscii(data, 0, 4) !== 'MThd') throw new Error('不是标准 MIDI 文件。');
    const headerLength = data.getUint32(4);
    const format = data.getUint16(8);
    const trackCount = data.getUint16(10);
    const division = data.getUint16(12);
    if (division & 0x8000) throw new Error('暂不支持 SMPTE 时间格式的 MIDI。');
    const ppq = division || 480;
    let pos = 8 + headerLength;
    const rawTracks = [];
    const tempos = [];
    for (let t = 0; t < trackCount && pos + 8 <= data.byteLength; t++) {
      if (readAscii(data, pos, 4) !== 'MTrk') break;
      const length = data.getUint32(pos + 4);
      const start = pos + 8;
      const end = Math.min(data.byteLength, start + length);
      pos = end;
      let tick = 0;
      let cursor = start;
      let running = 0;
      const notes = [];
      const open = new Map();
      while (cursor < end) {
        const deltaResult = readVar(data, cursor, end);
        tick += deltaResult[0];
        cursor = deltaResult[1];
        if (cursor >= end) break;
        let status = data.getUint8(cursor);
        if (status & 0x80) cursor++;
        else status = running;
        if (status >= 0x80 && status < 0xf0) running = status;
        if (status === 0xff) {
          if (cursor >= end) break;
          const type = data.getUint8(cursor++);
          const lenResult = readVar(data, cursor, end);
          const len = lenResult[0];
          cursor = lenResult[1];
          if (type === 0x51 && len >= 3 && cursor + 3 <= end) {
            const tempo = (data.getUint8(cursor) << 16) | (data.getUint8(cursor + 1) << 8) | data.getUint8(cursor + 2);
            tempos.push({ tick, tempo: tempo || 500000 });
          }
          if (type === 0x2f) { cursor = end; break; }
          cursor += len;
          continue;
        }
        if (status === 0xf0 || status === 0xf7) {
          const lenResult = readVar(data, cursor, end);
          cursor = lenResult[1] + lenResult[0];
          running = 0;
          continue;
        }
        if (status < 0x80) {
          running = 0;
          cursor++;
          continue;
        }
        const type = status & 0xf0;
        const channel = status & 0x0f;
        if (type === 0xc0 || type === 0xd0) {
          cursor += 1;
          continue;
        }
        if (cursor + 2 > end) break;
        const d1 = data.getUint8(cursor);
        const d2 = data.getUint8(cursor + 1);
        cursor += 2;
        if (type === 0x90 && d2 > 0) {
          const key = channel + ':' + d1;
          if (!open.has(key)) open.set(key, []);
          open.get(key).push({ tick, midi: d1, velocity: d2, channel, track: t });
        } else if (type === 0x80 || (type === 0x90 && d2 === 0)) {
          const key = channel + ':' + d1;
          const stack = open.get(key);
          const note = stack && stack.shift();
          if (note) {
            note.endTick = tick;
            notes.push(note);
          }
        }
      }
      for (const stack of open.values()) {
        for (const note of stack) {
          note.endTick = Math.max(tick, note.tick + ppq / 8);
          notes.push(note);
        }
      }
      rawTracks.push(notes);
    }

    const tempoEvents = tempos.length ? [...tempos] : [{ tick: 0, tempo: 500000 }];
    tempoEvents.sort((a, b) => a.tick - b.tick);
    if (tempoEvents[0].tick > 0) tempoEvents.unshift({ tick: 0, tempo: 500000 });
    const secondsAt = (tick) => {
      let seconds = 0;
      let lastTick = 0;
      let tempo = 500000;
      for (const event of tempoEvents) {
        if (event.tick > tick) break;
        seconds += ((event.tick - lastTick) / ppq) * (tempo / 1e6);
        lastTick = event.tick;
        tempo = event.tempo;
      }
      seconds += ((tick - lastTick) / ppq) * (tempo / 1e6);
      return seconds;
    };

    const all = [];
    for (const notes of rawTracks) {
      for (const note of notes) {
        const start = secondsAt(note.tick);
        const end = Math.max(secondsAt(note.endTick), start + 0.02);
        all.push({ ...note, time: start, duration: end - start, name: NOTE_NAMES[note.midi % 12] + (Math.floor(note.midi / 12) - 1) });
      }
    }
    all.sort((a, b) => a.time - b.time);
    const duration = all.reduce((max, note) => Math.max(max, note.time + note.duration), 0);
    return { format, ppq, duration, notes: all.slice(0, 6000), tracks: rawTracks.length, tempos: tempoEvents };
  }

  function draw(canvas, parsed, progress = 0) {
    if (!canvas || !parsed) return;
    const dpr = Math.min(2, global.devicePixelRatio || 1);
    const width = canvas.clientWidth || 800;
    const height = canvas.clientHeight || 360;
    if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#f3f1ea';
    ctx.fillRect(0, 0, width, height);
    const minMidi = 21;
    const maxMidi = 108;
    const left = 38;
    const top = 12;
    const right = 10;
    const bottom = 22;
    const plotW = width - left - right;
    const plotH = height - top - bottom;
    const total = Math.max(parsed.duration, 0.1);
    const xAt = (time) => left + (time / total) * plotW;
    const yAt = (midi) => top + (1 - (midi - minMidi) / (maxMidi - minMidi)) * plotH;

    ctx.strokeStyle = '#d8d4c8';
    ctx.lineWidth = 1;
    for (let midi = 24; midi <= 108; midi += 12) {
      const y = yAt(midi);
      ctx.beginPath();
      ctx.moveTo(left, y);
      ctx.lineTo(width - right, y);
      ctx.stroke();
      ctx.fillStyle = '#6f6d64';
      ctx.font = '9px ui-monospace, monospace';
      ctx.fillText(NOTE_NAMES[midi % 12] + (Math.floor(midi / 12) - 1), 5, y + 3);
    }
    for (let i = 0; i <= 8; i++) {
      const x = left + (i / 8) * plotW;
      ctx.beginPath();
      ctx.moveTo(x, top);
      ctx.lineTo(x, top + plotH);
      ctx.stroke();
    }

    const palette = ['#e0a800', '#3d5a80', '#9c6644', '#5f7470', '#8a5a7a', '#6b705c', '#b56576', '#457b9d'];
    for (const note of parsed.notes) {
      const x = xAt(note.time);
      const y = yAt(note.midi);
      const w = Math.max(1.5, xAt(note.time + note.duration) - x);
      const h = Math.max(2, Math.min(6, plotH / 80));
      ctx.fillStyle = note.channel === 9 ? '#8a877c' : palette[(note.channel + note.track) % palette.length];
      ctx.globalAlpha = 0.55 + Math.min(0.45, note.velocity / 127);
      ctx.fillRect(x, y - h / 2, w, h);
    }
    ctx.globalAlpha = 1;
    if (progress > 0) {
      const x = left + Math.min(1, progress) * plotW;
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, top);
      ctx.lineTo(x, top + plotH);
      ctx.stroke();
    }
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 1;
    ctx.strokeRect(left + 0.5, top + 0.5, plotW - 1, plotH - 1);
  }

  let active = null;
  function stop() {
    if (!active) return;
    if (active.raf) cancelAnimationFrame(active.raf);
    if (active.el) {
      try { active.el.pause(); } catch {}
      try { active.el.removeAttribute('src'); active.el.load(); } catch {}
    }
    if (active.url) URL.revokeObjectURL(active.url);
    try { if (active.ctx) active.ctx.close(); } catch {}
    active = null;
  }

  function renderWav(parsed, maxSeconds = 180) {
    const sampleRate = 22050;
    const duration = Math.min(Math.max(0.2, parsed.duration), maxSeconds);
    const frames = Math.ceil(duration * sampleRate);
    const mix = new Float32Array(frames);
    const wave = (phase, type) => {
      if (type === 1) return Math.sin(phase * Math.PI * 2);
      if (type === 2) return (2 / Math.PI) * Math.asin(Math.sin(phase * Math.PI * 2));
      if (type === 3) return 2 * (phase - Math.floor(phase + 0.5));
      return Math.sign(Math.sin(phase * Math.PI * 2)) * 0.7;
    };
    for (const note of parsed.notes) {
      if (note.channel === 9 || note.time >= duration) continue;
      const begin = Math.max(0, Math.floor(note.time * sampleRate));
      const end = Math.min(frames, Math.ceil((note.time + note.duration) * sampleRate));
      if (end <= begin) continue;
      const freq = 440 * Math.pow(2, (note.midi - 69) / 12);
      const amplitude = Math.min(0.35, (note.velocity / 127) * 0.25);
      const type = (note.channel + note.track) % 4;
      const attack = Math.max(1, Math.floor(sampleRate * 0.008));
      const release = Math.max(1, Math.floor(sampleRate * 0.04));
      for (let i = begin; i < end; i++) {
        const local = i - begin;
        const total = end - begin;
        const env = Math.min(1, local / attack) * Math.min(1, (total - local) / release);
        const phase = ((i - begin) / sampleRate) * freq;
        mix[i] += wave(phase, type) * amplitude * env;
      }
    }
    let peak = 0;
    for (let i = 0; i < frames; i++) peak = Math.max(peak, Math.abs(mix[i]));
    const scale = peak > 0.94 ? 0.94 / peak : 1;
    const pcm = new Int16Array(frames);
    for (let i = 0; i < frames; i++) {
      const v = Math.max(-1, Math.min(1, mix[i] * scale));
      pcm[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
    }
    const buffer = new ArrayBuffer(44 + pcm.length * 2);
    const view = new DataView(buffer);
    const write = (offset, text) => { for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i)); };
    write(0, 'RIFF');
    view.setUint32(4, 36 + pcm.length * 2, true);
    write(8, 'WAVE');
    write(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    write(36, 'data');
    view.setUint32(40, pcm.length * 2, true);
    for (let i = 0; i < pcm.length; i++) view.setInt16(44 + i * 2, pcm[i], true);
    return new Blob([buffer], { type: 'audio/wav' });
  }

  function play(parsed, options = {}) {
    stop();
    if (!parsed.notes.length) throw new Error('这个 MIDI 没有可播放的音符。');
    const blob = renderWav(parsed);
    const url = URL.createObjectURL(blob);
    const el = new Audio(url);
    el.volume = 0.85;
    el.preload = 'auto';
    const from = Math.max(0, options.from || 0);
    const total = Math.max(0.05, parsed.duration - from);
    const state = { el, url, raf: 0, ended: false };
    active = state;
    const onEnd = () => {
      if (state.ended) return;
      state.ended = true;
      options.onEnd?.();
      stop();
    };
    el.addEventListener('ended', onEnd);
    el.addEventListener('error', () => {
      options.onError?.(new Error('MIDI 音频播放失败。'));
      stop();
    });
    const tick = () => {
      if (active !== state) return;
      const progress = Math.min(1, Math.max(0, (el.currentTime - from) / total));
      options.onProgress?.(progress, el.currentTime - from);
      if (!el.paused && !el.ended) state.raf = requestAnimationFrame(tick);
    };
    el.addEventListener('loadedmetadata', () => {
      try { el.currentTime = Math.min(from, Math.max(0, el.duration - 0.01)); } catch {}
    });
    el.addEventListener('play', () => { state.raf = requestAnimationFrame(tick); });
    const p = el.play();
    if (p && p.catch) p.catch((error) => { options.onError?.(error); stop(); });
    return { stop, total, from, audio: el };
  }

  global.EFMD_MIDI = { parse, draw, play, stop, NOTE_NAMES };
})(window);
