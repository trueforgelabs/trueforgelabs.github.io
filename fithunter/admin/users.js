import { action, ask, callFunction, date, db, h, number, rankStyle, title, toast, unwrap } from './core.js';

const roles = { admin: 'Administrador', mod: 'Moderador' };

/** The picture comes from the user's account, so only plain web addresses are used. */
const avatar = (user) => h('div', { className: 'avatar', style: rankStyle(user.rank) },
  /^https?:\/\//.test(user.avatar_url ?? '')
    ? h('img', { src: user.avatar_url, alt: '', loading: 'lazy', referrerPolicy: 'no-referrer' })
    : (user.full_name.trim()[0] ?? '?').toUpperCase());

export const userSummary = (user) => [
  avatar(user),
  h('div', { className: 'who' },
    h('strong', {}, user.full_name),
    h('span', { className: 'muted' }, user.email ?? 'sem e-mail')),
  h('div', { className: 'tags' },
    user.role in roles && h('span', { className: 'tag role' }, roles[user.role]),
    user.is_premium && h('span', { className: 'tag premium' }, 'Premium'),
    h('span', { className: 'tag rank', style: rankStyle(user.rank) }, `Rank ${user.rank} · Nv ${user.level}`)),
];

export async function showUsers(box) {
  const search = h('input', { type: 'search', placeholder: 'Nome ou e-mail', ariaLabel: 'Buscar caçador' });
  const list = h('div', { className: 'list' });
  const count = h('p', { className: 'muted', role: 'status' });

  async function load() {
    const users = await unwrap(db.rpc('admin_list_users', { p_search: search.value }));
    const total = users[0]?.total ?? 0;
    count.textContent = total > users.length
      ? `${number(total)} caçadores. Aqui estão os ${users.length} mais recentes; busque para achar os outros.`
      : `${number(total)} ${total === 1 ? 'caçador' : 'caçadores'}.`;
    list.replaceChildren(...users.map((user) => userCard(user, load)));
  }

  const find = action('Buscar', load, { className: 'primary' });
  const form = h('form', { className: 'row search' }, search, find);
  form.onsubmit = (event) => {
    event.preventDefault();
    find.click();
  };

  await load();
  box.replaceChildren(title('Caçadores', 'Quem usa o app, e o que dá para fazer por cada um.'), form, count, list);
}

function userCard(user, reload) {
  const body = h('div', { className: 'details' });
  const card = h('details', { className: 'card user' }, h('summary', {}, userSummary(user)), body);
  card.ontoggle = () => {
    if (card.open && !body.childElementCount) body.replaceChildren(...userActions(user, reload));
  };
  return card;
}

function userActions(user, reload) {
  const penalties = h('div', { className: 'stack' });
  const loadPenalties = async () => {
    const events = await unwrap(db.rpc('admin_list_penalties', { p_user_id: user.id }));
    penalties.replaceChildren(...events.map((event) => h('div', { className: 'penalty' },
      h('span', {}, date(event.penalty_date)),
      h('span', {}, `−${number(event.xp_lost)} XP`),
      event.reversed
        ? h('span', { className: 'tag' }, 'Revertida')
        : action('Reverter', () => reverse(event), { ariaLabel: `Reverter penalidade de ${date(event.penalty_date)}` }))));
    if (!events.length) penalties.append(h('p', { className: 'muted' }, 'Nenhuma penalidade.'));
  };

  async function reverse(event) {
    if (!(await ask(`Reverter a penalidade de ${user.full_name}?`, [
      `Devolve ${number(event.xp_lost)} XP perdidos em ${date(event.penalty_date)}, e o nível que eles valem. A pessoa não é avisada.`,
    ], { confirm: 'Reverter' }))) return;
    const { new_level: level } = await callFunction('admin-users', { action: 'reverse_penalty', event_id: event.id });
    toast(`Penalidade revertida. ${user.full_name} está no nível ${level}.`);
    await reload();
  }

  async function remove() {
    if (!(await ask(`Excluir a conta de ${user.full_name}?`, [
      user.email ?? user.id,
      'Apaga para sempre o perfil, o progresso, os dados de saúde sincronizados, as mensagens, os amigos e os grupos da pessoa. Não dá para desfazer.',
      'Uma assinatura Premium ativa não é cancelada: só a própria pessoa cancela, na loja.',
    ], { confirm: 'Excluir conta', danger: true, typed: user.email ?? user.full_name.trim() }))) return;
    await callFunction('admin-users', { action: 'delete', user_id: user.id });
    toast(`Conta de ${user.full_name} excluída.`);
    await reload();
  }

  const show = action('Ver penalidades', loadPenalties);
  penalties.append(show);
  show.click(); // The button stays only if this fails, to try again.
  return [
    h('p', { className: 'muted' }, `No Fit Hunter desde ${date(user.created_at)}`),
    h('section', {}, h('h3', {}, 'Penalidades diárias'), penalties),
    user.role !== 'admin' && h('section', {}, h('h3', {}, 'Zona de perigo'),
      action('Excluir conta', remove, { className: 'danger' })),
  ].filter(Boolean);
}
