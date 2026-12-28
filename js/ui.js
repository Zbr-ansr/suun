import { glyph } from './icons.js';

export const $ = (id) => document.getElementById(id);
export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
export const formatTime = (t) => new Date(t).toLocaleString(undefined, {
  day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'
});

export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'text') el.append(value);
    else if (key === 'icon') el.prepend(glyph(value));
    else if (key === 'value') el.value = value;
    else if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else el.setAttribute(key, value === true ? '' : value);
  }
  el.append(...kids.flat().filter(Boolean));
  return el;
}

export const button = (text, onclick, { look = 'left', ...props } = {}) =>
  h('button', { class: `btn ${look}`, text, onclick, ...props });
export const label = (text) => h('div', { class: 'label', text });
export const quote = (text) => h('div', { class: 'quote glass', text });
export const empty = (text) => h('div', { class: 'empty', text });

let toastTimer;
export function showToast(text, action) {
  const toast = $('toast');
  const hide = () => { toast.hidden = true; };
  clearTimeout(toastTimer);
  toast.replaceChildren(h('span', { text }));
  if (action) toast.append(h('button', { class: 'tbtn', text: action.label, onclick: () => { hide(); action.run(); } }));
  toast.hidden = false;
  toastTimer = setTimeout(hide, 6000);
}

export function openSheet({ title = '', tall = false, counter = '', onClose = () => {} } = {}) {
  const back = window.CloseWatcher ? new CloseWatcher() : null;
  const body = h('div', { class: 'sheet-body' });
  const head = h('div', { class: 'sheet-title' }, h('h2', { text: title }));
  let open = true;

  function close() {
    if (!open) return;
    open = false;
    back?.destroy();
    wrap.remove();
    onClose();
  }
  const setHeader = ({ icon, colour, title: name, onEdit }) => head.replaceChildren(
    h('span', { class: 'hico', icon, style: `--c:${colour}` }),
    h('h2', { text: name }),
    h('button', { class: 'hbtn', text: 'Edit', onclick: onEdit }));

  const wrap = h('div', { class: 'sheet-wrap' },
    h('div', { class: 'backdrop', onclick: close }),
    h('div', { class: `sheet ${tall ? 'tall' : ''}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': title || 'Node' },
      h('div', { class: 'grab' }),
      h('div', { class: 'sheet-head' }, head, h('span', { class: 'count', text: counter }),
        h('button', { class: 'hbtn', text: 'Close', onclick: close })),
      body));
  if (back) back.onclose = close;
  $('sheets').append(wrap);
  return { body, close, setHeader };
}

export function confirmSheet({ title, message, action }) {
  return new Promise((resolve) => {
    const sheet = openSheet({ title, onClose: () => resolve(false) });
    sheet.body.append(
      quote(message),
      button(action, () => { resolve(true); sheet.close(); }, { look: 'danger' }),
      button('Cancel', sheet.close, { look: 'text' }));
  });
}
