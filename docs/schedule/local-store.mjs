import {decryptJSON, encryptJSON, storageKey} from './vault.mjs?v=20261126-quant-v1';
import {normalizeQuant} from './quant-core.mjs?v=20261126-quant-v1';
import {validateEvent, validateHubLocal, validatePersonalHub} from './schedule-core.mjs?v=20261103-personal-center';

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const safeId = id => typeof id === 'string' && id.length > 0 && id.length <= 180 &&
  !['__proto__', 'constructor', 'prototype'].includes(id);
const copy = value => value === undefined ? undefined : structuredClone(value);
const own = (value, key) => Object.hasOwn(value, key) ? value[key] : undefined;

export function validDataset(data) {
  return data && Array.isArray(data.events) && data.events.length <= 2000 &&
    data.events.every(validateEvent) && Array.isArray(data.courses) &&
    data.courses.every(course => course && typeof course.code === 'string' && typeof course.title === 'string') &&
    Array.isArray(data.coverage) && data.coverage.every(item => typeof item === 'string') &&
    /^\d{4}-\d{2}-\d{2}$/.test(data.checkedDate) && validatePersonalHub(data.personalHub);
}

export function normalizeLocal(old) {
  if (old === null || old === undefined) old = {};
  if (!isObject(old)) throw Error('本机修改数据格式不正确。');

  const {overrides = {}, additions = [], settings = {}, hub, importedDataset, quant} = old;
  if (!isObject(overrides) || !Array.isArray(additions) || additions.length > 2000 ||
      !additions.every(item => validateEvent(item) && safeId(item.id)) ||
      new Set(additions.map(item => item.id)).size !== additions.length ||
      Object.entries(overrides).some(([id, item]) => !safeId(id) || !isObject(item)) ||
      !isObject(settings) || !validateHubLocal(hub) ||
      (importedDataset !== undefined && !validDataset(importedDataset))) {
    throw Error('本机修改数据格式不正确。');
  }

  return {
    overrides: copy(overrides),
    additions: copy(additions),
    settings: copy(settings),
    ...(hub === undefined ? {} : {hub: copy(hub)}),
    ...(importedDataset === undefined ? {} : {importedDataset: copy(importedDataset)}),
    quant: normalizeQuant(quant),
  };
}

export class LocalConflictError extends Error {
  constructor() {
    super('另一个标签页修改了同一项。输入已保留，请核对最新记录后再试。');
    this.name = 'LocalConflictError';
  }
}

function equal(a, b) {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((value, i) => equal(value, b[i]));
  if (!isObject(a) || !isObject(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length &&
    keys.every(key => Object.hasOwn(b, key) && equal(a[key], b[key]));
}

export {equal as sameLocalValue};

function merge(base, draft, current, path = '') {
  if (equal(base, draft)) return current;
  if (equal(base, current) || equal(draft, current)) return draft;

  if ((path === 'additions' || path === 'hub.additions') &&
      [base, draft, current].every(value => value === undefined || Array.isArray(value))) {
    const toMap = (items = []) => Object.fromEntries(items.map(item => [item.id, item]));
    return Object.values(merge(toMap(base), toMap(draft), toMap(current), path + '.records'));
  }

  if ((base === undefined || isObject(base)) && isObject(draft) && isObject(current)) {
    const old = base ?? {};
    const result = [];
    for (const key of new Set([...Object.keys(current), ...Object.keys(draft), ...Object.keys(old)])) {
      if (!safeId(key)) throw new LocalConflictError();
      const value = merge(own(old, key), own(draft, key), own(current, key), path ? path + '.' + key : key);
      if (value !== undefined) result.push([key, value]);
    }
    return Object.fromEntries(result);
  }

  throw new LocalConflictError();
}

export function createLocalStore(session, {storage = globalThis.localStorage, key = storageKey(), locks = globalThis.navigator?.locks} = {}) {
  const decode = async raw => normalizeLocal(raw === null ? null :
    await decryptJSON(JSON.parse(raw), session.key, 'browser-state'));

  return {
    key,
    read: () => decode(storage.getItem(key)),
    async commit(base, draft) {
      if (!locks?.request) throw Error('此浏览器不支持安全的多标签页保存。请使用新版 Safari 或 Chrome。');
      return locks.request(key, async () => {
        const raw = storage.getItem(key);
        const current = await decode(raw);
        const merged = normalizeLocal(merge(normalizeLocal(base), normalizeLocal(draft), current));
        if (equal(current, merged)) return merged;
        const encrypted = await encryptJSON(merged, session.key, 'browser-state');
        if (storage.getItem(key) !== raw) throw new LocalConflictError();
        storage.setItem(key, JSON.stringify(encrypted));
        return merged;
      });
    },
  };
}
