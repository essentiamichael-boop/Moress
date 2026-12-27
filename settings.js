import { h, avatar, toast, sheet, statusMarks } from './ui.js';
import { prefs, setPref, session, restoreDemo, visibleStatus } from './store.js';
import { glide } from './motion.js';

const saved = () => toast('Saved on this device');

function segmented(label, key, options) {
  const surface = h('span', { class: 'glider', 'aria-hidden': 'true', style: `width:calc((100% - 8px) / ${options.length})` });
  const index = () => options.findIndex(([value]) => value === prefs[key]);
  const group = h('div', { class: 'segmented', role: 'radiogroup', 'aria-label': label }, surface,
    options.map(([value, text]) => h('label', {},
      h('input', { type: 'radio', name: key, value, checked: prefs[key] === value, onchange: () => {
        setPref(key, value);
        glide(surface, index());
        saved();
      } }),
      h('span', {}, text))));
  surface.style.transform = `translateX(${index() * 100}%)`;
  return h('div', {}, h('p', { class: 'setting-label', 'aria-hidden': 'true' }, label), group);
}

const THEMES = [
  ['violet', 'Violet', '#7A34D8', '#4C1D9E'],
  ['orchid', 'Orchid', '#B02AA8', '#6B21B8'],
  ['indigo', 'Indigo', '#4A45D6', '#1F4BA8'],
  ['lagoon', 'Lagoon', '#0B7A78', '#1D4F8C'],
  ['rose', 'Rose', '#C22D62', '#7A247F'],
];

export function settingsView() {
  const marksSlot = h('span', { class: 'meta' });
  const refresh = () => {
    const status = visibleStatus('read');
    marksSlot.replaceChildren(statusMarks(status), status === 'read' ? 'Read' : 'Delivered');
  };
  refresh();

  const size = h('output', {}, `${prefs.textSize} px`);

  const el = h('div', { class: 'scroll' }, h('div', { class: 'column' },
    h('h1', { class: 'page-title' }, 'Settings'),

    h('section', { class: 'group' },
      h('h2', {}, 'Appearance'),
      segmented('Mode', 'mode', [['light', 'Light'], ['dark', 'Dark']]),
      h('fieldset', { style: 'border:0' },
        h('legend', { class: 'setting-label' }, 'Your gradient'),
        h('div', { class: 'swatches' }, THEMES.map(([value, name, a, b]) =>
          h('label', {},
            h('input', { type: 'radio', name: 'theme', value, checked: prefs.theme === value, onchange: () => { setPref('theme', value); saved(); } }),
            h('i', { style: `--a:${a};--b:${b}` }),
            name))))),

    h('section', { class: 'group' },
      h('h2', {}, 'Text'),
      segmented('Font', 'font', [['system', 'Phone default'], ['serif', 'Serif'], ['mono', 'Mono']]),
      h('div', {},
        h('div', { class: 'setting-line' }, h('label', { for: 'size', class: 'setting-label' }, 'Message text size'), size),
        h('input', { id: 'size', type: 'range', min: 14, max: 22, step: 1, value: prefs.textSize,
          oninput: e => { setPref('textSize', Number(e.target.value)); size.textContent = `${prefs.textSize} px`; },
          onchange: saved })),
      h('div', { class: 'preview', 'aria-hidden': 'true' },
        h('div', { class: 'bubble in' }, 'How does this size feel?'),
        h('div', { class: 'bubble out' }, 'Just right.'))),

    h('section', { class: 'group' },
      h('h2', {}, 'Privacy'),
      segmented('Online status', 'onlineStatus', [['everyone', 'Everyone'], ['contacts', 'My Contacts'], ['nobody', 'Nobody']]),
      segmented('Last seen', 'lastSeen', [['everyone', 'Everyone'], ['contacts', 'My Contacts'], ['nobody', 'Nobody']]),
      h('div', { class: 'setting-line' },
        h('div', {},
          h('label', { for: 'receipts', class: 'setting-label' }, 'Read receipts'),
          h('p', { class: 'hint' }, 'When off, senders see “Delivered” but not “Read”.')),
        h('input', { id: 'receipts', type: 'checkbox', role: 'switch', class: 'switch', checked: prefs.readReceipts,
          onchange: e => { setPref('readReceipts', e.target.checked); saved(); } })),
      h('div', { class: 'preview' }, h('p', { class: 'hint' }, 'A sender sees this after you open their message'), h('div', { class: 'bubble out' }, 'Did you get it?'), h('div', { style: 'align-self:flex-end' }, marksSlot)),
      h('p', { class: 'hint' }, 'These choices are saved on this device only. They are not enforced until Moress has a backend.'))));

  return { el, refresh };
}

export function profileView() {
  const card = h('div', { class: 'profile-card glass' });
  const refresh = () => card.replaceChildren(
    avatar(session.user.name, 275), h('h2', {}, session.user.name), h('p', {}, session.user.email));
  refresh();

  function rename() {
    sheet('Edit name', close => {
      const input = h('input', { id: 'newname', value: session.user.name, maxlength: 40, autofocus: true });
      const error = h('p', { class: 'error', 'aria-live': 'polite' });
      return [h('form', { novalidate: true, onsubmit: e => {
        e.preventDefault();
        if (input.value.trim().length < 2) return (error.textContent = 'Enter at least 2 letters.');
        session.rename(input.value.trim());
        close();
        saved();
      } },
        h('div', { class: 'field' }, h('label', { for: 'newname' }, 'Display name'), input, error),
        h('div', { class: 'sheet-actions' },
          h('button', { class: 'btn btn-primary', type: 'submit' }, 'Save name'),
          h('button', { class: 'btn btn-soft', type: 'button', onclick: close }, 'Cancel')))];
    });
  }

  const el = h('div', { class: 'scroll' }, h('div', { class: 'column' },
    h('h1', { class: 'page-title' }, 'Profile'),
    card,
    h('div', { class: 'stack' },
      h('button', { class: 'btn btn-primary', onclick: rename }, 'Edit name'),
      h('button', { class: 'btn btn-soft', onclick: () => { restoreDemo(); toast('Demo chats restored'); } }, 'Restore demo chats'),
      h('button', { class: 'btn btn-soft', onclick: () => { session.signOut(); location.hash = '#/welcome'; } }, 'Sign out'))));

  return { el, refresh };
}
