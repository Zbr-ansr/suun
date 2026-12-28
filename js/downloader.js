const PARTS = 'suun-model-parts';
const CHUNK = 2 * 1024 * 1024;
const STALL_MS = 20000;
const TRIES = 6;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function resumable(lib, onProgress) {
  const files = new Map();
  const modelOf = (url) => url.split('/resolve/')[0];
  const filesOf = (model) => [...files.values()].filter((f) => f.model === model);
  let lastReport = 0;

  function report(url, state, force) {
    if (!force && Date.now() - lastReport < 250) return;
    lastReport = Date.now();
    const sum = (key) => filesOf(modelOf(url)).reduce((n, f) => n + f[key], 0);
    onProgress(url, { state, loaded: sum('loaded'), total: sum('total') });
  }

  async function withRetry(url, fn) {
    for (let i = 1; ; i++) {
      try {
        return await fn();
      } catch (e) {
        if (i === TRIES) throw e;
        report(url, 'retrying', true);
        await sleep(Math.min(15000, 1000 * 2 ** i));
      }
    }
  }

  async function getRange(url, start, end, onBytes) {
    const ctrl = new AbortController();
    let timer;
    const alive = () => { clearTimeout(timer); timer = setTimeout(() => ctrl.abort(), STALL_MS); };
    const parts = [];
    let got = 0;
    alive();
    try {
      const res = await fetch(url, { headers: { Range: `bytes=${start}-${end}` }, signal: ctrl.signal, cache: 'no-store' });
      if (res.status !== 206) throw new Error(`range ${res.status}`);
      const reader = res.body.getReader();
      for (let r = await reader.read(); !r.done; r = await reader.read()) {
        alive();
        parts.push(r.value);
        got += r.value.length;
        onBytes(r.value.length);
      }
      if (got !== end - start + 1) throw new Error('short piece');
      return { blob: new Blob(parts), total: Number(res.headers.get('Content-Range').split('/')[1]) };
    } catch (e) {
      onBytes(-got);
      throw e;
    } finally {
      clearTimeout(timer);
    }
  }

  async function download(url) {
    const { total } = await withRetry(url, () => getRange(url, 0, 0, () => {}));
    const file = { model: modelOf(url), loaded: 0, total, keys: [] };
    files.set(url, file);
    const cache = await caches.open(PARTS);
    const blobs = [];
    for (let start = 0; start < total; start += CHUNK) {
      const end = Math.min(total, start + CHUNK) - 1;
      const key = `${url}?part=${start / CHUNK}&size=${total}`;
      let blob = await (await cache.match(key))?.blob();
      if (blob?.size === end - start + 1) {
        file.loaded += blob.size;
      } else {
        ({ blob } = await withRetry(url, () => getRange(url, start, end, (n) => { file.loaded += n; report(url, 'downloading'); })));
        await cache.put(key, new Response(blob));
      }
      file.keys.push(key);
      blobs.push(blob);
      report(url, 'downloading');
    }
    report(url, filesOf(file.model).every((f) => f.loaded === f.total) ? 'preparing' : 'downloading', true);
    return new Response(new Blob(blobs), {
      headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(total) }
    });
  }

  const plainFetch = lib.env.fetch;
  lib.env.fetch = (url, init = {}) => {
    const whole = String(url).endsWith('.onnx') && !new Headers(init.headers).has('Range');
    return whole && (init.method || 'GET') === 'GET' ? download(String(url)) : plainFetch(url, init);
  };

  return async function clearParts(id) {
    const cache = await caches.open(PARTS);
    for (const [url, file] of files) if (url.includes(id)) await Promise.all(file.keys.map((k) => cache.delete(k)));
  };
}

export async function dropOldModels(current) {
  const cache = await caches.open('transformers-cache');
  const old = (await cache.keys()).filter(({ url }) => url.includes('/resolve/') && !current.some((id) => url.includes(id)));
  await Promise.all(old.map((req) => cache.delete(req)));
}

export async function isCached(id) {
  const keys = await (await caches.open('transformers-cache')).keys();
  return keys.some((req) => req.url.includes(id) && req.url.includes('decoder'));
}
