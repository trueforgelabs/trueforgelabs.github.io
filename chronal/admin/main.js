import { action, connect, db, field, friendlyError, h, toast, unwrap } from './core.js';
import { showAuditors } from './auditors.js';
import { showCdn } from './cdn.js';
import { showOverview } from './overview.js';
import { showReports } from './reports.js';

const main = document.getElementById('main');
const areas = {
  inicio: ['Visão geral', showOverview],
  auditorias: ['Auditorias', showReports],
  auditores: ['Auditores', showAuditors],
  cdn: ['CDN', showCdn],
};

function showLogin(message) {
  const email = h('input', { type: 'email', autocomplete: 'username', required: true });
  const password = h('input', { type: 'password', autocomplete: 'current-password', required: true });
  const form = h('form', { className: 'login stack' },
    h('img', { src: '../icons/Icon-192.png', alt: '' }),
    h('h2', {}, 'Administração do Chronal'),
    message && h('p', { className: 'error' }, message),
    field('E-mail', email),
    field('Senha', password),
    h('button', { className: 'primary' }, 'Entrar'),
    action('Entrar com Google', () => unwrap(db.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: location.origin + location.pathname, queryParams: { prompt: 'select_account' } },
    }))));
  form.onsubmit = async (event) => {
    event.preventDefault();
    try {
      await unwrap(db.auth.signInWithPassword({ email: email.value.trim(), password: password.value }));
      await start();
    } catch (error) {
      toast(friendlyError(error));
    }
  };
  main.replaceChildren(form);
}

async function showArea() {
  const id = location.hash.slice(1) in areas ? location.hash.slice(1) : 'inicio';
  for (const tab of document.getElementById('tabs').children) tab.ariaPressed = String(tab.dataset.id === id);
  // Each area has its own box: a slow answer cannot land on the next area.
  const box = h('div', {}, h('p', { className: 'muted' }, 'Carregando…'));
  main.replaceChildren(box);
  try {
    await areas[id][1](box);
  } catch (error) {
    console.error(error);
    box.replaceChildren(h('p', { className: 'error' }, friendlyError(error)), action('Tentar de novo', showArea));
  }
}

async function start() {
  const { data: { session } } = await db.auth.getSession();
  if (!session) return showLogin();
  if (!(await unwrap(db.rpc('is_admin')))) {
    await db.auth.signOut({ scope: 'local' });
    return showLogin('Esta conta não tem acesso de administração.');
  }
  document.getElementById('header').hidden = false;
  document.getElementById('tabs').replaceChildren(...Object.entries(areas).map(([id, [label]]) => {
    const tab = h('button', { type: 'button', onclick: () => (location.hash = id) }, label);
    tab.dataset.id = id;
    return tab;
  }));
  window.onhashchange = showArea;
  await showArea();
}

document.getElementById('sign-out').onclick = async () => {
  await db.auth.signOut({ scope: 'local' });
  location.reload();
};

try {
  await connect();
  await start();
} catch (error) {
  console.error(error);
  main.replaceChildren(h('p', { className: 'error' }, friendlyError(error)));
}
