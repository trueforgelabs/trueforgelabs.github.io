import { dailyChart, day, periodReport, table, tile } from './charts.js';
import { db, h, number, ranks, rankStyle, title, unwrap } from './core.js';
import { supabasePlan } from './plan.js';

function rankChart(byRank) {
  const peak = Math.max(1, ...Object.values(byRank));
  return h('div', { className: 'card' }, h('h3', {}, 'Caçadores por rank'),
    h('dl', { className: 'rank-bars' }, ranks.filter((rank) => byRank[rank] || rank !== 'SSS').map((rank) =>
      h('div', { style: rankStyle(rank) }, h('dt', {}, rank),
        h('dd', {}, h('i', { style: `width: ${((byRank[rank] ?? 0) / peak) * 100}%` }), h('span', {}, number(byRank[rank] ?? 0)))))));
}

const attention = (drafts) => (drafts
  ? h('a', { className: 'card attention', href: '#dungeons' }, h('strong', {}, number(drafts)),
    h('span', {}, drafts === 1 ? 'portal em rascunho, esperando para ser lançado' : 'portais em rascunho, esperando para serem lançados'))
  : h('p', { className: 'card calm' }, 'Nenhuma pendência. Todos os portais estão no ar.'));

const platforms = { android: 'Android', ios: 'iPhone' };

/** Newest version first; the apps that do not tell their version come last. */
function versionsCard(rows) {
  const total = rows.reduce((sum, row) => sum + row.hunters, 0);
  const names = [...new Set(rows.map((row) => row.version))]
    .sort((a, b) => (b ?? '').localeCompare(a ?? '', undefined, { numeric: true }));
  return h('div', { className: 'card' }, h('h3', {}, 'Versões do app'),
    h('p', { className: 'muted' }, 'Quem abriu o app no período, pela última versão que usou.'),
    table(['Versão', 'Caçadores', 'Parte', 'Onde'], names.map((name) => {
      const found = rows.filter((row) => row.version === name);
      const hunters = found.reduce((sum, row) => sum + row.hunters, 0);
      return [name ?? 'Não informada', number(hunters), `${number(Math.round((hunters / total) * 100))}%`,
        found.filter((row) => row.platform)
          .map((row) => `${platforms[row.platform] ?? row.platform}: ${number(row.hunters)}`).join(' · ')];
    })),
    names.includes(null) && h('p', { className: 'muted' },
      'Não informada: até a 1.5.10, o app não dizia a sua versão.'));
}

const report = (usage, versions) => [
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
  versionsCard(versions),
  h('h2', {}, 'Hoje, no total'),
  h('div', { className: 'tiles' },
    tile('Caçadores', usage.totals.accounts), tile('Premium', usage.totals.premium),
    tile('Guildas', usage.totals.guilds), tile('Equipes', usage.totals.parties)),
];

export async function showOverview(box) {
  let drafts;
  const { period, content, show } = periodReport(async (days) => {
    const [usage, versions] = await Promise.all([
      unwrap(db.rpc('admin_overview', { p_days: days })),
      unwrap(db.rpc('admin_app_versions', { p_days: days })),
    ]);
    drafts = usage.drafts;
    return report(usage, versions);
  });
  await show();
  box.replaceChildren(title('Visão geral', 'Como está o Fit Hunter.'), attention(drafts), supabasePlan(),
    h('div', { className: 'title' }, h('h2', {}, 'Uso do app'), period), content);
}
