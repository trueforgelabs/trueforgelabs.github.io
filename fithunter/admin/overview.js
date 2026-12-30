import { db, field, h, number, ranks, rankStyle, title, unwrap } from './core.js';

const tile = (label, value, detail) => h('div', { className: 'card tile' },
  h('span', { className: 'muted' }, label), h('strong', {}, number(value)), detail && h('small', {}, detail));

const day = (value) => value.split('-').reverse().join('/');

/** One bar per day; pointing at one tells its value, and the table below has them all. */
function dailyChart(label, days, key) {
  const peak = Math.max(1, ...days.map((entry) => entry[key]));
  const summary = `Maior dia: ${number(Math.max(...days.map((entry) => entry[key])))}`;
  const readout = h('p', { className: 'muted' }, summary);
  return h('div', { className: 'card chart' }, h('h3', {}, label), readout,
    h('div', { className: 'bars', ariaHidden: 'true', onmouseleave: () => (readout.textContent = summary) },
      days.map((entry) => h('div', {
        onmouseenter: () => (readout.textContent = `${day(entry.day)}: ${number(entry[key])}`),
      }, h('i', { style: `height: ${(entry[key] / peak) * 100}%` })))),
    h('div', { className: 'ends muted' }, h('span', {}, day(days[0].day)), h('span', {}, day(days.at(-1).day))));
}

function rankChart(byRank) {
  const peak = Math.max(1, ...Object.values(byRank));
  return h('div', { className: 'card' }, h('h3', {}, 'Caçadores por rank'),
    h('dl', { className: 'rank-bars' }, ranks.filter((rank) => byRank[rank] || rank !== 'SSS').map((rank) =>
      h('div', { style: rankStyle(rank) }, h('dt', {}, rank),
        h('dd', {}, h('i', { style: `width: ${((byRank[rank] ?? 0) / peak) * 100}%` }), h('span', {}, number(byRank[rank] ?? 0)))))));
}

const table = (titles, rows) => h('div', { className: 'scroll' }, h('table', {},
  h('thead', {}, h('tr', {}, titles.map((text) => h('th', { scope: 'col' }, text)))),
  h('tbody', {}, rows.map((cells) => h('tr', {}, cells.map((cell) => h('td', {}, cell)))))));

const attention = (drafts) => (drafts
  ? h('a', { className: 'card attention', href: '#dungeons' }, h('strong', {}, number(drafts)),
    h('span', {}, drafts === 1 ? 'portal em rascunho, esperando para ser lançado' : 'portais em rascunho, esperando para serem lançados'))
  : h('p', { className: 'card calm' }, 'Nenhuma pendência. Todos os portais estão no ar.'));

const report = (usage) => [
  h('div', { className: 'tiles' },
    tile('Contas novas', usage.new_accounts, 'no período'),
    tile('Contas ativas', usage.active_accounts, 'no período'),
    tile('Missões diárias cumpridas', usage.quests_completed, 'no período'),
    tile('Portais iniciados', usage.dungeons_started, 'no período'),
    tile('Portais concluídos', usage.dungeons_cleared, 'no período')),
  h('div', { className: 'charts' },
    dailyChart('Contas ativas por dia', usage.days, 'active_accounts'),
    dailyChart('Contas novas por dia', usage.days, 'new_accounts')),
  h('p', { className: 'muted' },
    'Ativa é a conta cujo app sincronizou atividade no dia, mesmo em segundo plano.'),
  h('details', {}, h('summary', {}, 'Ver os dias em tabela'),
    table(['Dia', 'Contas ativas', 'Contas novas'],
      usage.days.toReversed().map((entry) => [day(entry.day), number(entry.active_accounts), number(entry.new_accounts)]))),
  h('div', { className: 'charts' },
    h('div', { className: 'card' }, h('h3', {}, 'Portais no período'),
      table(['Portal', 'Iniciados', 'Concluídos'], usage.dungeons.map((dungeon) => [
        h('span', { className: 'rank-name', style: rankStyle(dungeon.rank) }, dungeon.name),
        number(dungeon.started), number(dungeon.cleared)]))),
    rankChart(usage.by_rank)),
  h('h2', {}, 'Hoje, no total'),
  h('div', { className: 'tiles' },
    tile('Caçadores', usage.totals.accounts), tile('Premium', usage.totals.premium),
    tile('Guildas', usage.totals.guilds), tile('Equipes', usage.totals.parties)),
];

export async function showOverview(box) {
  const content = h('div', { className: 'area' });
  const period = h('select', {}, [[7, '7 dias'], [30, '30 dias'], [90, '90 dias'], [365, '1 ano']]
    .map(([days, label]) => h('option', { value: days, selected: days === 30 }, label)));
  const load = async () => {
    const requested = period.value;
    const usage = await unwrap(db.rpc('admin_overview', { p_days: Number(requested) }));
    // Someone may have picked another period while this one was loading.
    if (period.value === requested) content.replaceChildren(...report(usage));
    return usage;
  };
  period.onchange = () => load().catch((error) => {
    console.error(error);
    content.replaceChildren(h('p', { className: 'error' }, 'Não foi possível carregar os dados deste período.'));
  });

  const { drafts } = await load();
  box.replaceChildren(title('Visão geral', 'Como está o Fit Hunter.', field('Período', period)), attention(drafts), content);
}
