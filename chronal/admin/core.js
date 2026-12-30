// What every area of the dashboard uses.

export const CDN = 'https://pub-47d1676e4005476bbd9432386eb7e51b.r2.dev';

export let db;
let config;

/** The public settings the web app is already published with. */
export async function connect() {
  const response = await fetch('../assets/.env');
  if (!response.ok) throw new Error(`.env: ${response.status}`);
  config = Object.fromEntries(
    (await response.text()).split('\n')
      .filter((line) => line.includes('='))
      .map((line) => [line.slice(0, line.indexOf('=')).trim(), line.slice(line.indexOf('=') + 1).trim()]),
  );
  db = supabase.createClient(config.SUPABASE_URL, config.SUPABASE_ANON_KEY);
}

/** Text always goes in as text, never as HTML: reports are typed by people. */
export function h(tag, props = {}, ...children) {
  const element = Object.assign(document.createElement(tag), props);
  element.append(...children.flat().filter((child) => child != null));
  return element;
}

export const field = (label, input) => h('label', {}, label, input);

export const select = (options, onchange) =>
  h('select', { onchange }, Object.entries(options).map(([value, label]) => h('option', { value }, label)));

let toastTimer;
export function toast(message, { stay = false } = {}) {
  const box = document.getElementById('toast');
  box.textContent = message;
  clearTimeout(toastTimer);
  if (!stay) toastTimer = setTimeout(() => (box.textContent = ''), 6000);
}

/** Runs what a button does: one click at a time, and failures are always shown. */
export const action = (label, run, props = {}) => {
  const button = h('button', { type: 'button', ...props }, label);
  button.onclick = async () => {
    button.disabled = true;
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
};

const messages = {
  account_not_found: 'Nenhuma conta do Chronal usa este e-mail. A pessoa precisa entrar no app uma vez antes.',
  not_admin: 'Sua conta não tem acesso de administração.',
  already_exists: 'Já existe um arquivo com este nome.',
  invalid_key: 'Nome de arquivo inválido.',
  usage_not_configured: 'O token de métricas da Cloudflare ainda não foi configurado.',
  webp_unsupported: 'Este navegador não gera WebP. Use o Chrome ou o Firefox.',
  mp4_only: 'Escolha um vídeo MP4.',
  bad_image: 'Não foi possível ler esta imagem.',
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

/** Sends a file showing its progress, which fetch cannot report. */
const sendFile = (url, { method, headers, body: file }) => new Promise((resolve, reject) => {
  const request = new XMLHttpRequest();
  request.open(method, url);
  for (const [name, value] of Object.entries(headers)) request.setRequestHeader(name, value);
  const name = file.name ?? 'a imagem';
  request.upload.onprogress = ({ loaded, total }) => toast(
    loaded < total ? `Enviando ${name}: ${Math.floor((loaded / total) * 100)}%` : `Gravando ${name} no CDN…`,
    { stay: true });
  request.onload = () => resolve(new Response(request.response, { status: request.status }));
  request.onerror = () => reject(new Error('upload_failed'));
  request.send(file);
});

/** Calls the admin-cdn function, the only one that holds the CDN keys. */
export async function cdnApi(method, params = {}, body) {
  const { data: { session } } = await db.auth.getSession();
  const isFile = body instanceof Blob;
  const send = isFile ? sendFile : fetch;
  const response = await send(`${config.SUPABASE_URL}/functions/v1/admin-cdn?${new URLSearchParams(params)}`, {
    method,
    headers: {
      Authorization: `Bearer ${session?.access_token}`,
      apikey: config.SUPABASE_ANON_KEY,
      ...(body && { 'Content-Type': isFile ? body.type || 'application/octet-stream' : 'application/json' }),
    },
    body: body && !isFile ? JSON.stringify(body) : body,
  });
  const answer = await response.json();
  if (!response.ok) throw new Error(answer.error);
  return answer;
}

/** The files of the CDN the apps read, always as they are now. */
export async function fetchPublished(path) {
  const response = await fetch(`${CDN}/${path}`, { cache: 'no-store' });
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return response.json();
}

export const size = (bytes) =>
  bytes >= 1e9 ? `${number(bytes / 1e9)} GB` : bytes >= 1e6 ? `${number(bytes / 1e6)} MB` : `${number(bytes / 1e3)} kB`;
export const number = (value) => value.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
export const date = (value) => new Date(value).toLocaleDateString('pt-BR');

/** Shows the first items and a button for the next ones. */
export function pages(items, render, pageSize = 30) {
  const box = h('div');
  const showNext = (from) => {
    box.append(...items.slice(from, from + pageSize).map(render));
    if (items.length <= from + pageSize) return;
    const more = action(`Mostrar mais (${number(items.length - from - pageSize)})`, () => {
      more.remove();
      showNext(from + pageSize);
    });
    box.append(more);
  };
  showNext(0);
  if (!items.length) box.append(h('p', { className: 'muted' }, 'Nada aqui.'));
  return box;
}

let bookNames;
export async function loadBookNames() {
  bookNames ??= fetch('../assets/assets/bible/onbv/books.json')
    .then((response) => response.json())
    .then(({ books }) => Object.fromEntries(books.map((book) => [book.id, book.name])));
  return bookNames;
}

/** Opens a post, story or scene in the app (lib/models/share_link.dart). */
export const appLink = (type, id) =>
  h('a', { href: `../?${new URLSearchParams({ [type]: id })}`, target: '_blank', rel: 'noopener' }, 'Abrir no app');
