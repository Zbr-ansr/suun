const pending = new Map();
const watchers = {};
let worker = null;
let lastId = 0;

function startWorker() {
  worker = new Worker(new URL('./models-worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => {
    if (data.progress) { watchers[data.model]?.(data.progress); return; }
    const { resolve, reject } = pending.get(data.id);
    pending.delete(data.id);
    if (data.error) reject(new Error(data.error)); else resolve(data.result);
  };
  worker.onerror = () => {
    worker.terminate();
    worker = null;
    pending.forEach(({ reject }) => reject(new Error('worker stopped')));
    pending.clear();
  };
}

function ask(job, input) {
  if (!worker) startWorker();
  return new Promise((resolve, reject) => {
    pending.set(++lastId, { resolve, reject });
    worker.postMessage({ id: lastId, job, input });
  });
}

export const watchModel = (name, onProgress) => { watchers[name] = onProgress; };
export const loadModel = (name) => ask('load', name);
export const embed = (texts) => ask('embed', texts);
export const transcribe = (audio) => ask('transcribe', audio);
