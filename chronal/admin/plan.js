import { cdnApi, db, h, number, size, unwrap } from './core.js';

/** How much of a free plan is used. It fills itself when the answer arrives. */
function planSection(title, load) {
  const box = h('section', {}, h('h2', {}, title), h('p', { className: 'muted' }, 'Consultando o consumo…'));
  load()
    .catch((error) => {
      console.error(error);
      return [h('p', { className: 'card error' }, error.message === 'usage_not_configured'
        ? 'Consumo do plano indisponível: falta configurar o token de métricas da Cloudflare (docs/ADMIN_DASHBOARD.md).'
        : 'Não foi possível consultar o consumo do plano gratuito.')];
    })
    .then((content) => box.replaceChildren(h('h2', {}, title), ...content));
  return box;
}

function meter(label, used, limit, format) {
  const percent = (used / limit) * 100;
  const bar = h('div');
  bar.style.width = `${Math.min(100, percent)}%`;
  return h('div', { className: 'card' },
    h('div', { className: 'muted' }, label),
    h('div', { className: 'value' }, `${number(percent)}%`),
    h('div', { className: percent >= 80 ? 'meter high' : 'meter' }, bar),
    h('div', { className: 'muted' }, `${format(used)} de ${format(limit)}${percent >= 80 ? ' · perto do limite' : ''}`));
}

export const cdnPlan = () => planSection('Plano gratuito do CDN', async () => {
  const usage = await cdnApi('GET', { usage: '' });
  return [
    h('div', { className: 'tiles' },
      meter('Armazenado (última medição)', usage.storedBytes, 10e9, size),
      meter('Gravações e listagens (classe A)', usage.classA, 1e6, number),
      meter('Leituras (classe B)', usage.classB, 10e6, number)),
    h('p', { className: 'muted' },
      `Plano gratuito do Cloudflare R2, somando toda a conta desde o dia 1º. A cobrança de espaço usa a média de 30 dias: `
      + `até agora, ${size(usage.byteMonths)}-mês de 10 GB-mês. O tráfego é gratuito. `
      + 'A Cloudflare mede de tempos em tempos: o total do momento está em CDN → Arquivos.'),
  ];
});

// Limits: https://supabase.com/docs/guides/platform/billing-on-supabase
export const supabasePlan = () => planSection('Plano gratuito do Supabase', async () => {
  const usage = await unwrap(db.rpc('admin_plan_usage'));
  return [
    h('div', { className: 'tiles' },
      meter('Banco de dados', usage.database_bytes, 500e6, size),
      meter('Usuários ativos no mês', usage.active_users, 50e3, number),
      meter('Arquivos no Storage', usage.storage_bytes, 1e9, size)),
    h('p', { className: 'muted' },
      'Só o projeto do Chronal, com o mês contado desde o dia 1º. Usuários ativos são uma estimativa: contas excluídas '
      + 'não entram. Tráfego (5 GB) e chamadas de funções (500 mil) só aparecem no ',
      h('a', { href: 'https://supabase.com/dashboard/org/_/usage', target: '_blank', rel: 'noopener' }, 'painel do Supabase'),
      '.'),
  ];
});
