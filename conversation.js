import { h, icon, avatar, statusMarks, clock, dayLabel, fileSize, fileKind, toast, sheet, confirmSheet } from './ui.js';
import { getConversation, sendMessage, clearChat, deleteConversation, markOpened, visibleStatus } from './store.js';
import { flyIn } from './motion.js';

const STATUS_WORDS = { sending: 'Sending', delivered: 'Delivered', read: 'Read' };
const drafts = new Map();   // keeps half-typed text when you switch chats

function fileCard(file) {
  const kind = fileKind(file.name) ?? 'DOC';
  return h('button', { class: 'file', type: 'button', onclick: () => toast('Files are not uploaded or opened in this preview.') },
    h('span', { class: `file-type${kind === 'DOC' ? ' word' : ''}` }, kind),
    h('span', {},
      h('strong', {}, file.name),
      h('small', {}, `${kind === 'PDF' ? 'PDF' : 'Word'} document, ${fileSize(file.size)}`)));
}

function messageNode(m) {
  const mine = m.from === 'me';
  return h('div', { class: `msg ${mine ? 'out' : 'in'}`, 'data-id': m.id },
    h('div', { class: `bubble ${mine ? 'out' : 'in'}${m.file ? ' file-bubble' : ''}` },
      h('span', { class: 'sr-only' }, mine ? 'You: ' : 'Them: '),
      m.file ? fileCard(m.file) : m.text),
    h('div', { class: 'meta' }));
}

export function conversationView(id) {
  const c = getConversation(id);
  const list = h('div', { class: 'timeline-inner', role: 'log', 'aria-label': `Messages with ${c.name}` });
  const timeline = h('div', { class: 'timeline' }, list);
  const nodes = new Map();
  let attachment = null;

  /* Updates only what changed, so existing bubbles are never redrawn. */
  function refresh() {
    const messages = getConversation(id)?.messages;
    if (!messages) return;
    if (!messages.length) {
      nodes.clear();
      list.replaceChildren(h('div', { class: 'empty chat-empty' },
        avatar(c.name, c.hue), h('h2', {}, 'No messages here'), h('p', {}, `Write something to start the conversation with ${c.name.split(' ')[0]}.`)));
      return;
    }
    if (!nodes.size) list.replaceChildren();

    let day = '';
    messages.forEach((m, i) => {
      let node = nodes.get(m.id);
      if (!node) {
        const label = dayLabel(m.at);
        if (label !== (i ? dayLabel(messages[i - 1].at) : day)) list.append(h('div', { class: 'day' }, label));
        node = messageNode(m);
        nodes.set(m.id, node);
        list.append(node);
      }
      // Messages from one person within 5 minutes read as one group.
      const joins = other => other && other.from === m.from && Math.abs(other.at - m.at) < 300_000 && dayLabel(other.at) === dayLabel(m.at);
      const end = !joins(messages[i + 1]);
      node.classList.toggle('group-start', !joins(messages[i - 1]));
      node.classList.toggle('group-end', end);

      const meta = node.querySelector('.meta');
      const isLatest = i === messages.length - 1;
      meta.hidden = !(end || m.status === 'sending');
      const status = m.from === 'me' ? visibleStatus(m.status) : null;
      const signature = `${status}|${isLatest}`;
      if (meta.dataset.signature === signature) return;
      meta.dataset.signature = signature;

      let marks = meta.querySelector('.marks');
      if (status) {
        marks ??= statusMarks(status);
        marks.setAttribute('data-status', status);     // lets CSS animate the change
        marks.setAttribute('aria-label', STATUS_WORDS[status]);
      }
      meta.replaceChildren(
        h('time', {}, clock(m.at)),
        ...(status ? [marks, isLatest ? h('span', {}, STATUS_WORDS[status]) : ''] : []));
    });
  }

  const toBottom = () => { timeline.scrollTop = timeline.scrollHeight; };

  /* ---------- Composer ---------- */
  const input = h('textarea', { rows: 1, placeholder: 'Write a message', 'aria-label': `Message ${c.name}` });
  input.value = drafts.get(id) ?? '';
  const send = h('button', { class: 'round send', type: 'submit', 'aria-label': 'Send message' }, icon('send'));
  const tray = h('div', { class: 'tray glass', hidden: true });

  function sync() {
    drafts.set(id, input.value);
    send.disabled = !input.value.trim() && !attachment;
    input.style.height = '46px';
    if (input.scrollHeight > 46) input.style.height = Math.min(input.scrollHeight, 130) + 'px';
  }
  function setAttachment(file) {
    attachment = file;
    tray.hidden = !file;
    tray.replaceChildren(...(file ? [
      icon('file'),
      h('div', {}, h('strong', {}, file.name), h('small', {}, `${fileSize(file.size)}, ready to send`)),
      h('button', { class: 'round', type: 'button', 'aria-label': 'Remove attachment', onclick: () => setAttachment(null) }, icon('close')),
    ] : []));
    sync();
  }

  const picker = h('input', { type: 'file', hidden: true, onchange: () => {
    const file = picker.files[0];
    picker.value = '';
    if (!file) return;
    if (!fileKind(file.name)) return toast('Choose a PDF or Word document.');
    setAttachment({ name: file.name, size: file.size });   // only the name and size are kept
  } });

  function chooseFile() {
    const option = (close, title, text, accept, onPick) =>
      h('button', { class: 'sheet-row', type: 'button', onclick: () => { close(); onPick ? onPick() : (picker.accept = accept, picker.click()); } },
        icon('file'), h('span', {}, h('strong', {}, title), h('small', {}, text)));
    sheet('Attach a document', close => [
      h('h2', {}, 'Attach a document'),
      option(close, 'PDF', 'Choose a .pdf from this device', '.pdf,application/pdf'),
      option(close, 'Word', 'Choose a .doc or .docx from this device', '.doc,.docx'),
      option(close, 'Use a sample file', 'No document handy? Try this one', '', () => setAttachment({ name: 'Sample programme.pdf', size: 214_000 })),
    ]);
  }

  function submit(event) {
    event.preventDefault();
    const text = input.value.trim();
    if (!text && !attachment) return;
    const origin = input.getBoundingClientRect();
    const sent = [];
    if (attachment) sent.push(sendMessage(id, { file: attachment }));
    if (text) sent.push(sendMessage(id, { text }));
    input.value = '';
    setAttachment(null);
    refresh();
    toBottom();
    sent.forEach(m => flyIn(nodes.get(m.id).querySelector('.bubble'), origin));
  }

  input.addEventListener('input', () => { sync(); });
  input.addEventListener('keydown', e => {
    // Desktop: Enter sends. Phones: Enter makes a new line.
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(pointer: fine)').matches) submit(e);
  });
  // Tapping Send must not close the phone keyboard.
  send.addEventListener('pointerdown', e => e.preventDefault());

  /* ---------- Conversation actions ---------- */
  function actions() {
    const action = (close, kind, title, text, run) =>
      h('button', { class: `sheet-row${kind === 'trash' ? ' danger' : ''}`, type: 'button', onclick: () => { close(); run(); } },
        icon(kind), h('span', {}, h('strong', {}, title), h('small', {}, text)));
    sheet('Conversation actions', close => [
      h('h2', {}, c.name),
      action(close, 'clear', 'Clear chat', 'Empties the messages for you. The chat stays in your list.', () => confirmSheet({
        title: 'Clear this chat?',
        message: `All messages and files will be removed from your view. ${c.name} keeps their own copy.`,
        action: 'Clear chat',
        onConfirm: () => { clearChat(id); toast('Chat cleared'); },
      })),
      action(close, 'trash', 'Delete conversation', 'Removes this chat from your list.', () => confirmSheet({
        title: 'Delete this conversation?',
        message: `It will disappear from your chat list. ${c.name} keeps their own copy.`,
        action: 'Delete conversation',
        onConfirm: () => { deleteConversation(id); location.hash = '#/chats'; toast('Conversation deleted'); },
      })),
    ]);
  }

  const el = h('div', { class: 'chat' },
    h('header', { class: 'chat-head' },
      h('a', { class: 'round glass chat-back', href: '#/chats', 'aria-label': 'Back to chats' }, icon('back')),
      h('div', { class: 'who glass' }, avatar(c.name, c.hue),
        h('div', {}, h('h2', {}, c.name), h('p', { class: c.online ? 'online' : false }, c.online ? 'Online' : c.lastSeen))),
      h('button', { class: 'round glass', type: 'button', 'aria-label': 'Conversation actions', onclick: actions }, icon('more'))),
    timeline,
    h('div', { class: 'composer-wrap' },
      tray,
      h('form', { class: 'composer glass', onsubmit: submit },
        h('button', { class: 'round', type: 'button', 'aria-label': 'Attach PDF or Word document', onclick: chooseFile }, icon('attach')),
        input, send),
      picker));

  return {
    el,
    refresh() {
      const nearEnd = timeline.scrollHeight - timeline.scrollTop - timeline.clientHeight < 80;
      refresh();
      if (nearEnd) toBottom();
    },
    mounted() {
      refresh();
      sync();
      toBottom();
      // Keep the latest message visible when the keyboard shrinks the screen.
      let height = timeline.clientHeight;
      new ResizeObserver(() => {
        const wasAtEnd = timeline.scrollHeight - timeline.scrollTop - height < 80;
        height = timeline.clientHeight;
        if (wasAtEnd) toBottom();
      }).observe(timeline);
      markOpened(id);
    },
  };
}
