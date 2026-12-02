import crypto from 'node:crypto';
import { dbState } from './db.js';
import * as models from './models/index.js';

/**
 * Petit moteur de stockage en mémoire compatible avec l'API Mongoose utilisée
 * par l'application. Il permet de démarrer la plateforme sans MongoDB.
 * Les données ne sont PAS persistantes : l'interface l'indique clairement.
 */
class MemoryQuery {
  constructor(executor) {
    this.executor = executor;
    this._sort = null;
    this._skip = 0;
    this._limit = 0;
  }

  sort(spec) { this._sort = spec; return this; }
  skip(n) { this._skip = Number(n) || 0; return this; }
  limit(n) { this._limit = Number(n) || 0; return this; }
  lean() { return this; }
  select() { return this; }
  populate() { return this; }

  then(onFulfilled, onRejected) { return this._run().then(onFulfilled, onRejected); }
  catch(onRejected) { return this._run().catch(onRejected); }
  finally(fn) { return this._run().finally(fn); }

  async _run() {
    let docs = await this.executor();
    if (this._sort) {
      const entries = Object.entries(this._sort);
      docs = [...docs].sort((a, b) => {
        for (const [key, dir] of entries) {
          const av = keyValue(a, key);
          const bv = keyValue(b, key);
          if (av === bv) continue;
          if (av == null) return 1;
          if (bv == null) return -1;
          const cmp = av > bv ? 1 : -1;
          return dir === -1 || dir === 'desc' ? -cmp : cmp;
        }
        return 0;
      });
    }
    if (this._skip) docs = docs.slice(this._skip);
    if (this._limit) docs = docs.slice(0, this._limit);
    return docs.map(clone);
  }
}

const keyValue = (obj, key) => key.split('.').reduce((acc, part) => (acc == null ? acc : acc[part]), obj);
const clone = (value) => (value == null ? value : structuredClone(value));

function matchesQuery(doc, query = {}) {
  if (!query || typeof query !== 'object') return true;
  return Object.entries(query).every(([key, expected]) => {
    if (key === '$or') return expected.some((q) => matchesQuery(doc, q));
    if (key === '$and') return expected.every((q) => matchesQuery(doc, q));
    const actual = keyValue(doc, key);
    if (expected && typeof expected === 'object' && !Array.isArray(expected) && !(expected instanceof Date) && Object.keys(expected).some((k) => k.startsWith('$'))) {
      return Object.entries(expected).every(([op, value]) => {
        switch (op) {
          case '$in': return Array.isArray(value) && value.some((v) => looseEqual(actual, v));
          case '$nin': return Array.isArray(value) && !value.some((v) => looseEqual(actual, v));
          case '$ne': return !looseEqual(actual, value);
          case '$gte': return actual != null && compare(actual, value) >= 0;
          case '$lte': return actual != null && compare(actual, value) <= 0;
          case '$gt': return actual != null && compare(actual, value) > 0;
          case '$lt': return actual != null && compare(actual, value) < 0;
          case '$regex': {
            const re = value instanceof RegExp ? value : new RegExp(value, expected.$options || 'i');
            return re.test(String(actual ?? ''));
          }
          case '$exists': return (actual !== undefined) === Boolean(value);
          default: return false;
        }
      });
    }
    if (Array.isArray(actual)) return actual.some((v) => looseEqual(v, expected));
    return looseEqual(actual, expected);
  });
}

function looseEqual(a, b) {
  if (a == null || b == null) return a == null && b == null;
  if (a instanceof Date || b instanceof Date) return new Date(a).getTime() === new Date(b).getTime();
  return String(a) === String(b);
}

function compare(a, b) {
  const da = new Date(a);
  const db = new Date(b);
  if (!Number.isNaN(da.getTime()) && !Number.isNaN(db.getTime()) && String(a).length > 10) return da - db;
  if (typeof a === 'number' || typeof b === 'number') return Number(a) - Number(b);
  return String(a).localeCompare(String(b));
}

function applyUpdate(doc, update) {
  if (!update || typeof update !== 'object') return doc;
  if (update.$set) {
    for (const [key, value] of Object.entries(update.$set)) setPath(doc, key, value);
  }
  if (update.$unset) {
    for (const key of Object.keys(update.$unset)) unsetPath(doc, key);
  }
  if (update.$inc) {
    for (const [key, value] of Object.entries(update.$inc)) setPath(doc, key, (keyValue(doc, key) || 0) + value);
  }
  if (update.$push) {
    for (const [key, value] of Object.entries(update.$push)) {
      const arr = keyValue(doc, key);
      if (Array.isArray(arr)) arr.push(...(Array.isArray(value) ? value : [value]));
    }
  }
  for (const [key, value] of Object.entries(update)) {
    if (!key.startsWith('$')) setPath(doc, key, value);
  }
  doc.updatedAt = new Date();
  return doc;
}

function setPath(doc, path, value) {
  const parts = path.split('.');
  let target = doc;
  for (let i = 0; i < parts.length - 1; i += 1) {
    if (target[parts[i]] == null || typeof target[parts[i]] !== 'object') target[parts[i]] = {};
    target = target[parts[i]];
  }
  target[parts.at(-1)] = value;
}

function unsetPath(doc, path) {
  const parts = path.split('.');
  let target = doc;
  for (let i = 0; i < parts.length - 1; i += 1) {
    target = target?.[parts[i]];
    if (!target) return;
  }
  delete target[parts.at(-1)];
}

class MemoryModel {
  constructor(name) {
    this.name = name;
    this.docs = [];
  }

  _id() { return crypto.randomBytes(12).toString('hex'); }
  _filter(query) { return (doc) => matchesQuery(doc, query); }

  find(query = {}) {
    return new MemoryQuery(async () => this.docs.filter(this._filter(query)));
  }

  findOne(query = {}) {
    return new MemoryQuery(async () => {
      const found = this.docs.find(this._filter(query));
      return found ? [clone(found)] : [null];
    }).then((arr) => arr[0]);
  }

  findById(id) { return this.findOne({ _id: id }); }

  countDocuments(query = {}) {
    return new MemoryQuery(async () => this.docs.filter(this._filter(query))).then((docs) => docs.length);
  }

  distinct(key, query = {}) {
    return new MemoryQuery(async () => [...new Set(this.docs.filter(this._filter(query)).map((d) => keyValue(d, key)).filter((v) => v != null))]);
  }

  async create(data) {
    const doc = {
      ...clone(data),
      _id: data._id || this._id(),
      createdAt: data.createdAt ? new Date(data.createdAt) : new Date(),
      updatedAt: new Date(),
    };
    this.docs.push(doc);
    return clone(doc);
  }

  async insertMany(data) {
    const created = [];
    for (const item of data) created.push(await this.create(item));
    return created;
  }

  findByIdAndUpdate(id, update, options = {}) {
    return this.findOneAndUpdate({ _id: id }, update, options);
  }

  findOneAndUpdate(query, update, options = {}) {
    return new MemoryQuery(async () => {
      const doc = this.docs.find(this._filter(query));
      if (!doc) return [null];
      applyUpdate(doc, update);
      return [clone(doc)];
    },).then((arr) => arr[0]);
  }

  async updateOne(query, update) {
    const doc = this.docs.find(this._filter(query));
    if (!doc) return { matchedCount: 0, modifiedCount: 0 };
    applyUpdate(doc, update);
    return { matchedCount: 1, modifiedCount: 1 };
  }

  async deleteOne(query) {
    const index = this.docs.findIndex(this._filter(query));
    if (index === -1) return { deletedCount: 0 };
    this.docs.splice(index, 1);
    return { deletedCount: 1 };
  }

  deleteMany(query = {}) {
    return new MemoryQuery(async () => {
      const keep = this.docs.filter((doc) => !matchesQuery(doc, query));
      const deleted = this.docs.length - keep.length;
      this.docs = keep;
      return [{ deletedCount: deleted }];
    }).then((arr) => arr[0]);
  }

  findByIdAndDelete(id) { return this.findOneAndDelete({ _id: id }); }

  findOneAndDelete(query) {
    return new MemoryQuery(async () => {
      const index = this.docs.findIndex(this._filter(query));
      if (index === -1) return [null];
      const [doc] = this.docs.splice(index, 1);
      return [clone(doc)];
    }).then((arr) => arr[0]);
  }
}

const memoryModels = new Map();
const memoryModel = (name) => {
  if (!memoryModels.has(name)) memoryModels.set(name, new MemoryModel(name));
  return memoryModels.get(name);
};

export function model(name) {
  return dbState.connected ? models[name] : memoryModel(name);
}

export function memoryModelFor(name) {
  return memoryModel(name);
}

export { clone };
