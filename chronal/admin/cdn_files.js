import { action, CDN, cdnApi, date, fetchPublished, field, friendlyError, h, number, pages, select, size, toast } from './core.js';

/** The paths the apps may ask for now: whatever the manifests lead to, and themselves. */
async function pathsInUse(files) {
  const contentManifests = files.map((file) => file.key).filter((key) => /^content_manifest_v\d+\.json$/.test(key));
  const [media, ...contents] = await Promise.all(['media_manifest.json', ...contentManifests].map(fetchPublished));
  return new Set([
    'media_manifest.json', ...contentManifests,
    ...Object.values(media.files).map((entry) => entry.path), ...contents.map((content) => content.path),
  ]);
}

/** Files sent in the last day may belong to a publication still under way. */
const isUnused = (file, inUse) => !inUse.has(file.key) && Date.now() - new Date(file.modified) > 24 * 60 * 60 * 1000;

export async function showFiles(box) {
  box.replaceChildren(h('p', { className: 'muted' }, 'Listando os arquivos…'));
  try {
    const files = await cdnApi('GET');
    draw(box, files, await pathsInUse(files));
  } catch (error) {
    console.error(error);
    box.replaceChildren(h('p', { className: 'error' }, friendlyError(error)), action('Tentar de novo', () => showFiles(box)));
  }
}

function draw(box, files, inUse) {
  const list = h('div');
  const count = h('p', { className: 'muted' });
  const bulk = h('div');
  const total = (some) => size(some.reduce((sum, file) => sum + file.bytes, 0));

  const row = (file) => {
    const warning = inUse.has(file.key) ? '\n\nATENÇÃO: os apps usam este arquivo agora. Ele vai parar de funcionar para todos.' : '';
    return h('div', { className: 'card file' },
      h('div', {},
        h('a', { href: `${CDN}/${file.key.split('/').map(encodeURIComponent).join('/')}`, target: '_blank', rel: 'noopener' }, file.key),
        h('div', { className: 'muted' }, `${size(file.bytes)} · ${date(file.modified)} `,
          inUse.has(file.key) ? h('span', { className: 'tag' }, 'Em uso') : null)),
      h('div', { className: 'actions' },
        action('Renomear', async () => {
          const to = prompt(`Novo caminho do arquivo:${warning}`, file.key)?.trim();
          if (!to || to === file.key) return;
          await cdnApi('PATCH', {}, { from: file.key, to });
          toast('Arquivo renomeado.');
          await showFiles(box);
        }),
        action('Excluir', async () => {
          if (!confirm(`Excluir ${file.key} de vez?${warning}`)) return;
          await cdnApi('DELETE', {}, { keys: [file.key] });
          toast('Arquivo excluído.');
          await showFiles(box);
        }, { className: 'danger' })));
  };

  const refresh = () => {
    const words = search.value.trim().toLowerCase();
    const shown = files
      .filter((file) => file.key.toLowerCase().includes(words)
        && (!status.value || (status.value === 'used' ? inUse.has(file.key) : isUnused(file, inUse))))
      .sort({
        key: (a, b) => a.key.localeCompare(b.key),
        bytes: (a, b) => b.bytes - a.bytes,
        modified: (a, b) => b.modified.localeCompare(a.modified),
      }[order.value]);
    count.textContent = `${number(shown.length)} arquivos · ${total(shown)}`;
    list.replaceChildren(pages(shown, row));
    bulk.replaceChildren(status.value === 'unused' && shown.length ? action(`Excluir estes ${number(shown.length)}`, async () => {
      if (!confirm(`Excluir de vez ${number(shown.length)} arquivos sem uso (${total(shown)})?`)) return;
      // The list may be old: someone can have published one of them meanwhile.
      const nowInUse = await pathsInUse(files);
      const keys = shown.map((file) => file.key).filter((key) => !nowInUse.has(key));
      for (let i = 0; i < keys.length; i += 100) await cdnApi('DELETE', {}, { keys: keys.slice(i, i + 100) });
      toast(`${number(keys.length)} arquivos excluídos.`);
      await showFiles(box);
    }, { className: 'danger' }) : '');
  };

  const status = select({ '': 'Todos', used: 'Em uso', unused: 'Sem uso' }, refresh);
  const order = select({ key: 'Nome', bytes: 'Maiores', modified: 'Mais recentes' }, refresh);
  const search = h('input', { type: 'search', onchange: refresh });
  const folder = h('input', { placeholder: 'v1/media/gn_01' });
  const picker = h('input', { type: 'file', multiple: true });

  const upload = action('Enviar', async () => {
    const prefix = folder.value.trim().replace(/^\/+|\/+$/g, '');
    const chosen = [...picker.files].map((file) => ({ file, key: prefix ? `${prefix}/${file.name}` : file.name }));
    if (!chosen.length) return toast('Escolha pelo menos um arquivo.');
    const replaced = chosen.filter(({ key }) => files.some((file) => file.key === key));
    if (replaced.length && !confirm(`Substituir ${replaced.map(({ key }) => key).join(', ')}?\n\n`
      + 'Quem já baixou a versão antiga continua com ela. Para trocar uma mídia do app, use as outras seções.')) return;
    for (const { file, key } of chosen) await cdnApi('PUT', { key }, file);
    toast(`${number(chosen.length)} arquivos enviados.`);
    await showFiles(box);
  }, { className: 'primary' });

  box.replaceChildren(
    h('p', { className: 'muted' }, `${number(files.length)} arquivos no CDN · ${total(files)}. `
      + 'Sem uso são os que nenhum app busca mais, enviados há mais de um dia.'),
    h('details', { className: 'card' }, h('summary', {}, 'Enviar arquivos'),
      h('div', { className: 'row' }, field('Pasta', folder), field('Arquivos', picker), upload)),
    h('div', { className: 'row' }, field('Situação', status), field('Ordem', order), field('Buscar', search), bulk),
    count, list);
  refresh();
}
