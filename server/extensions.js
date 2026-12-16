import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { pathToFileURL } from 'node:url';

/**
 * In-process extension host.
 *
 * Extensions are ES modules inside ./extensions that export
 *   { id, name, version, description, setup(ctx) }
 * and receive a context with a dedicated Express router, library events,
 * read-only library helpers and small utilities.
 *
 * Extensions share the Node process, so only load code you trust.
 */
export class ExtensionHost {
  constructor({ root, app, mount, library, config, log = console.log, dataDir, cacheDir }) {
    this.root = root;
    this.app = app;
    this.mount = mount || app;
    this.library = library;
    this.config = config;
    this.log = log;
    this.dataDir = dataDir;
    this.cacheDir = cacheDir;
    this.loaded = [];
    this.errors = [];
    this.listeners = [];
  }

  options() {
    const raw = this.config?.extensions;
    if (raw === false) return { enabled: false, allow: [] };
    if (!raw || typeof raw !== 'object') return { enabled: true, allow: null };
    return {
      enabled: raw.enabled !== false,
      allow: Array.isArray(raw.allow) && raw.allow.length ? raw.allow : null,
    };
  }

  async load() {
    const { enabled, allow } = this.options();
    if (!enabled) {
      this.log('extensions: disabled by config');
      return this;
    }
    const dir = path.join(this.root, 'extensions');
    let files = [];
    try {
      files = fs
        .readdirSync(dir)
        .filter((name) => /\.(mjs|js)$/i.test(name) && !name.startsWith('_'))
        .sort();
    } catch {
      this.log('extensions: no ./extensions directory');
      return this;
    }
    for (const file of files) {
      const id = path.basename(file).replace(/\.(mjs|js)$/i, '');
      if (allow && !allow.includes(id)) continue;
      try {
        const mod = await import(pathToFileURL(path.join(dir, file)).href);
        const ext = mod.default || mod;
        if (!ext || typeof ext.setup !== 'function' || !ext.id) {
          this.errors.push({ id, error: 'missing id or setup()' });
          this.log(`extensions: ${file} skipped (missing id or setup)`);
          continue;
        }
        const router = express.Router();
        const basePath = `/api/ext/${ext.id}`;
        const ctx = this.#context(ext, router);
        const dispose = await ext.setup(ctx);
        this.mount.use(`/${ext.id}`, router);
        this.loaded.push({
          id: ext.id,
          name: ext.name || ext.id,
          version: ext.version || '0.0.0',
          description: ext.description || '',
          ui: ext.ui || null,
          config: ext.config || null,
          basePath,
          events: [...ctx.events],
          routes: [...ctx.routes],
          dispose: typeof dispose === 'function' ? dispose : null,
        });
        this.log(`extensions: loaded ${ext.id}@${ext.version || '0.0.0'} at ${basePath}`);
      } catch (error) {
        this.errors.push({ id, error: error.message });
        this.log(`extensions: ${id} failed: ${error.message}`);
      }
    }
    return this;
  }

  #context(ext, router) {
    const host = this;
    const events = new Set();
    const routes = [];
    const register = (method) => (route, ...handlers) => {
      routes.push(`${method.toUpperCase()} ${route}`);
      router[method](route, ...handlers);
      return ctx;
    };
    const ctx = {
      id: ext.id,
      config: this.config,
      log: (...args) => this.log(`[${ext.id}]`, ...args),
      router,
      events,
      routes,
      get: register('get'),
      post: register('post'),
      put: register('put'),
      delete: register('delete'),
      on(event, handler) {
        events.add(event);
        const off = host.library.on(event, (payload) => handler(payload, ctx));
        host.listeners.push(off);
        return ctx;
      },
      library: {
        get root() {
          return host.library.root;
        },
        get info() {
          return host.library.library;
        },
        get scan() {
          return host.library.state;
        },
        collections: () => host.library.library.collections,
        findCollection: (id) => host.library.findCollection(id),
        findItem: (id) => host.library.findItem(id),
        resolveRel: (rel) => host.library.resolveRel(rel),
        scan: (opts) => host.library.scan(opts),
      },
      notes: {
        read: () => host.notes?.read?.() ?? { notes: {}, folders: {} },
        write: (store) => host.notes?.write?.(store),
      },
      dirs: { data: this.dataDir, cache: this.cacheDir },
      configPath: path.join(this.root, 'config.json'),
      fetch: (...args) => globalThis.fetch(...args),
    };
    return ctx;
  }

  summary() {
    return {
      enabled: this.options().enabled,
      allow: this.options().allow,
      dir: path.join(this.root, 'extensions'),
      loaded: this.loaded.map(({ dispose, ...rest }) => rest),
      errors: this.errors,
    };
  }

  dispose() {
    for (const off of this.listeners) {
      try {
        off();
      } catch {}
    }
    this.listeners = [];
  }
}
