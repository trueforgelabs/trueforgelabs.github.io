// What every area of the dashboard uses.
import { SUPABASE_KEY, SUPABASE_URL } from './config.js';

export const db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

/** Text always goes in as text, never as HTML: names are typed by users. */
export function h(tag, props = {}, ...children) {
  const element = Object.assign(document.createElement(tag), props);
  element.append(...children.flat().filter((child) => child != null && child !== false));
  return element;
}

export const field = (label, input, hint) =>
  h('label', {}, h('span', {}, label), input, hint && h('small', {}, hint));

/** The title of an area, in brackets as in the app. */
export const title = (text, subtitle, ...actions) =>
  h('div', { className: 'title' }, h('div', {}, h('h1', {}, `[ ${text} ]`), h('p', {}, subtitle)), actions);

export const number = (value) => value.toLocaleString('pt-BR', { maximumFractionDigits: 2 });

export const size = (bytes) =>
  bytes >= 1e9 ? `${number(bytes / 1e9)} GB` : bytes >= 1e6 ? `${number(bytes / 1e6)} MB` : `${number(bytes / 1e3)} kB`;
/** `YYYY-MM-DD` is a calendar day, so it must not move with the time zone. */
export const date = (value) =>
  new Date(value).toLocaleDateString('pt-BR', value.length === 10 ? { timeZone: 'UTC' } : {});

// AppTheme.getRankColor, in lib/shared/theme/app_theme.dart.
const rankColors = {
  E: '#888888', D: '#99cc00', C: '#33b5e5', B: '#aa66cc', A: '#ff3d00', S: '#edc948', SSS: '#ff00ff',
};
export const ranks = Object.keys(rankColors);
export const rankStyle = (rank) => `--rank: ${rankColors[rank] ?? rankColors.E}`;

let toastTimer;
export function toast(message) {
  const box = document.getElementById('toast');
  box.textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (box.textContent = ''), 6000);
}

/** Runs what a button does: one click at a time, and failures are always shown. */
export function action(label, run, props = {}) {
  const button = h('button', { type: 'button', ...props }, label);
  button.onclick = async () => {
    button.disabled = true;
    toast(''); // what the last action said no longer applies
    try {
      await run();
    } catch (error) {
      console.error(error);
      toast(friendlyError(error));
    } finally {
      button.disabled = false;
    }
  };
  return button;
}

/**
 * Asks in the app's "system window" style. With `typed`, the person must type
 * that text to confirm. Resolves to whether they confirmed.
 */
export function ask(question, details, { confirm, danger = false, typed }) {
  const input = typed && h('input', { autocomplete: 'off', spellcheck: false });
  const accept = h('button', { className: danger ? 'danger' : 'primary', value: 'yes', disabled: Boolean(typed) }, confirm);
  if (typed) input.oninput = () => (accept.disabled = input.value.trim() !== typed);
  const dialog = h('dialog', { className: danger ? 'danger' : '', ariaLabel: question },
    h('form', { method: 'dialog', className: 'stack' },
      h('p', { className: 'system' }, danger ? '! Alerta do sistema' : 'Sistema'),
      h('h2', {}, question),
      details.map((line) => h('p', {}, line)),
      typed && field(`Digite ${typed} para confirmar`, input),
      h('div', { className: 'row end' },
        h('button', { type: 'button', autofocus: !typed, onclick: () => dialog.close() }, 'Cancelar'), accept)));
  document.body.append(dialog);
  dialog.showModal();
  return new Promise((resolve) => {
    dialog.onclose = () => {
      dialog.remove();
      resolve(dialog.returnValue === 'yes');
    };
  });
}

const messages = {
  not_admin: 'Sua conta não tem acesso de administração.',
  account_not_found: 'Nenhuma conta do Fit Hunter usa este e-mail. A pessoa precisa entrar no app uma vez antes.',
  cannot_delete_admin: 'Contas de administrador não podem ser excluídas pelo painel.',
  already_reversed: 'Esta penalidade já tinha sido revertida.',
  name_required: 'Preencha o nome em português e em inglês.',
  challenge_required: 'Defina ao menos um desafio de passos, distância ou calorias.',
  invalid_challenge: 'Confira os desafios: há um valor fora do limite.',
  invalid_gold: 'O ouro precisa ser um número de 0 a 100.000.',
  image_required: 'Escolha a imagem do portal antes de lançar.',
  image_not_found: 'A imagem do portal não está no servidor. Envie-a de novo.',
  launched_challenges_fixed: 'Um portal já lançado não pode ganhar nem perder tipos de desafio, só mudar os valores.',
  webp_unsupported: 'Este navegador não gera WebP. Use o Chrome ou o Firefox.',
  bad_image: 'Não foi possível ler esta imagem.',
  ads_unavailable: 'O AdMob não respondeu. Se continuar, o acesso a ele pode ter sido revogado: veja docs/admin-dashboard.md.',
  'Invalid login credentials': 'E-mail ou senha incorretos.',
};
export const friendlyError = (error) =>
  messages[error.message] ?? 'Não foi possível concluir. Verifique sua conexão e tente de novo.';

/** Throws the error of a Supabase answer, or returns its data. */
export async function unwrap(query) {
  const { data, error } = await query;
  if (error) throw error;
  return data;
}

/** Calls an Edge Function: they hold the keys that cannot be on the page. */
export async function callFunction(name, body) {
  const { data, error } = await db.functions.invoke(name, { body });
  if (!error) return data;
  const answer = await error.context?.json?.().catch(() => null);
  throw new Error(answer?.error ?? error.message);
}
