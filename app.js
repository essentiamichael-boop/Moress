/* Starts the app and decides which screen to show for the current address. */
import { h, icon } from './ui.js';
import { applyPrefs, onChange, session, getConversation } from './store.js';
import { welcome, authForm } from './auth.js';
import { chatsView } from './chats.js';
import { conversationView } from './conversation.js';
import { settingsView, profileView } from './settings.js';
import { glide } from './motion.js';

const $ = id => document.getElementById(id);
const auth = $('auth'), shell = $('shell'), listPane = $('pane-list'), detailPane = $('pane-detail');
const dock = document.querySelector('.dock'), surface = dock.querySelector('.glider');
const desktop = matchMedia('(min-width: 820px)');

/* ---------- Floating navigation ---------- */
const tabs = [['chats', 'Chats'], ['profile', 'Profile'], ['settings', 'Settings']];
const links = tabs.map(([name, label]) => h('a', { href: `#/${name}` }, icon(name), label));
dock.append(...links);
let tabIndex = 0;

function selectTab(index, animate) {
  tabIndex = index;
  links.forEach((a, i) => i === index ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  glide(surface, index, { vertical: desktop.matches, animate });
}
desktop.addEventListener('change', () => { surface.style.transform = ''; selectTab(tabIndex, false); });

/* ---------- Routing ---------- */
const factories = { chats: chatsView, profile: profileView, settings: settingsView };
let section = null, listView = null, chatView = null, chatId = null, inShell = false;

function placeholder() {
  return h('div', { class: 'placeholder' }, h('div', { class: 'empty' },
    h('img', { src: 'logo.svg', alt: '' }), h('h2', {}, 'Pick a conversation'), h('p', {}, 'Choose someone from your list to read and reply.')));
}

function render() {
  let [route = '', param] = location.hash.replace(/^#\//, '').split('/');
  const publicRoute = ['welcome', 'signin', 'signup'].includes(route);

  if (!session.signedIn && !publicRoute) return location.replace('#/welcome');
  if (session.signedIn && (publicRoute || !['chats', 'chat', 'profile', 'settings'].includes(route))) return location.replace('#/chats');
  if (route === 'chat' && !getConversation(param)) return location.replace('#/chats');

  auth.hidden = session.signedIn;
  shell.hidden = !session.signedIn;
  if (!session.signedIn) {
    auth.replaceChildren(route === 'welcome' ? welcome() : authForm(route));
    inShell = false; section = null; chatView = null; chatId = null;
    detailPane.replaceChildren();
    return;
  }

  shell.dataset.view = route;
  const nextSection = route === 'chat' ? 'chats' : route;
  if (nextSection !== section) {
    section = nextSection;
    listView = factories[section]();
    listPane.replaceChildren(listView.el);
  }
  selectTab(tabs.findIndex(t => t[0] === section), inShell);
  inShell = true;

  const nextChat = route === 'chat' ? param : null;
  if (section === 'chats') listView.select(nextChat);
  if (nextChat !== chatId || !detailPane.firstChild) {
    chatId = nextChat;
    chatView = nextChat ? conversationView(nextChat) : null;
    detailPane.replaceChildren(chatView ? chatView.el : placeholder());
    chatView?.mounted();
  }
}

onChange(() => {
  if (!inShell) return;
  listView?.refresh();
  if (chatId && getConversation(chatId)) chatView?.refresh();
});

/* On touch screens, hide the dock while typing so the keyboard has room. */
const typingField = el => el?.matches?.('textarea, input[type="search"], input[type="text"], input[type="email"]');
document.addEventListener('focusin', e => { if (matchMedia('(pointer: coarse)').matches && typingField(e.target)) document.body.classList.add('typing'); });
document.addEventListener('focusout', () => document.body.classList.remove('typing'));

/* iPhones do not shrink the page for the keyboard, so follow the visible area. */
const viewport = window.visualViewport;
const fitToViewport = () => {
  if (viewport.scale > 1.01) return ($('app').style.height = '');   // pinch-zoomed: leave it alone
  $('app').style.height = viewport.height + 'px';
  window.scrollTo(0, 0);
};
viewport?.addEventListener('resize', fitToViewport);

applyPrefs();
addEventListener('hashchange', render);
render();
