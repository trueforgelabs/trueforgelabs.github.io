import { dailyChart, day, periodReport, table, tile } from './charts.js';
import { callFunction, h, number, title } from './core.js';

const money = (value) => value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const percent = (part, whole) =>
  (whole ? part / whole : 0).toLocaleString('pt-BR', { style: 'percent', maximumFractionDigits: 1 });

const formats = {
  banner: 'Banner', interstitial: 'Tela cheia', rewarded: 'Vídeo com recompensa',
};

const breakdown = (label, rows, names = {}) => h('div', { className: 'card' }, h('h3', {}, label),
  table(['', 'Receita', 'Exibições', 'Cliques'], rows.map((row) => [
    names[row.name.toLowerCase()] ?? row.name, money(row.earnings), number(row.impressions), number(row.clicks)])));

const report = ({ totals, days, formats: byFormat, platforms }) => [
  h('div', { className: 'tiles' },
    tile('Receita estimada', money(totals.earnings), 'no período'),
    tile('Exibições', totals.impressions, 'no período'),
    tile('Cliques', totals.clicks, `${percent(totals.clicks, totals.impressions)} das exibições`),
    tile('Receita por mil exibições', money(totals.impressions ? (totals.earnings / totals.impressions) * 1000 : 0), 'eCPM'),
    tile('Pedidos atendidos', percent(totals.matched, totals.requests), `de ${number(totals.requests)} pedidos de anúncio`)),
  h('div', { className: 'charts' },
    dailyChart('Receita por dia', days, 'earnings', money),
    dailyChart('Exibições por dia', days, 'impressions')),
  h('details', {}, h('summary', {}, 'Ver os dias em tabela'),
    table(['Dia', 'Receita', 'Exibições', 'Cliques'], days.toReversed().map((entry) =>
      [day(entry.day), money(entry.earnings), number(entry.impressions), number(entry.clicks)]))),
  h('div', { className: 'charts' },
    breakdown('Por formato', byFormat, formats), breakdown('Por plataforma', platforms)),
  h('p', { className: 'muted' },
    'Números do AdMob, no fuso da conta. A receita é uma estimativa até o Google fechar o mês. ',
    h('a', { href: 'https://apps.admob.com/', target: '_blank', rel: 'noopener' }, 'Abrir o AdMob')),
];

const notConfigured = () => h('div', { className: 'card' }, h('h3', {}, 'Falta conectar o AdMob'),
  h('p', {}, 'Receita, exibições e cliques só existem no Google. Quando a conta do AdMob for autorizada, eles aparecem aqui, com o histórico.'),
  h('p', { className: 'muted' }, 'O passo a passo está em docs/admin-dashboard.md, no repositório do Fit Hunter.'));

export async function showAds(box) {
  const { period, content, show } = periodReport(async (days) => report(await callFunction('admin-ads', { days })));
  const subtitle = 'Quanto os anúncios do app rendem.';
  try {
    await show();
  } catch (error) {
    if (error.message !== 'ads_not_configured') throw error;
    return box.replaceChildren(title('Anúncios', subtitle), notConfigured());
  }
  box.replaceChildren(title('Anúncios', subtitle, period), content);
}
