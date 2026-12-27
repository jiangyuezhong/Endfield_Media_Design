/**
 * Shared playback state for the EFMD "合奏 / Ensemble" room.
 *
 * The server is the single source of truth: every device (web /ensemble page,
 * EFMD Wallpaper, future clients) reads the same snapshot and follows it.
 * Commands only change state when someone explicitly chooses a song, toggles
 * play/pause, seeks, skips or finishes a track; devices never fight over
 * position updates — they compute the canonical position locally from
 * `positionMs + (now - updatedAt)` and correct drift on their own.
 */

const MAX_QUEUE = 100;
const ENDED_TOLERANCE_MS = 3500;

function nowMs() {
  return Date.now();
}

export class EnsembleStore {
  constructor({ library, log } = {}) {
    this.library = library;
    this.log = log || (() => {});
    this.state = {
      trackId: null,
      durationMs: 0,
      playing: false,
      positionMs: 0,
      updatedAt: nowMs(),
      revision: 0,
      queue: [],
      updatedBy: null,
    };
    this.clients = new Set();
    this.heartbeat = setInterval(() => this._heartbeat(), 15000);
    if (typeof this.heartbeat.unref === 'function') this.heartbeat.unref();
  }

  // ------------------------------------------------------------------ helpers
  _item(trackId) {
    if (!trackId || !this.library) return null;
    const found = this.library.findItem(trackId);
    if (!found || !found.item || found.item.kind !== 'audio') return null;
    return found;
  }

  _present(found) {
    const item = found.item;
    const collection = found.collection || {};
    return {
      id: item.id,
      kind: 'audio',
      name: item.name || item.fileName || '未知曲目',
      fileName: item.fileName || '',
      ext: item.ext || '',
      duration: Number(item.duration) || 0,
      artist: item.artist || '',
      album: item.album || '',
      year: item.year || null,
      trackNo: item.trackNo ?? null,
      hasArt: Boolean(item.hasArt || item.artRel),
      hasLyrics: Boolean(item.hasLyrics),
      codec: item.codec || '',
      art: item.hasArt || item.artRel ? `/api/art/${item.id}?w=720` : null,
      collectionId: collection.id || '',
      collectionName: collection.name || '',
    };
  }

  _effectivePosition(state, at = nowMs()) {
    if (!state.trackId) return 0;
    let pos = Math.max(0, Number(state.positionMs) || 0);
    if (state.playing) pos += Math.max(0, at - state.updatedAt);
    const duration = Math.max(0, Number(state.durationMs) || 0);
    if (duration > 0) pos = Math.min(pos, duration);
    return Math.round(pos);
  }

  snapshot(at = nowMs()) {
    const found = this._item(this.state.trackId);
    const track = found ? this._present(found) : null;
    const active = Boolean(track);
    const queue = [];
    for (const id of this.state.queue || []) {
      const q = this._item(id);
      if (q) queue.push(this._present(q));
    }
    return {
      ok: true,
      room: 'ensemble',
      active,
      track,
      queue,
      playing: active ? Boolean(this.state.playing) : false,
      positionMs: active ? this._effectivePosition(this.state, at) : 0,
      durationMs: active ? Math.max(0, Number(this.state.durationMs) || 0) : 0,
      revision: this.state.revision,
      updatedAt: this.state.updatedAt,
      updatedBy: this.state.updatedBy || null,
      serverTime: at,
    };
  }

  _commit(patch, updatedBy, { broadcast = true } = {}) {
    const at = nowMs();
    Object.assign(this.state, patch, {
      updatedAt: at,
      revision: this.state.revision + 1,
      updatedBy: updatedBy || 'local',
    });
    if (broadcast) this.broadcast();
    return this.snapshot(at);
  }

  _advance(updatedBy) {
    // Pop queued songs until a still-existing audio item is found.
    let nextFound = null;
    while (this.state.queue.length) {
      const id = this.state.queue.shift();
      const found = this._item(id);
      if (found) {
        nextFound = found;
        break;
      }
    }
    if (nextFound) {
      const item = nextFound.item;
      return this._commit({
        trackId: item.id,
        durationMs: Math.round((Number(item.duration) || 0) * 1000),
        playing: true,
        positionMs: 0,
      }, updatedBy);
    }
    // Queue empty: loop the current track from the beginning.
    if (!this._item(this.state.trackId)) {
      return this._commit({ trackId: null, durationMs: 0, playing: false, positionMs: 0, queue: [] }, updatedBy);
    }
    return this._commit({ playing: true, positionMs: 0 }, updatedBy);
  }

  // ----------------------------------------------------------------- commands
  select(trackId, updatedBy) {
    const found = this._item(trackId);
    if (!found) throw new EnsembleError('track_not_found', '找不到这首音乐。');
    const item = found.item;
    return this._commit({
      trackId: item.id,
      durationMs: Math.round((Number(item.duration) || 0) * 1000),
      playing: true,
      positionMs: 0,
    }, updatedBy);
  }

  enqueue(trackId, updatedBy) {
    const found = this._item(trackId);
    if (!found) throw new EnsembleError('track_not_found', '找不到这首音乐。');
    const item = found.item;
    if (!this._item(this.state.trackId)) {
      return this.select(trackId, updatedBy);
    }
    const queue = this.state.queue.slice();
    if (queue.length >= MAX_QUEUE) throw new EnsembleError('queue_full', '合奏队列已满（最多 100 首）。');
    queue.push(item.id);
    return this._commit({ queue }, updatedBy);
  }

  removeQueued(index, updatedBy) {
    const idx = Number(index);
    if (!Number.isInteger(idx) || idx < 0 || idx >= this.state.queue.length) {
      throw new EnsembleError('bad_queue_index', '队列里没有这一项。');
    }
    const queue = this.state.queue.slice();
    queue.splice(idx, 1);
    return this._commit({ queue }, updatedBy);
  }

  setPlaying(playing, updatedBy) {
    if (!this._item(this.state.trackId)) throw new EnsembleError('no_track', '合奏里还没有正在播放的歌曲。');
    const at = nowMs();
    const current = this._effectivePosition(this.state, at);
    const duration = Math.max(0, Number(this.state.durationMs) || 0);
    const nextPlaying = Boolean(playing);
    let position = current;
    if (nextPlaying && duration > 0 && current >= duration - 250) position = 0;
    return this._commit({ playing: nextPlaying, positionMs: position }, updatedBy);
  }

  seek(positionMs, updatedBy) {
    if (!this._item(this.state.trackId)) throw new EnsembleError('no_track', '合奏里还没有正在播放的歌曲。');
    const duration = Math.max(0, Number(this.state.durationMs) || 0);
    let position = Number(positionMs);
    if (!Number.isFinite(position)) throw new EnsembleError('bad_position', '进度参数无效。');
    position = Math.max(0, Math.round(position));
    if (duration > 0) position = Math.min(position, duration);
    return this._commit({ positionMs: position }, updatedBy);
  }

  next(updatedBy) {
    if (!this._item(this.state.trackId)) throw new EnsembleError('no_track', '合奏里还没有正在播放的歌曲。');
    return this._advance(updatedBy);
  }

  ended({ trackId, revision }, updatedBy) {
    if (!this.state.trackId || !this.state.playing) return this.snapshot();
    if (trackId && String(trackId) !== this.state.trackId) return this.snapshot();
    if (revision !== undefined && Number(revision) !== this.state.revision) return this.snapshot();
    const effective = this._effectivePosition(this.state);
    const duration = Math.max(0, Number(this.state.durationMs) || 0);
    // Tolerate clocks / device buffering a little; reject clearly premature ends.
    if (duration > 0 && effective < duration - ENDED_TOLERANCE_MS) return this.snapshot();
    return this._advance(updatedBy);
  }

  clear(updatedBy) {
    return this._commit({
      trackId: null,
      durationMs: 0,
      playing: false,
      positionMs: 0,
      queue: [],
    }, updatedBy);
  }

  // --------------------------------------------------------------------- SSE
  subscribe(req, res) {
    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    if (typeof res.flushHeaders === 'function') res.flushHeaders();
    try {
      res.write('retry: 2500\n\n');
      res.write(`event: state\ndata: ${JSON.stringify(this.snapshot())}\n\n`);
    } catch {}
    this.clients.add(res);
    const cleanup = () => {
      this.clients.delete(res);
    };
    req.on('close', cleanup);
    req.on('aborted', cleanup);
    res.on('error', cleanup);
  }

  broadcast() {
    if (!this.clients.size) return;
    const payload = `event: state\ndata: ${JSON.stringify(this.snapshot())}\n\n`;
    for (const res of Array.from(this.clients)) {
      try {
        res.write(payload);
      } catch {
        this.clients.delete(res);
      }
    }
  }

  _heartbeat() {
    if (!this.clients.size) return;
    for (const res of Array.from(this.clients)) {
      try {
        res.write(': ping\n\n');
      } catch {
        this.clients.delete(res);
      }
    }
  }

  close() {
    clearInterval(this.heartbeat);
    for (const res of Array.from(this.clients)) {
      try { res.end(); } catch {}
    }
    this.clients.clear();
  }
}

export class EnsembleError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}
