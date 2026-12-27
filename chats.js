import { h, icon, avatar, statusMarks, listTime } from './ui.js';
import { listConversations, restoreDemo, visibleStatus } from './store.js';

let firstVisit = true;

function row(c, selected) {
  const last = c.messages.at(-1);
  const preview = !last ? 'No messages yet' : last.file ? `📎 ${last.file.name}` : last.text;
  return h('li', {},
    h('a', { class: `row${c.unread ? ' unread' : ''}`, href: `#/chat/${c.id}`, 'aria-current': c.id === selected ? 'true' : false },
      avatar(c.name, c.hue),
      h('span', { class: 'row-body' },
        h('span', { class: 'row-top' },
          h('span', { class: 'row-name' }, c.name),
          last && h('span', { class: 'row-time' }, listTime(last.at))),
        h('span', { class: 'row-bottom' },
          last?.from === 'me' && statusMarks(visibleStatus(last.status)),
          h('span', { class: 'row-preview' }, preview),
          c.unread > 0 && h('span', { class: 'badge' }, String(c.unread), h('span', { class: 'sr-only' }, ' unread'))))));
}

const emptyState = (title, text, button) =>
  h('li', { class: 'empty' }, h('img', { src: 'logo.svg', alt: '' }), h('h2', {}, title), h('p', {}, text), button);

const skeleton = () => h('li', { class: 'skeleton', 'aria-hidden': 'true' },
  h('i', { class: 'dot' }), h('span', { class: 'lines' }, h('i'), h('i')));

export function chatsView() {
  let selected = null;
  let loading = firstVisit;
  const rows = h('ul', { class: 'rows' });
  const search = h('input', { type: 'search', class: 'glass', placeholder: 'Search people and messages', 'aria-label': 'Search conversations', oninput: () => refresh() });

  function refresh() {
    if (loading) return rows.replaceChildren(...Array.from({ length: 5 }, skeleton));
    const query = search.value.trim().toLowerCase();
    const all = listConversations();
    const found = all.filter(c => !query || c.name.toLowerCase().includes(query) ||
      c.messages.some(m => (m.text ?? m.file.name).toLowerCase().includes(query)));

    if (!all.length) return rows.replaceChildren(emptyState('No conversations', 'Your chat list is empty. Bring the demo conversations back to keep exploring.',
      h('button', { class: 'btn btn-primary', onclick: restoreDemo }, 'Restore demo chats')));
    if (!found.length) return rows.replaceChildren(emptyState('No matches', `Nothing found for “${search.value.trim()}”. Try a name or a word from a message.`));
    rows.replaceChildren(...found.map(c => row(c, selected)));
  }

  const el = h('div', { class: 'scroll' },
    h('div', { class: 'brandline' }, h('img', { src: 'logo.svg', alt: '' }), 'Moress'),
    h('h1', { class: 'page-title' }, 'Chats'),
    h('div', { class: 'search' }, search, icon('search')),
    rows);

  if (loading) {                       // a short, honest look at the loading state
    firstVisit = false;
    setTimeout(() => { loading = false; refresh(); }, 550);
  }
  refresh();

  return { el, refresh, select(id) { selected = id; refresh(); } };
}
