import { cdnApi, h, number, size } from './core.js';

/** How much of the CDN free plan is used. It fills itself when the answer arrives. */
export function planMeters() {
  const box = h('section', {}, h('p', { className: 'muted' }, 'Consultando o consumo do CDN…'));
  loadMeters().then((meters) => box.replaceChildren(h('h2', {}, 'Plano gratuito do CDN'), ...meters));
  return box;
}

async function loadMeters() {
  const meter = (label, used, limit, format) => {
    const bar = h('div');
    bar.style.width = `${Math.min(100, (used / limit) * 100)}%`;
    const percent = (used / limit) * 100;
    return h('div', { className: 'card' },
      h('div', { className: 'muted' }, label),
      h('div', { className: 'value' }, `${number(percent)}%`),
      h('div', { className: percent >= 80 ? 'meter high' : 'meter' }, bar),
      h('div', { className: 'muted' }, `${format(used)} de ${format(limit)}${percent >= 80 ? ' · perto do limite' : ''}`));
  };
  try {
    const usage = await cdnApi('GET', { usage: '' });
    return [
      h('div', { className: 'tiles' },
        meter('Armazenado agora', usage.storedBytes, 10e9, size),
        meter('Gravações e listagens (classe A)', usage.classA, 1e6, number),
        meter('Leituras (classe B)', usage.classB, 10e6, number)),
      h('p', { className: 'muted' },
        `Plano gratuito do Cloudflare R2, somando toda a conta desde o dia 1º. A cobrança de espaço usa a média de 30 dias: `
        + `até agora, ${size(usage.byteMonths)}-mês de 10 GB-mês. O tráfego é gratuito.`),
    ];
  } catch (error) {
    console.error(error);
    return [h('p', { className: 'card error' }, error.message === 'usage_not_configured'
      ? 'Consumo do plano indisponível: falta configurar o token de métricas da Cloudflare (docs/ADMIN_DASHBOARD.md).'
      : 'Não foi possível consultar o consumo do plano gratuito.')];
  }
}
