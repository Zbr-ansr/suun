import { TRANSFORMERS_URL, MODEL_ID, VOICE_MODEL } from './config.js';
import { createDownloader, dropOldModels } from './downloader.js';

const MODELS = {
  sorter: ['feature-extraction', MODEL_ID],
  voice: ['automatic-speech-recognition', VOICE_MODEL]
};
const loading = {};
let library = null;

const downloader = createDownloader((url, progress) => {
  self.postMessage({ model: url.includes(VOICE_MODEL) ? 'voice' : 'sorter', progress });
});

async function openLibrary() {
  await downloader.get(TRANSFORMERS_URL);
  const lib = await import(TRANSFORMERS_URL);
  lib.env.fetch = downloader.get;
  if (self.crossOriginIsolated) lib.env.backends.onnx.wasm.numThreads = Math.min(4, navigator.hardwareConcurrency || 1);
  return lib;
}

async function open(name) {
  library ||= openLibrary();
  library.catch(() => { library = null; });
  const lib = await library;
  const [task, id] = MODELS[name];
  const model = await lib.pipeline(task, id, { dtype: 'q8' });
  downloader.clearParts(id);
  dropOldModels([MODEL_ID, VOICE_MODEL]);
  return model;
}

function load(name) {
  loading[name] ||= open(name);
  loading[name].catch(() => { loading[name] = null; });
  return loading[name];
}

const JOBS = {
  load: async (name) => { await load(name); },
  async embed(texts) {
    const model = await load('sorter');
    const vecs = [];
    for (const text of texts) {
      const { data } = await model([text], { pooling: 'cls', normalize: true });
      vecs.push(Float32Array.from(data));
    }
    return vecs;
  },
  async transcribe(audio) {
    const model = await load('voice');
    const { text } = await model(audio, { chunk_length_s: 30, stride_length_s: 5 });
    return text;
  }
};

self.onmessage = async ({ data: { id, job, input } }) => {
  try {
    self.postMessage({ id, result: await JOBS[job](input) });
  } catch (e) {
    self.postMessage({ id, error: String(e?.message || e) });
  }
};
