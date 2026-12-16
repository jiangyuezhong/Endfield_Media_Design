import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const ROLES = ['admin', 'editor', 'viewer'];
const DEFAULTS = {
  version: 1,
  auth: { enabled: false, sessionHours: 168, users: [] },
  rateLimit: { windowMs: 60_000, max: 300, loginWindowMs: 300_000, loginMax: 10 },
};

function integer(value, fallback, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.trunc(n)));
}

function normalizeUsername(value) {
  return String(value || '').trim().replace(/[^\w.@-]/g, '').slice(0, 64);
}

export class SecurityStore {
  constructor(root) {
    this.file = path.join(root, 'security.json');
    this.data = this.#load();
  }

  #load() {
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      return this.#normalize(raw);
    } catch {
      return this.#normalize(DEFAULTS);
    }
  }

  #normalize(raw) {
    const users = Array.isArray(raw?.auth?.users) ? raw.auth.users : [];
    return {
      version: 1,
      auth: {
        enabled: Boolean(raw?.auth?.enabled),
        sessionHours: integer(raw?.auth?.sessionHours, DEFAULTS.auth.sessionHours, 1, 24 * 365),
        users: users
          .filter((u) => u && normalizeUsername(u.username) && ROLES.includes(u.role) && u.salt && u.hash)
          .map((u) => ({
            username: normalizeUsername(u.username),
            role: u.role,
            salt: String(u.salt),
            hash: String(u.hash),
            createdAt: u.createdAt || new Date().toISOString(),
          })),
      },
      rateLimit: {
        windowMs: integer(raw?.rateLimit?.windowMs, DEFAULTS.rateLimit.windowMs, 1_000, 3_600_000),
        max: integer(raw?.rateLimit?.max, DEFAULTS.rateLimit.max, 1, 100_000),
        loginWindowMs: integer(raw?.rateLimit?.loginWindowMs, DEFAULTS.rateLimit.loginWindowMs, 1_000, 3_600_000),
        loginMax: integer(raw?.rateLimit?.loginMax, DEFAULTS.rateLimit.loginMax, 1, 1_000),
      },
    };
  }

  save() {
    const temp = this.file + '.tmp';
    fs.writeFileSync(temp, JSON.stringify(this.data, null, 2), 'utf8');
    fs.renameSync(temp, this.file);
  }

  publicConfig() {
    return {
      auth: {
        enabled: this.data.auth.enabled,
        sessionHours: this.data.auth.sessionHours,
        users: this.data.auth.users.map((u) => ({ username: u.username, role: u.role, createdAt: u.createdAt })),
      },
      rateLimit: { ...this.data.rateLimit },
    };
  }

  get authEnabled() {
    return this.data.auth.enabled;
  }

  get sessionSeconds() {
    return this.data.auth.sessionHours * 3600;
  }

  get rateLimit() {
    return this.data.rateLimit;
  }

  findUser(username) {
    const name = normalizeUsername(username).toLowerCase();
    return this.data.auth.users.find((u) => u.username.toLowerCase() === name) || null;
  }

  verify(username, password) {
    const user = this.findUser(username);
    if (!user || typeof password !== 'string' || !password) return null;
    try {
      const actual = Buffer.from(user.hash, 'hex');
      const expected = crypto.scryptSync(password, user.salt, actual.length || 64);
      if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) return null;
      return { username: user.username, role: user.role };
    } catch {
      return null;
    }
  }

  upsertUser({ username, password, role }) {
    const name = normalizeUsername(username);
    if (!name) throw new Error('用户名不能为空。');
    if (!ROLES.includes(role)) throw new Error('角色不合法。');
    if (password != null && String(password).length < 6) throw new Error('密码至少 6 位。');
    const existing = this.findUser(name);
    if (existing) {
      const admins = this.data.auth.users.filter((u) => u.role === 'admin');
      if (existing.role === 'admin' && role !== 'admin' && admins.length <= 1) throw new Error('不能降级最后一个管理员。');
      existing.role = role;
      if (password) {
        const salt = crypto.randomBytes(16).toString('hex');
        existing.salt = salt;
        existing.hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
      }
    } else {
      if (!password) throw new Error('新用户必须设置密码。');
      const salt = crypto.randomBytes(16).toString('hex');
      this.data.auth.users.push({
        username: name,
        role,
        salt,
        hash: crypto.scryptSync(String(password), salt, 64).toString('hex'),
        createdAt: new Date().toISOString(),
      });
    }
    this.save();
    return this.publicConfig();
  }

  removeUser(username) {
    const name = normalizeUsername(username).toLowerCase();
    const user = this.findUser(name);
    if (!user) throw new Error('用户不存在。');
    const admins = this.data.auth.users.filter((u) => u.role === 'admin');
    if (user.role === 'admin' && admins.length <= 1) throw new Error('不能删除最后一个管理员。');
    this.data.auth.users = this.data.auth.users.filter((u) => u.username.toLowerCase() !== name);
    this.save();
    return this.publicConfig();
  }

  updateSettings(input) {
    if (input?.auth?.enabled != null) this.data.auth.enabled = Boolean(input.auth.enabled);
    if (input?.auth?.sessionHours != null) {
      this.data.auth.sessionHours = integer(input.auth.sessionHours, this.data.auth.sessionHours, 1, 24 * 365);
    }
    if (input?.rateLimit) {
      this.data.rateLimit.windowMs = integer(input.rateLimit.windowMs, this.data.rateLimit.windowMs, 1_000, 3_600_000);
      this.data.rateLimit.max = integer(input.rateLimit.max, this.data.rateLimit.max, 1, 100_000);
      this.data.rateLimit.loginWindowMs = integer(input.rateLimit.loginWindowMs, this.data.rateLimit.loginWindowMs, 1_000, 3_600_000);
      this.data.rateLimit.loginMax = integer(input.rateLimit.loginMax, this.data.rateLimit.loginMax, 1, 1_000);
    }
    if (this.data.auth.enabled && !this.data.auth.users.some((u) => u.role === 'admin')) {
      this.data.auth.enabled = false;
      this.save();
      throw new Error('启用登录前至少需要一个管理员。');
    }
    this.save();
    return this.publicConfig();
  }
}

export { ROLES, normalizeUsername };
