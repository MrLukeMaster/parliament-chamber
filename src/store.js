'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { SCHEMA_VERSION, iso } = require('./domain');

function defaultState() {
  return {
    schemaVersion: SCHEMA_VERSION,
    createdAt: iso(),
    updatedAt: iso(),
    authSecret: crypto.randomBytes(32).toString('hex'),
    admin: {
      passwordHash: null,
      tokenVersion: 1,
      updatedAt: null,
    },
    room: {
      name: '第一议会厅',
      passwordHash: null,
      joinOpen: true,
      updatedAt: null,
    },
    members: [],
    sessions: [],
    topics: [],
    votes: {},
    speaker: {
      current: null,
      queue: [],
    },
    announcements: [],
    audit: [],
    counters: {
      member: 0,
      session: 0,
      topic: 0,
    },
    lastResult: null,
  };
}

function normalizeState(raw) {
  if (!raw || typeof raw !== 'object') {
    throw new Error('数据文件格式无效。');
  }
  if (Number(raw.schemaVersion) > SCHEMA_VERSION) {
    throw new Error(
      `数据版本 ${raw.schemaVersion} 高于当前程序支持的版本 ${SCHEMA_VERSION}，请升级程序后再试。`,
    );
  }
  const base = defaultState();
  const state = {
    ...base,
    ...raw,
    admin: { ...base.admin, ...(raw.admin || {}) },
    room: { ...base.room, ...(raw.room || {}) },
    speaker: { ...base.speaker, ...(raw.speaker || {}) },
    counters: { ...base.counters, ...(raw.counters || {}) },
  };
  for (const key of ['members', 'sessions', 'topics', 'announcements', 'audit']) {
    if (!Array.isArray(state[key])) state[key] = [];
  }
  if (!state.votes || typeof state.votes !== 'object' || Array.isArray(state.votes)) {
    state.votes = {};
  }
  if (!state.speaker.queue || !Array.isArray(state.speaker.queue)) {
    state.speaker.queue = [];
  }
  if (!/^[a-f0-9]{64}$/i.test(String(state.authSecret || ''))) {
    state.authSecret = crypto.randomBytes(32).toString('hex');
  }
  state.schemaVersion = SCHEMA_VERSION;
  return state;
}

class JsonStore {
  constructor({ dataDir }) {
    this.dataDir = path.resolve(dataDir);
    this.file = path.join(this.dataDir, 'parliament.json');
    this.backupFile = `${this.file}.bak`;
    this.tmpFile = `${this.file}.tmp`;
    this.state = null;
    this.queue = Promise.resolve();
    this.saving = false;
  }

  async init() {
    await fs.mkdir(this.dataDir, { recursive: true });
    let rawText = null;
    try {
      rawText = await fs.readFile(this.file, 'utf8');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }

    if (rawText === null) {
      this.state = defaultState();
      await this.persist(this.state);
      return this.state;
    }

    try {
      this.state = normalizeState(JSON.parse(rawText));
    } catch (primaryError) {
      const corruptPath = `${this.file}.corrupt-${Date.now()}`;
      await fs.rename(this.file, corruptPath).catch(() => {});
      console.error(`[store] 主数据文件损坏：${primaryError.message}`);
      console.error(`[store] 已保留损坏文件：${corruptPath}`);
      let recovered = null;
      try {
        const backupText = await fs.readFile(this.backupFile, 'utf8');
        recovered = normalizeState(JSON.parse(backupText));
        console.warn('[store] 已从备份恢复数据。');
      } catch (backupError) {
        throw new Error(
          `无法读取议会数据（主文件：${primaryError.message}；备份：${backupError.message}）。` +
            `损坏文件保存在 ${corruptPath}，请手动修复或移除后重启。`,
        );
      }
      this.state = recovered;
      await this.persist(recovered);
    }
    return this.state;
  }

  get() {
    if (!this.state) throw new Error('数据存储尚未初始化。');
    return this.state;
  }

  async update(mutator) {
    const run = async () => {
      const draft = structuredClone(this.get());
      const result = await mutator(draft);
      draft.updatedAt = iso();
      await this.persist(draft);
      this.state = draft;
      return result;
    };
    const operation = this.queue.then(run, run);
    // Keep the chain alive after a rejected operation, while still rejecting
    // the caller that owns this particular update.
    this.queue = operation.catch(() => {});
    return operation;
  }

  async persist(state) {
    this.saving = true;
    try {
      const text = `${JSON.stringify(state, null, 2)}\n`;
      await fs.writeFile(this.tmpFile, text, { mode: 0o600 });
      try {
        await fs.copyFile(this.file, this.backupFile);
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
      await fs.rename(this.tmpFile, this.file);
    } finally {
      this.saving = false;
    }
  }
}

module.exports = { JsonStore, defaultState, normalizeState };
