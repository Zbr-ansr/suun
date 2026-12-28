import { VOICE_MODEL } from './config.js';
import { isCached } from './downloader.js';
import { loadModel, watchModel } from './models.js';
import { canRecord, createRecogniser } from './dictation.js';
import { $, h, button, label, quote, openSheet, showToast } from './ui.js';

const ERRORS = {
  blocked: 'Microphone access is blocked. Allow it in the site settings.',
  'no-mic': 'No microphone found.',
  silent: 'No speech heard. Check the microphone and try again.',
  unreadable: 'That recording could not be read. Try again.',
  model: 'Could not turn that into text. Your recording is kept.'
};
const MB = 1048576;
let model = { state: 'missing', text: '' };
let recogniser = null;
let paintPanel = () => {};
let paintRow = () => {};

function setModel(state, text = '') {
  model = { state, text };
  paintPanel();
  paintRow();
}

function showProgress({ state, loaded, total }) {
  const percent = Math.floor((loaded / total) * 100) || 0;
  setModel('loading', {
    engine: 'Preparing the voice model…',
    preparing: 'Preparing the voice model…',
    retrying: `Connection dropped, retrying… ${percent}%`,
    downloading: `Downloading the voice model… ${percent}% (${Math.round(loaded / MB)} of ${Math.round(total / MB)} MB)`
  }[state]);
}

async function fetchModel() {
  setModel('loading', 'Starting…');
  try {
    await loadModel('voice');
    setModel('ready');
  } catch {
    setModel('missing');
    showToast('The voice model download stopped. What arrived is kept, so it resumes next time.');
  }
}

export function setUpVoice({ canStart, setBusy, onText }) {
  const mic = $('micBtn');
  if (!canRecord()) { mic.hidden = true; return; }
  let mode = 'idle';
  let clock;

  const show = (text, hint = '') => {
    $('live').hidden = false;
    $('liveText').textContent = text;
    $('liveHint').textContent = hint;
  };
  function setMode(next) {
    mode = next;
    clearInterval(clock);
    setBusy(mode !== 'idle');
    mic.classList.toggle('on', mode === 'listening');
    mic.setAttribute('aria-label', mode === 'listening' ? 'Stop dictation' : 'Start dictation');
    $('level').hidden = mode !== 'listening';
    if (mode === 'listening') mic.disabled = false;
    if (mode === 'idle') $('live').hidden = true;
  }
  paintPanel = () => { if (mode === 'working') show(model.state === 'loading' ? model.text : 'Turning speech into text…'); };

  recogniser = createRecogniser({
    onListening() {
      const start = Date.now();
      const tick = () => {
        const s = Math.floor((Date.now() - start) / 1000);
        show(`Listening… ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`, 'Tap the mic to finish');
      };
      setMode('listening');
      tick();
      clock = setInterval(tick, 500);
    },
    onLevel(level) { $('levelFill').style.transform = `scaleX(${level})`; },
    onWorking() { setMode('working'); paintPanel(); },
    onText(text) {
      setModel('ready');
      setMode('idle');
      if (text) onText(text); else showToast(ERRORS.silent);
    },
    onError(code, retry) {
      if (code === 'model') setModel('missing');
      setMode('idle');
      showToast(ERRORS[code], retry && { label: 'Retry', run: () => { if (canStart()) retry(); } });
    }
  });

  watchModel('voice', showProgress);
  isCached(VOICE_MODEL).then((yes) => { if (yes && model.state === 'missing') setModel('ready'); });

  mic.addEventListener('click', () => {
    if (mode === 'listening') recogniser.stop();
    else if (canStart()) { setBusy(true); recogniser.start(); }
  });
}

export function voiceRows() {
  if (!recogniser) return [];
  const download = button('', fetchModel);
  paintRow = () => {
    download.disabled = model.state !== 'missing';
    download.textContent = { missing: 'Download voice model (77 MB, use Wi-Fi)', loading: model.text,
      ready: 'Voice model ready (works offline)' }[model.state];
  };
  paintRow();
  return [download, button('Voice test', openVoiceTest)];
}

function openVoiceTest() {
  const { last } = recogniser;
  const sheet = openSheet({ title: 'Voice test' });
  if (!last.blob) {
    sheet.body.append(label('Dictate a note first, then come back here to hear what the app heard.'));
    return;
  }
  sheet.body.append(
    label('Your last recording. It should sound clear and at normal speed.'),
    h('audio', { controls: true, src: URL.createObjectURL(last.blob) }),
    label('What the app heard'),
    quote(last.heard.trim() || 'Nothing'),
    label(`${last.seconds.toFixed(1)} s long, loudest point ${Math.round(last.peak * 100)}%, ` +
      `${last.took.toFixed(1)} s to turn into text, ${self.crossOriginIsolated ? 'several cores' : 'one core'}`));
}
