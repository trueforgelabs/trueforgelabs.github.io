import { action, ask, db, field, h, title, toast, unwrap } from './core.js';
import { userSummary } from './users.js';

export async function showTeam(box) {
  const team = await unwrap(db.rpc('admin_list_users', { p_team_only: true }));
  const email = h('input', { type: 'email', required: true, placeholder: 'pessoa@exemplo.com' });
  const form = h('form', { className: 'row' }, field('E-mail da conta no Fit Hunter', email));

  const add = action('Adicionar', async () => {
    if (!form.reportValidity()) return;
    await unwrap(db.rpc('admin_add_moderator', { p_email: email.value }));
    toast('Moderador adicionado. O acesso aparece quando a pessoa reabrir o app.');
    await showTeam(box);
  }, { className: 'primary' });
  form.append(add);
  form.onsubmit = (event) => {
    event.preventDefault();
    add.click();
  };

  const remove = (user) => action('Remover', async () => {
    if (!(await ask(`Remover ${user.full_name} dos moderadores?`, [
      user.email, 'A conta continua existindo, como a de um caçador comum.',
    ], { confirm: 'Remover', danger: true }))) return;
    await unwrap(db.rpc('admin_remove_moderator', { p_user_id: user.id }));
    toast(`${user.full_name} não é mais moderador.`);
    await showTeam(box);
  }, { className: 'danger', ariaLabel: `Remover ${user.full_name}` });

  box.replaceChildren(
    title('Moderadores', 'Quem ajuda a cuidar das conversas.'),
    h('div', { className: 'card' },
      h('h3', {}, 'O que um moderador pode fazer'),
      h('ul', {},
        h('li', {}, 'Editar e apagar mensagens de qualquer pessoa, a qualquer hora, nas guildas e equipes de que participa.'),
        h('li', {}, 'Abrir o menu de testes do app, que muda o nível da própria conta.')),
      h('p', { className: 'muted' }, 'Moderadores não entram neste painel.')),
    form,
    h('div', { className: 'list' }, team.map((user) =>
      h('div', { className: 'card member' }, userSummary(user), user.role === 'mod' && remove(user)))));
}
