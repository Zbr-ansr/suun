import { STARTER_NODES, MODEL_ID } from './config.js';

const DB_NAME = location.pathname.includes('/tests/') ? 'suun-test' : 'suun';
const STORES = ['nodes', 'items', 'captures', 'meta'];
let opening = null;

const result = (req) => new Promise((resolve, reject) => {
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});
const finished = (t) => new Promise((resolve, reject) => {
  t.oncomplete = () => resolve();
  t.onabort = () => reject(t.error || new Error('Transaction aborted'));
});

export function openDb() {
  if (opening) return opening;
  const req = indexedDB.open(DB_NAME, 1);
  req.onupgradeneeded = () => {
    const db = req.result;
    db.createObjectStore('nodes', { keyPath: 'id' });
    db.createObjectStore('items', { keyPath: 'id' }).createIndex('nodeId', 'nodeId');
    db.createObjectStore('captures', { keyPath: 'id' });
    db.createObjectStore('meta', { keyPath: 'key' });
  };
  opening = result(req).then((db) => {
    db.onversionchange = () => { db.close(); opening = null; };
    return db;
  });
  opening.catch(() => { opening = null; });
  return opening;
}

const read = async (store) => (await openDb()).transaction(store).objectStore(store);

async function write(names, change) {
  const t = (await openDb()).transaction(names, 'readwrite');
  const done = finished(t);
  done.catch(() => {});
  try {
    const out = await change(...names.map((n) => t.objectStore(n)));
    await done;
    return out;
  } catch (e) {
    if (t.error === null) t.abort();
    throw e;
  }
}

async function patchOne(name, id, change) {
  return write([name], async (store) => {
    const old = await result(store.get(id));
    if (!old) throw new Error(`Not found in ${name}: ${id}`);
    const next = { ...change(old), id };
    store.put(next);
    return next;
  });
}

const add = (name, record) => write([name], (store) => { store.put(record); return record; });
const newRecord = (fields) => ({ id: crypto.randomUUID(), createdAt: Date.now(), ...fields });
const blankNode = (fields) => newRecord({ anchorVec: null, examples: [], exampleVecs: null, ...fields });
const noVectors = (node) => ({ ...node, anchorVec: null, exampleVecs: null });

export function prepareDb() {
  return write(['nodes', 'items', 'meta'], async (nodes, items, meta) => {
    if (!await result(meta.get('seeded'))) {
      STARTER_NODES.forEach((n, i) => nodes.put(blankNode({ ...n, examples: [...n.examples], order: i + 1 })));
      meta.put({ key: 'seeded', value: true });
    }
    if ((await result(meta.get('model')))?.value !== MODEL_ID) {
      (await result(nodes.getAll())).forEach((n) => nodes.put(noVectors(n)));
      (await result(items.getAll())).forEach((i) => items.put({ ...i, vec: null }));
      meta.put({ key: 'model', value: MODEL_ID });
    }
  });
}

export async function getNodes() {
  return (await result((await read('nodes')).getAll())).sort((a, b) => a.order - b.order);
}

export function addNode({ name, type, description, colour, icon }) {
  return write(['nodes'], async (store) => {
    const last = (await result(store.getAll())).reduce((m, n) => Math.max(m, n.order), 0);
    const node = blankNode({ name, type, description, colour, icon, order: last + 1 });
    store.put(node);
    return node;
  });
}

export function updateNode(id, patch) {
  return patchOne('nodes', id, (old) => {
    const next = { ...old, ...patch };
    if ('name' in patch || 'description' in patch) next.anchorVec = null;
    return next;
  });
}

export function deleteNode(id) {
  return write(['nodes', 'items'], async (nodes, items) => {
    nodes.delete(id);
    (await result(items.index('nodeId').getAllKeys(id))).forEach((key) => items.delete(key));
  });
}

export async function getItems(nodeId) {
  return (await result((await read('items')).index('nodeId').getAll(nodeId))).sort((a, b) => a.createdAt - b.createdAt);
}
export const getAllItems = async () => result((await read('items')).getAll());
export const addItem = ({ nodeId, text, captureId, confirmed = false, vec = null }) =>
  add('items', newRecord({ nodeId, text, captureId, confirmed, vec, done: false }));
export const updateItem = (id, patch) => patchOne('items', id, (old) => ({ ...old, ...patch }));
export const deleteItem = (id) => write(['items'], (store) => { store.delete(id); });
export const restoreItem = (item) => add('items', item);

export const addCapture = ({ text, source }) => add('captures', newRecord({ text, source }));
export async function getCaptures() {
  return (await result((await read('captures')).getAll())).sort((a, b) => b.createdAt - a.createdAt);
}

export async function exportAll() {
  const [nodes, items, captures] = await Promise.all([getNodes(), getAllItems(), getCaptures()]);
  return {
    app: 'suun', version: 1, exportedAt: Date.now(),
    nodes: nodes.map(noVectors), items: items.map((i) => ({ ...i, vec: null })), captures
  };
}

export const isBackup = (obj) => obj?.app === 'suun' && obj.version === 1 &&
  ['nodes', 'items', 'captures'].every((k) => Array.isArray(obj[k]) && obj[k].every((r) => r?.id));

export async function importAll(obj) {
  if (!isBackup(obj)) throw new Error('Not a Suun backup');
  await write(STORES, (nodes, items, captures, meta) => {
    [nodes, items, captures, meta].forEach((s) => s.clear());
    obj.nodes.forEach((n) => nodes.put({ ...noVectors(n), examples: n.examples || [] }));
    obj.items.forEach((i) => items.put({ ...i, vec: null }));
    obj.captures.forEach((c) => captures.put(c));
    meta.put({ key: 'seeded', value: true });
    meta.put({ key: 'model', value: MODEL_ID });
  });
}
