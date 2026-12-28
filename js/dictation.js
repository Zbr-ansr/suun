import { MISHEARD } from './config.js';
import { loadModel, transcribe } from './models.js';

const RATE = 16000;
const LONGEST_MS = 3 * 60 * 1000;
const TOO_QUIET = 0.01;

export const MIC = { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: true };

export const canRecord = () => Boolean(navigator.mediaDevices?.getUserMedia && window.MediaRecorder && window.Worker);

export const cleanTranscript = (text) => MISHEARD
  .reduce((s, [heard, meant]) => s.replace(heard, meant), text.replace(/\[[^\]]*\]|\([^)]*\)/g, ' '))
  .replace(/\s+/g, ' ').trim();

export async function toSamples(blob) {
  const ctx = new AudioContext({ sampleRate: RATE });
  try {
    const audio = await ctx.decodeAudioData(await blob.arrayBuffer());
    const samples = new Float32Array(audio.length);
    for (let c = 0; c < audio.numberOfChannels; c++) {
      audio.getChannelData(c).forEach((x, i) => { samples[i] += x / audio.numberOfChannels; });
    }
    return samples;
  } finally {
    ctx.close();
  }
}

export const loudest = (samples) => samples.reduce((m, x) => Math.max(m, Math.abs(x)), 0);

export function level(samples) {
  const gain = 0.9 / loudest(samples);
  return samples.map((x) => x * gain);
}

function watchLevel(stream, onLevel) {
  const ctx = new AudioContext();
  const meter = ctx.createAnalyser();
  ctx.createMediaStreamSource(stream).connect(meter);
  const wave = new Float32Array(meter.fftSize);
  const timer = setInterval(() => {
    meter.getFloatTimeDomainData(wave);
    onLevel(Math.min(1, loudest(wave) * 3));
  }, 80);
  return () => { clearInterval(timer); ctx.close(); };
}

export function createRecogniser({ onListening, onLevel, onWorking, onText, onError }) {
  const last = { blob: null, seconds: 0, peak: 0, heard: '', took: 0 };
  let recorder = null;

  async function toText(samples) {
    onWorking();
    const start = performance.now();
    try {
      last.heard = await transcribe(level(samples));
      last.took = (performance.now() - start) / 1000;
      onText(cleanTranscript(last.heard));
    } catch {
      onError('model', () => toText(samples));
    }
  }

  async function finish(blob) {
    onWorking();
    let samples;
    try {
      samples = await toSamples(blob);
    } catch {
      onError('unreadable');
      return;
    }
    Object.assign(last, { blob, seconds: samples.length / RATE, peak: loudest(samples), heard: '', took: 0 });
    if (last.seconds < 0.4 || last.peak < TOO_QUIET) onError('silent');
    else await toText(samples);
  }

  return {
    last,
    async start() {
      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: MIC });
      } catch (e) {
        onError(['NotAllowedError', 'SecurityError'].includes(e.name) ? 'blocked' : 'no-mic');
        return;
      }
      const parts = [];
      const unwatch = watchLevel(stream, onLevel);
      recorder = new MediaRecorder(stream);
      const timer = setTimeout(() => recorder.stop(), LONGEST_MS);
      recorder.ondataavailable = (e) => parts.push(e.data);
      recorder.onstop = () => {
        clearTimeout(timer);
        unwatch();
        stream.getTracks().forEach((t) => t.stop());
        finish(new Blob(parts, { type: recorder.mimeType }));
      };
      recorder.start();
      onListening();
      loadModel('voice').catch(() => {});
    },
    stop() {
      if (recorder?.state === 'recording') recorder.stop();
    }
  };
}
