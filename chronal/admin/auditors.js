import { action, date, db, field, h, number, toast, unwrap } from './core.js';

export async function showAuditors(box) {
  const auditors = await unwrap(db.rpc('admin_list_auditors'));
  const email = h('input', { type: 'email', required: true, placeholder: 'pessoa@exemplo.com' });

  const add = action('Adicionar', async () => {
    if (!email.reportValidity()) return;
    await unwrap(db.rpc('admin_add_auditor', { p_email: email.value }));
    toast('Auditor adicionado. O acesso aparece quando a pessoa reabrir o app.');
    await showAuditors(box);
  }, { className: 'primary' });

  const remove = (auditor) => action('Remover', async () => {
    if (!confirm(`Remover ${auditor.email} dos auditores? Os relatos já enviados continuam na lista.`)) return;
    await unwrap(db.rpc('admin_remove_auditor', { p_user_id: auditor.user_id }));
    toast('Auditor removido.');
    await showAuditors(box);
  }, { className: 'danger' });

  box.replaceChildren(
    h('h2', {}, `Auditores (${auditors.length})`),
    h('div', { className: 'row' }, field('E-mail da conta no Chronal', email), add),
    h('div', { className: 'scroll' }, h('table', {},
      h('tr', {}, ['Nome', 'E-mail', 'Relatos', 'Desde', ''].map((title) => h('th', {}, title))),
      auditors.map((auditor) => h('tr', {},
        h('td', {}, auditor.display_name),
        h('td', {}, auditor.email),
        h('td', {}, number(auditor.reports)),
        h('td', {}, date(auditor.created_at)),
        h('td', {}, remove(auditor)))))));
}
