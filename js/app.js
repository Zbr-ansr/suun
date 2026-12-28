import { COLOURS } from './config.js';
import { prepareDb, getNodes, addNode, updateNode, deleteNode, getItems, getAllItems, addItem, updateItem, deleteItem,
  restoreItem, addCapture, getCaptures, exportAll, importAll, isBackup } from './db.js';
import { splitTranscript, toChecklistItems, proposeNodeName } from './splitter.js';
import { loadModel, watchModel } from './models.js';
import { classify, ensureVectors } from './sorter.js';
import { ICONS } from './icons.js';
import { setUpVoice, voiceRows } from './voice.js';
import { $, h, plural, formatTime, button, label, quote, empty, showToast, openSheet, confirmSheet } from './ui.js';

let nodes = [];
let ready = false;
let busy = false;

const nodeById = (id) => nodes.find((n) => n.id === id);
const colourOf = (node) => COLOURS[node.colour] || COLOURS.blue;

const learn = () => ensureVectors().catch(console.warn);

async function refresh() {
  const [allNodes, items] = await Promise.all([getNodes(), getAllItems()]);
  nodes = allNodes;
  items.sort((a, b) => b.createdAt - a.createdAt);
  $('grid').replaceChildren(
    ...nodes.map((node, i) => nodeCard(node, i, items.filter((x) => x.nodeId === node.id))),
    h('button', { class: 'card new', style: `--i:${nodes.length}`, text: '+ New node', onclick: () => editNode({ onSaved: refresh }) }));
}

function nodeCard(node, i, items) {
  const isList = node.type === 'checklist';
  const open = isList ? items.filter((x) => !x.done) : items;
  const count = !items.length ? 'Empty' : isList ? `${open.length} of ${items.length} left` : plural(items.length, 'note');
  return h('button', { class: 'card glass', style: `--i:${i};--c:${colourOf(node)}`, onclick: () => openNode(node.id) },
    h('span', { class: 'ico', icon: node.icon }),
    h('span', { class: 'name', text: node.name }),
    h('span', { class: 'count', text: count }),
    open.slice(0, 2).map((x) => h('span', { class: 'peek', text: x.text })));
}

function openNode(id) {
  const sheet = openSheet({ tall: true });

  async function render() {
    await refresh();
    const node = nodeById(id);
    if (!node) { sheet.close(); return; }
    const items = (await getItems(id)).sort((a, b) => a.done - b.done);
    sheet.setHeader({ icon: node.icon, colour: colourOf(node), title: node.name, onEdit: () => editNode({ node, onSaved: render }) });
    sheet.body.replaceChildren(...items.map((item) => itemRow(item, node, render)));
    if (!items.length) sheet.body.append(empty('Nothing here yet'));
  }
  render();
}

function itemRow(item, node, render) {
  const isList = node.type === 'checklist';
  const toggle = async () => { await updateItem(item.id, { done: !item.done }); render(); };
  return h('div', { class: `item glass ${item.done ? 'done' : ''}` },
    isList && h('button', { class: 'tick', 'aria-label': 'Done', 'aria-pressed': String(item.done), onclick: toggle },
      h('i', { text: item.done ? '✓' : '' })),
    h('button', { class: 'body', onclick: () => openItem(item, render) },
      h('span', { class: 'txt', text: item.text }),
      !isList && h('span', { class: 'date', text: formatTime(item.createdAt) })));
}

function openItem(item, render) {
  const sheet = openSheet({ title: 'Note' });
  const field = h('textarea', { class: 'field', value: item.text, 'aria-label': 'Text' });

  async function change(patch) {
    sheet.close();
    await updateItem(item.id, patch);
    await render();
    learn();
  }
  async function remove() {
    sheet.close();
    await deleteItem(item.id);
    await render();
    showToast('Deleted', { label: 'Undo', run: async () => { await restoreItem(item); render(); } });
  }
  sheet.body.append(
    field,
    button('Save', () => { if (field.value.trim()) change({ text: field.value.trim(), vec: null }); }, { look: 'primary' }),
    label('Move to'),
    ...nodes.filter((n) => n.id !== item.nodeId)
      .map((n) => button(n.name, () => change({ nodeId: n.id, confirmed: true }), { icon: n.icon })),
    button('Delete', remove, { look: 'danger' }));
}

function editNode({ node, name = '', onSaved }) {
  const sheet = openSheet({ title: node ? 'Edit node' : 'New node' });
  const picked = { icon: node?.icon || ICONS[0], colour: node?.colour || 'blue', type: node?.type || 'notes' };
  const nameField = h('input', { class: 'field', placeholder: 'Name', value: node?.name || name, maxlength: 40 });
  const about = h('input', { class: 'field', placeholder: 'What goes here? Helps sorting', value: node?.description || '' });

  function choices(key, look, values, props) {
    const buttons = values.map((value) => h('button', { 'aria-label': value, ...props(value), onclick: () => { picked[key] = value; paint(); } }));
    const paint = () => buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(values[i] === picked[key])));
    paint();
    return h('div', { class: look }, buttons);
  }
  async function save() {
    const fields = { name: nameField.value.trim(), description: about.value.trim(), icon: picked.icon, colour: picked.colour };
    if (!fields.name) { nameField.focus(); return; }
    const saved = node ? await updateNode(node.id, fields) : await addNode({ ...fields, type: picked.type });
    sheet.close();
    await onSaved(saved);
    learn();
  }
  async function remove() {
    const count = (await getItems(node.id)).length;
    const message = count ? `${plural(count, 'note')} inside will be deleted too.` : 'It is empty.';
    if (!await confirmSheet({ title: `Delete ${node.name}?`, message, action: 'Delete' })) return;
    await deleteNode(node.id);
    sheet.close();
    onSaved();
  }
  sheet.body.append(
    label('Name'), nameField,
    label('Description'), about,
    label('Icon'), choices('icon', 'icons', ICONS, (icon) => ({ icon })),
    label('Colour'), choices('colour', 'swatches', Object.keys(COLOURS), (c) => ({ style: `background:${COLOURS[c]}` })),
    ...(node ? [] : [label('Type'), choices('type', 'seg', ['notes', 'checklist'], (t) => ({ text: t === 'notes' ? 'Notes' : 'Checklist' }))]),
    button('Save', save, { look: 'primary' }),
    ...(node ? [button('Delete node', remove, { look: 'danger' })] : []));
  if (!node) nameField.focus();
}

async function fileNote(node, piece, captureId, confirmed) {
  const texts = node.type === 'checklist' ? toChecklistItems(piece.text) : [piece.text];
  const saved = [];
  for (const text of texts) {
    saved.push(await addItem({ nodeId: node.id, text, captureId, confirmed, vec: confirmed && text === piece.text ? piece.vec : null }));
  }
  return saved;
}

function askWhere(piece, counter, captureId) {
  return new Promise((resolve) => {
    const sheet = openSheet({ title: 'Where does this go?', counter, onClose: () => resolve('skipped') });
    const finish = () => { resolve('done'); sheet.close(); };
    const file = async (node) => {
      await fileNote(node, piece, captureId, true);
      await refresh();
      finish();
    };
    const suggested = piece.candidates.map(nodeById).filter(Boolean);
    const others = nodes.filter((n) => !suggested.includes(n));
    const choice = (n) => button(n.name, () => file(n), { icon: n.icon });
    sheet.body.append(
      quote(piece.text),
      ...suggested.map(choice),
      ...(others.length ? [label('Or')] : []),
      ...others.map(choice),
      button('+ New node', () => editNode({ name: proposeNodeName(piece.text), onSaved: file })),
      button('Discard', finish, { look: 'text' }));
  });
}

async function askAll(pieces, captureId) {
  const skipped = [];
  for (const [i, piece] of pieces.entries()) {
    const counter = pieces.length > 1 ? `${i + 1} of ${pieces.length}` : '';
    if (await askWhere(piece, counter, captureId) === 'skipped') skipped.push(piece);
  }
  if (skipped.length) {
    showToast(`${plural(skipped.length, 'note')} not saved`, { label: 'Choose', run: () => askAll(skipped, captureId) });
  }
}

async function capture(text, source) {
  setBusy(true);
  try {
    const { id } = await addCapture({ text, source });
    const pieces = await classify(splitTranscript(text));
    const sure = pieces.filter((p) => p.status === 'confident');
    const saved = [];
    for (const piece of sure) saved.push(...await fileNote(nodeById(piece.nodeId), piece, id, false));
    await refresh();
    if (saved.length) {
      const places = [...new Set(sure.map((p) => nodeById(p.nodeId).name))].join(', ');
      showToast(`Saved to ${places}`, { label: 'Undo', run: async () => {
        for (const item of saved) await deleteItem(item.id);
        refresh();
      } });
    }
    await askAll(pieces.filter((p) => p.status === 'unsure'), id);
  } catch (e) {
    console.error(e);
    showToast('That note could not be sorted. The text is in Settings, History.');
  } finally {
    setBusy(false);
  }
}

const input = $('noteInput');
function setBusy(value) {
  busy = value;
  paintDock();
}
function paintDock() {
  input.disabled = $('micBtn').disabled = !ready || busy;
  $('sendBtn').hidden = !ready || busy || !input.value.trim();
}
function sendTyped() {
  const text = input.value.trim();
  if (!text || !ready || busy) return;
  input.value = '';
  capture(text, 'typed');
}
input.addEventListener('input', paintDock);
input.addEventListener('keydown', (e) => { if (e.key === 'Enter') sendTyped(); });
$('sendBtn').addEventListener('click', sendTyped);
new ResizeObserver(() => document.documentElement.style.setProperty('--dock-h', `${$('dock').offsetHeight}px`)).observe($('dock'));

let installPrompt = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; });

function installRow() {
  if (matchMedia('(display-mode: standalone)').matches) return [];
  if (installPrompt) return [button('Install app', () => installPrompt.prompt())];
  const note = h('div', { class: 'foot', text: 'To install: open this page in Chrome, then menu (⋮) → Add to Home screen → Install.' });
  navigator.getInstalledRelatedApps?.().then((apps) => {
    if (apps.length) note.textContent = 'Suun is already installed on this phone. Open it from your app list.';
  });
  return [note];
}

async function saveBackup() {
  const url = URL.createObjectURL(new Blob([JSON.stringify(await exportAll())], { type: 'application/json' }));
  h('a', { href: url, download: `suun-backup-${new Date().toISOString().slice(0, 10)}.json` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

async function loadBackup(file) {
  const backup = await file.text().then(JSON.parse).catch(() => null);
  if (!isBackup(backup)) { showToast('That file is not a Suun backup'); return; }
  const message = 'This replaces everything on this phone.';
  if (!await confirmSheet({ title: 'Import backup?', message, action: 'Replace' })) return;
  await importAll(backup);
  await refresh();
  showToast('Backup restored');
  learn();
}

function openSettings() {
  const sheet = openSheet({ title: 'Settings' });
  const foot = h('div', { class: 'foot', text: 'Your notes stay on this device' });
  const picker = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: () => loadBackup(picker.files[0]) });
  sheet.body.append(
    ...voiceRows(),
    button('History', openHistory),
    button('Export backup', saveBackup),
    button('Import backup', () => { picker.value = ''; picker.click(); }),
    ...installRow(),
    picker,
    foot);
  caches.keys().then((keys) => {
    const version = keys.find((k) => k.startsWith('suun-shell-'))?.split('-').pop() || 'not saved offline';
    foot.textContent += ` · ${version} · sorter ${ready ? 'ready' : 'not ready'}`;
  });
}

async function openHistory() {
  const sheet = openSheet({ title: 'History' });
  const captures = await getCaptures();
  sheet.body.append(...captures.map((c) => h('div', { class: 'hist glass' },
    h('div', { class: 'meta' }, h('span', { text: formatTime(c.createdAt) }), h('span', { class: 'tag', text: c.source })),
    h('div', { class: 'raw', text: c.text }))));
  if (!captures.length) sheet.body.append(empty('Nothing here yet'));
}

async function startSorter() {
  const show = (text, fraction) => {
    $('loadingText').textContent = text;
    $('barFill').style.transform = `scaleX(${fraction})`;
  };
  $('loading').hidden = false;
  $('retryBtn').hidden = true;
  show('Preparing the sorter…', 0);
  watchModel('sorter', ({ state, loaded, total }) => {
    const percent = Math.floor((loaded / total) * 100) || 0;
    show({
      engine: `Getting the engine… ${Math.round(loaded / 1048576)} of 26 MB`,
      downloading: `Getting the sorter… ${percent}%`,
      retrying: `Connection dropped, retrying… ${percent}%`,
      preparing: 'Starting the sorter…'
    }[state], state === 'engine' ? Math.min(1, loaded / 27e6) : percent / 100);
  });
  try {
    await loadModel('sorter');
    show('Learning your nodes…', 1);
    await ensureVectors();
    ready = true;
    $('loading').hidden = true;
    paintDock();
  } catch (e) {
    console.warn(e);
    show('Connect to the internet once to download the sorter', 0);
    $('retryBtn').hidden = false;
  }
}

$('settingsBtn').addEventListener('click', openSettings);
$('retryBtn').addEventListener('click', startSorter);
setUpVoice({ canStart: () => ready && !busy, setBusy, onText: (text) => capture(text, 'voice') });
if (location.hostname !== 'localhost') {
  navigator.serviceWorker?.register('./sw.js').catch(console.warn);
  navigator.serviceWorker?.addEventListener('controllerchange', () => {
    if (!busy && !input.value && !$('sheets').children.length) location.reload();
  });
}

try {
  await prepareDb();
  await refresh();
  navigator.storage?.persist?.();
  startSorter();
} catch (e) {
  console.error(e);
  showToast('Could not open storage');
}
