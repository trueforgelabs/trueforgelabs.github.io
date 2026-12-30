import { db, h, number, size, unwrap } from './core.js';

function meter(label, used, limit, format) {
  const percent = (used / limit) * 100;
  const high = percent >= 80;
  return h('div', { className: 'card tile' },
    h('span', { className: 'muted' }, label),
    h('strong', {}, `${number(percent)}%`),
    h('div', { className: high ? 'meter high' : 'meter' }, h('i', { style: `width: ${Math.min(100, percent)}%` })),
    h('small', {}, `${format(used)} de ${format(limit)}${high ? ' · perto do limite' : ''}`));
}

// Limits: https://supabase.com/docs/guides/platform/billing-on-supabase
const report = (usage) => [
  h('div', { className: 'tiles' },
    meter('Banco de dados', usage.database_bytes, 500e6, size),
    meter('Usuários ativos no mês', usage.active_users, 50e3, number),
    meter('Arquivos no Storage', usage.storage_bytes, 1e9, size)),
  h('p', { className: 'muted' },
    'Só o projeto do Fit Hunter, com o mês contado desde o dia 1º. O limite de usuários e o de arquivos valem para a '
    + 'organização inteira, que inclui o Chronal. Usuários ativos são uma estimativa: contas excluídas não entram. '
    + 'Tráfego (5 GB) e chamadas de funções (500 mil) só aparecem no ',
    h('a', { href: 'https://supabase.com/dashboard/org/_/usage', target: '_blank', rel: 'noopener' }, 'painel do Supabase'),
    '.'),
];

/** How much of the free plan is used. It fills itself when the answer arrives. */
export function supabasePlan() {
  const content = h('div', { className: 'area' }, h('p', { className: 'muted' }, 'Consultando o consumo…'));
  unwrap(db.rpc('admin_plan_usage')).then(report).catch((error) => {
    console.error(error);
    return [h('p', { className: 'error' }, 'Não foi possível consultar o consumo do plano gratuito.')];
  }).then((nodes) => content.replaceChildren(...nodes));
  return h('section', { className: 'area' }, h('h2', {}, 'Plano gratuito do Supabase'), content);
}
