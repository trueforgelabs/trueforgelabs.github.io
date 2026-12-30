import { showAds } from './ads.js';
import { action, db, field, friendlyError, h, toast, unwrap } from './core.js';
import { showDungeons } from './dungeons.js';
import { showOverview } from './overview.js';
import { showTeam } from './team.js';
import { showUsers } from './users.js';

const main = document.getElementById('main');
const areas = {
  overview: ['Início', showOverview],
  dungeons: ['Portais', showDungeons],
  users: ['Caçadores', showUsers],
  team: ['Moderadores', showTeam],
  ads: ['Anúncios', showAds],
};

function showLogin(message) {
  const email = h('input', { type: 'email', autocomplete: 'username', required: true });
  const password = h('input', { type: 'password', autocomplete: 'current-password', required: true });
  const form = h('form', { className: 'login stack' },
    h('img', { src: 'icon.png', alt: '', width: 104, height: 104 }),
    h('h1', {}, 'Fit Hunter'),
    h('p', { className: 'system' }, 'Painel do administrador'),
    message && h('p', { className: 'error', role: 'alert' }, message),
    field('E-mail', email),
    field('Senha', password),
    h('button', { className: 'primary' }, 'Entrar'));
  form.onsubmit = async (event) => {
    event.preventDefault();
    try {
      await unwrap(db.auth.signInWithPassword({ email: email.value.trim(), password: password.value }));
      await start();
    } catch (error) {
      console.error(error);
      toast(friendlyError(error));
    }
  };
  main.replaceChildren(form);
}

async function showArea() {
  const id = location.hash.slice(1) in areas ? location.hash.slice(1) : 'overview';
  for (const tab of document.getElementById('tabs').children) {
    tab.ariaCurrent = tab.hash === `#${id}` ? 'page' : null;
  }
  // Each area has its own box: a slow answer cannot land on the next area.
  const box = h('div', { className: 'area' }, h('p', { className: 'muted' }, 'Carregando…'));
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
  document.getElementById('tabs').replaceChildren(
    ...Object.entries(areas).map(([id, [label]]) => h('a', { href: `#${id}` }, label)));
  window.onhashchange = showArea;
  await showArea();
}

document.getElementById('sign-out').onclick = async () => {
  await db.auth.signOut({ scope: 'local' });
  location.reload();
};

try {
  await start();
} catch (error) {
  console.error(error);
  main.replaceChildren(h('p', { className: 'error' }, friendlyError(error)));
}
