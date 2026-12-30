import { appLink, db, field, h, number, select, unwrap } from './core.js';
import { loadItems } from './cdn.js';
import { cdnPlan, supabasePlan } from './plan.js';

const tile = (label, value) =>
  h('div', { className: 'card' }, h('div', { className: 'muted' }, label), h('div', { className: 'value' }, number(value)));

const day = (value) => value.split('-').reverse().join('/');

function dailyChart(title, days, key) {
  const peak = Math.max(1, ...days.map((entry) => entry[key]));
  const summary = `Maior dia: ${number(peak)}`;
  const readout = h('p', { className: 'muted' }, summary);
  const bars = h('div', { className: 'bars', ariaHidden: 'true', onmouseleave: () => (readout.textContent = summary) },
    days.map((entry) => {
      const bar = h('i');
      bar.style.height = `${(entry[key] / peak) * 100}%`;
      return h('div', { onmouseenter: () => (readout.textContent = `${day(entry.day)}: ${number(entry[key])}`) }, bar);
    }));
  return h('div', { className: 'card' }, h('h3', {}, title), readout, bars,
    h('div', { className: 'ends muted' }, h('span', {}, day(days[0].day)), h('span', {}, day(days.at(-1).day))));
}

const table = (titles, rows) => h('div', { className: 'scroll' }, h('table', {},
  h('tr', {}, titles.map((title) => h('th', {}, title))),
  rows.map((cells) => h('tr', {}, cells.map((cell) => h('td', {}, cell))))));

const platforms = { android: 'Android', ios: 'iPhone' };

/** Newest version first; the accounts whose app does not tell its version come last. */
function versionsCard(rows) {
  const total = rows.reduce((sum, row) => sum + row.accounts, 0);
  const versions = [...new Set(rows.map((row) => row.version))]
    .sort((a, b) => (b ?? '').localeCompare(a ?? '', undefined, { numeric: true }));
  return h('div', { className: 'card' }, h('h3', {}, 'Versões do app'),
    h('p', { className: 'muted' }, 'Contas que usaram o Chronal no período, pela última versão que abriram.'),
    table(['Versão', 'Contas', 'Parte', 'Onde'], versions.map((version) => {
      const found = rows.filter((row) => row.version === version);
      const accounts = found.reduce((sum, row) => sum + row.accounts, 0);
      return [version ?? 'Não informada', number(accounts), `${number(Math.round((accounts / total) * 100))}%`,
        found.filter((row) => row.platform)
          .map((row) => `${platforms[row.platform] ?? row.platform}: ${number(row.accounts)}`).join(' · ')];
    })),
    versions.includes(null) ? h('p', { className: 'muted' },
      'Não informada: até a 1.0.17, o app não dizia a sua versão. Quem só entra pelo site também aparece aqui.') : null);
}

/** The code of the content is its title until the published content, which has the real one, arrives. */
function contentCard(entry, published) {
  const id = entry.post_id;
  const name = h('h3', {}, id);
  const subtitle = h('div', { className: 'muted' });
  published.then((items) => {
    const item = items.get(id);
    if (!item) return;
    name.textContent = item.title;
    subtitle.textContent = `${item.ref} · ${id}`;
  });
  return h('article', { className: 'card file' },
    h('div', {}, name, subtitle,
      h('div', { className: 'muted' },
        `Curtidas: ${number(entry.likes)} · Compartilhamentos: ${number(entry.shares)} · Salvos: ${number(entry.saves)}`)),
    appLink(id.startsWith('reel-') ? 'reel' : 'post', id));
}

async function openReports() {
  const { count, error } = await db.from('image_reports').select('id', { count: 'exact', head: true }).eq('status', 'open');
  if (error) throw error;
  return count;
}

export async function showOverview(box) {
  const report = h('div');
  const published = loadItems()
    .then((items) => new Map(Object.values(items).flat().map((item) => [item.id, item])))
    .catch((error) => {
      console.error(error);
      return new Map();
    });
  const refresh = async () => {
    const requested = period.value;
    const [usage, versions] = await Promise.all(['admin_usage', 'admin_app_versions']
      .map((name) => unwrap(db.rpc(name, { p_days: Number(requested) }))));
    if (period.value !== requested) return;
    const { totals } = usage;
    report.replaceChildren(
      h('div', { className: 'tiles' },
        tile('Contas novas no período', usage.new_accounts), tile('Contas ativas no período', usage.active_accounts)),
      dailyChart('Contas novas por dia', usage.days, 'new_accounts'),
      dailyChart('Contas ativas por dia', usage.days, 'active_accounts'),
      h('p', { className: 'muted' },
        'Ativa é a conta que curtiu, compartilhou, salvou ou escreveu um devocional. Leitura e visitantes sem conta '
        + 'não são medidos.'),
      h('details', {}, h('summary', {}, 'Ver os dias em tabela'),
        table(['Dia', 'Contas novas', 'Contas ativas'],
          usage.days.toReversed().map((entry) => [day(entry.day), number(entry.new_accounts), number(entry.active_accounts)]))),
      versionsCard(versions),
      h('h2', {}, 'Desde o início'),
      h('div', { className: 'tiles' },
        tile('Contas', totals.accounts), tile('Curtidas', totals.likes), tile('Compartilhamentos', totals.shares),
        tile('Publicações salvas', totals.saved_posts), tile('Passagens salvas', totals.saved_passages),
        tile('Devocionais', totals.devotionals)),
      h('h2', {}, 'Conteúdos com mais interação'),
      ...usage.top.map((entry) => contentCard(entry, published)));
  };
  const period = select({ 30: '30 dias', 7: '7 dias', 90: '90 dias', 365: '1 ano' }, () => showPeriod());
  // Integer keys are listed in ascending order, so the default is set here.
  period.value = '30';
  const showPeriod = () => refresh().catch((error) => {
    console.error(error);
    report.replaceChildren(h('p', { className: 'error' }, 'Não foi possível carregar os dados deste período.'));
  });
  const [open] = await Promise.all([openReports(), refresh()]);
  box.replaceChildren(
    h('h2', {}, 'Início'),
    h('a', { className: 'card attention', href: '#auditorias' },
      h('span', { className: 'value' }, number(open)), open === 1 ? 'auditoria aberta' : 'auditorias abertas'),
    cdnPlan(),
    supabasePlan(),
    h('h2', {}, 'Uso do app'),
    h('div', { className: 'row' }, field('Período', period)), report);
}
