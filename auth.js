import { h } from './ui.js';
import { session } from './store.js';

const logo = () => h('img', { src: 'logo.svg', alt: '' });
const note = () => h('p', { class: 'fine' }, 'Preview only. Nothing you type is sent anywhere.');

export function welcome() {
  return h('div', { class: 'auth-screen welcome' },
    h('div', { class: 'hero' },
      logo(),
      h('h1', {}, 'Moress'),
      h('p', {}, 'Messages that bring people closer.'),
      h('div', { class: 'demo-talk', 'aria-hidden': 'true' },
        h('div', { class: 'bubble in' }, 'You made it home?'),
        h('div', { class: 'bubble out' }, 'Just walked in. Talk now?'))),
    h('div', { class: 'welcome-actions' },
      h('a', { class: 'btn btn-primary', href: '#/signup' }, 'Create account'),
      h('a', { class: 'btn btn-soft', href: '#/signin' }, 'Sign in'),
      note()));
}

/* Each rule returns an error message, or '' when the value is fine. */
const rules = {
  name: v => v.trim().length < 2 ? 'Enter your name (at least 2 letters).' : '',
  email: v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()) ? '' : 'Enter an email like name@example.com.',
  password: v => v.length < 8 ? 'Use at least 8 characters.' : '',
};

function field(id, label, type, autocomplete) {
  const input = h('input', { id, name: id, type, autocomplete, 'aria-describedby': id + '-error' });
  const error = h('p', { class: 'error', id: id + '-error', 'aria-live': 'polite' });
  const check = () => {
    error.textContent = rules[id](input.value);
    input.setAttribute('aria-invalid', String(Boolean(error.textContent)));
    return !error.textContent;
  };
  input.addEventListener('input', () => { if (error.textContent) check(); });
  return { el: h('div', { class: 'field' }, h('label', { for: id }, label), input, error), input, check };
}

export function authForm(mode) {
  const isNew = mode === 'signup';
  const fields = [
    isNew && field('name', 'Your name', 'text', 'name'),
    field('email', 'Email', 'email', 'email'),
    field('password', 'Password', 'password', isNew ? 'new-password' : 'current-password'),
  ].filter(Boolean);

  const submit = event => {
    event.preventDefault();
    const bad = fields.filter(f => !f.check());
    if (bad.length) return bad[0].input.focus();
    // The password is checked for length, then thrown away. It is never stored.
    const details = {};
    fields.forEach(f => { if (f.input.id !== 'password') details[f.input.id] = f.input.value.trim(); });
    session.signIn(details);
    location.hash = '#/chats';
  };

  return h('div', { class: 'auth-screen' },
    h('a', { class: 'text-link back-link', href: '#/welcome' }, 'Back'),
    h('div', { class: 'auth-head' },
      logo(),
      h('h1', {}, isNew ? 'Create your account' : 'Welcome back'),
      h('p', {}, 'This is a demo. Use any made-up details.')),
    h('form', { novalidate: true, onsubmit: submit },
      fields.map(f => f.el),
      h('button', { class: 'btn btn-primary btn-block', type: 'submit' }, isNew ? 'Create account' : 'Sign in'),
      h('a', { class: 'text-link', href: isNew ? '#/signin' : '#/signup' },
        isNew ? 'I already have an account' : 'Create a new account'),
      note()));
}
