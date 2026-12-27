/* Small reusable pieces shared by every screen. */

/* h('div', { class: 'x', onclick: fn }, child, 'text') — text is always inserted safely. */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === false || value == null) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else el.setAttribute(key, value === true ? '' : value);
  }
  el.append(...children.flat().filter(c => c !== false && c != null));
  return el;
}

const ICONS = {
  chats: '<path d="M12 4c-5 0-8.500 3.300-8.500 7.800v2.400c0 2.700 1.500 4.500 3.800 4.500 1.700 0 2.900-1.700 5.200-2.700l3-.1c3 0 5-2 5-4.700C20.500 7 17 4 12 4Z"/><path d="M8.500 11h.01M12 11h.01M15.500 11h.01" stroke-width="2.600"/>',
  profile: '<circle cx="12" cy="8.500" r="4"/><path d="M4.500 20c.8-3.800 3.800-5.500 7.500-5.500s6.700 1.700 7.500 5.500"/>',
  settings: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.800"/><circle cx="8" cy="17" r="2.800"/>',
  search: '<circle cx="11" cy="11" r="6.500"/><path d="m16 16 4 4"/>',
  back: '<path d="m14.500 5-7 7 7 7"/>',
  more: '<path d="M6 12h.01M12 12h.01M18 12h.01" stroke-width="3"/>',
  attach: '<path d="M12 5v14M5 12h14"/>',
  send: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>',
  clear: '<path d="M4 20h16M6.500 15.500l8-8a2.100 2.100 0 0 1 3 3l-6 6H8Z"/>',
  trash: '<path d="M5 7h14M10 11v6M14 11v6M6.500 7l1 13h9l1-13M9 7V4h6v3"/>',
};
export function icon(name) {
  const t = document.createElement('template');
  t.innerHTML = `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;
  return t.content.firstChild;
}

/* Two close slashes. Shape and spacing are identical for delivered and read. */
export function statusMarks(status) {
  const t = document.createElement('template');
  t.innerHTML = `<svg class="marks" viewBox="0 0 14 11" data-status="${status}" role="img" aria-label="${status}"><path class="m1" d="M2 9.500 5.500 1.500"/><path class="m2" d="M7 9.500 10.500 1.500"/></svg>`;
  return t.content.firstChild;
}

export function avatar(name, hue) {
  const initials = name.split(/[\s-]+/).slice(0, 2).map(w => w[0]?.toUpperCase()).join('');
  return h('span', { class: 'avatar', style: `--hue:${hue}`, 'aria-hidden': 'true' }, initials);
}

const time = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });
export const clock = at => time.format(at);
function daysAgo(at) {
  const start = d => new Date(d).setHours(0, 0, 0, 0);
  return Math.round((start(Date.now()) - start(at)) / 86_400_000);
}
export function dayLabel(at) {
  const d = daysAgo(at);
  if (d === 0) return 'Today';
  if (d === 1) return 'Yesterday';
  return new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'short' }).format(at);
}
export function listTime(at) {
  const d = daysAgo(at);
  if (d === 0) return clock(at);
  if (d === 1) return 'Yesterday';
  return new Intl.DateTimeFormat(undefined, { weekday: 'short' }).format(at);
}
export const fileSize = bytes => bytes < 1_000_000 ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${(bytes / 1_000_000).toFixed(1)} MB`;
export const fileKind = name => /\.pdf$/i.test(name) ? 'PDF' : /\.docx?$/i.test(name) ? 'DOC' : null;

let toastTimer;
export function toast(text) {
  const el = document.getElementById('toast');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

/* Bottom sheet built on <dialog>: focus trapping and Escape come free. */
export function sheet(label, build) {
  const dialog = h('dialog', { class: 'sheet', 'aria-label': label });
  const close = () => dialog.close();
  dialog.append(...build(close).flat());
  dialog.addEventListener('close', () => dialog.remove());
  dialog.addEventListener('click', e => { if (e.target === dialog) close(); });   // tap outside
  document.body.append(dialog);
  dialog.showModal();
}
export function confirmSheet({ title, message, action, onConfirm }) {
  sheet(title, close => [
    h('h2', {}, title),
    h('p', {}, message),
    h('div', { class: 'sheet-actions' },
      h('button', { class: 'btn btn-danger', onclick: () => { close(); onConfirm(); } }, action),
      h('button', { class: 'btn btn-soft', autofocus: true, onclick: close }, 'Cancel')),
  ]);
}
