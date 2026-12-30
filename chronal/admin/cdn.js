import { action, CDN, cdnApi, fetchPublished, field, h, loadBookNames, number, pages, select, size, toast } from './core.js';
import { showFiles } from './cdn_files.js';
import { cdnPlan } from './plan.js';

const sections = { posts: 'Postagens', stories: 'Stories', reels: 'Cenas', portraits: 'Retratos' };
const usedAs = { posts: 'postagem', stories: 'story', reels: 'cena', portraits: 'retrato' };

/** Every post, story, scene and portrait of the published content, with its media. */
export async function loadItems() {
  const { path } = await fetchPublished('content_manifest_v1.json');
  const { chapters } = await (await fetch(`${CDN}/${path}`)).json();
  const items = { posts: [], stories: [], reels: [], portraits: [] };
  const portraits = new Map();
  for (const chapter of chapters) {
    for (const [era, posts] of Object.entries(chapter.postsByEra ?? {})) {
      for (const post of posts) {
        const images = post.slides?.length
          ? post.slides.map((slide, i) => ({ asset: slide.image, label: slide.label || `Imagem ${i + 1}` }))
          : [{ asset: post.image, label: 'Imagem' }];
        items.posts.push({ era, id: post.id, title: post.time, ref: post.ref, media: images });
      }
    }
    for (const [era, stories] of Object.entries(chapter.storiesByEra ?? {})) {
      for (const story of stories) {
        items.stories.push({ era, id: story.id, title: story.time, ref: story.ref, media: [{ asset: story.image, label: 'Imagem' }] });
      }
    }
    for (const reel of chapter.reels ?? []) {
      items.reels.push({
        era: reel.eraId, id: reel.id, title: reel.seriesTitle, ref: reel.ref,
        media: [{ asset: reel.videoAsset, label: 'Vídeo', cover: reel.posterAsset }, { asset: reel.posterAsset, label: 'Capa' }],
      });
    }
    // The same character comes in many chapters, sometimes with more ages.
    for (const [id, character] of Object.entries(chapter.characters ?? {})) {
      if (!portraits.has(id)) portraits.set(id, { id, title: character.name, ref: character.handle, media: [] });
      const { media } = portraits.get(id);
      const ages = Object.entries(character.avatarsFrom ?? {});
      for (const [from, asset] of [['', character.avatar], ...ages]) {
        if (asset && !media.some((one) => one.asset === asset)) {
          media.push({ asset, label: from ? `A partir de ${from}` : 'Retrato' });
        }
      }
    }
  }
  items.portraits = [...portraits.values()].sort((a, b) => a.title.localeCompare(b.title));
  for (const list of Object.values(items)) {
    for (const item of list) item.media = item.media.filter((one) => one.asset);
  }
  return items;
}

/** Same sizes as tools/publish_media_r2.py. */
async function toWebp(file, maxPixels) {
  const image = await createImageBitmap(file).catch(() => { throw new Error('bad_image'); });
  const scale = Math.min(1, maxPixels / Math.max(image.width, image.height));
  const canvas = h('canvas', { width: Math.round(image.width * scale), height: Math.round(image.height * scale) });
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
  const webp = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.82));
  if (webp?.type !== 'image/webp') throw new Error('webp_unsupported');
  return webp;
}

const pickFile = (accept) => new Promise((resolve) => {
  const input = h('input', { type: 'file', accept, onchange: () => resolve(input.files[0]), oncancel: () => resolve() });
  input.click();
});

export async function showCdn(box) {
  const [manifest, items, bookNames] = await Promise.all([
    fetchPublished('media_manifest.json'), loadItems(), loadBookNames(),
  ]);
  const { files } = manifest;
  const uses = new Map();
  for (const [section, list] of Object.entries(items)) {
    for (const item of list) {
      for (const { asset } of item.media) uses.set(asset, [...(uses.get(asset) ?? []), { section, id: item.id }]);
    }
  }

  function mediaCard(item, { asset, label, cover }, redraw) {
    const published = files[asset];
    const isVideo = asset.endsWith('.mp4');
    const others = uses.get(asset).filter((use) => use.id !== item.id);
    const shared = others.length
      ? `Também usada em: ${others.slice(0, 3).map((use) => `${usedAs[use.section]} ${use.id}`).join(', ')}`
        + (others.length > 3 ? ` e mais ${others.length - 3}` : '')
      : null;

    const publish = action(published ? 'Trocar' : 'Enviar', async () => {
      const file = await pickFile(isVideo ? 'video/mp4' : 'image/*');
      if (!file) return;
      if (isVideo && file.type !== 'video/mp4') throw new Error('mp4_only');
      const isPortrait = uses.get(asset).some((use) => use.section === 'portraits');
      const media = isVideo ? file : await toWebp(file, isPortrait ? 256 : 1080);
      const question = `${published ? 'Trocar' : 'Publicar'} "${label}" de ${item.id} (${size(media.size)}) para todos os usuários?`;
      if (!confirm(shared ? `${question}\n\n${shared}.` : question)) return;
      files[asset] = await cdnApi('POST', { asset }, media);
      toast('Publicado. Os apps recebem em até 5 minutos, ao abrir ou voltar para o app.');
      redraw();
    });
    const withdraw = published && action('Retirar', async () => {
      const question = `Retirar "${label}" de ${item.id} do app? No lugar aparece o cartão sem imagem.`;
      if (!confirm(shared ? `${question}\n\n${shared}.` : question)) return;
      await cdnApi('DELETE', { asset });
      delete files[asset];
      toast('Retirado do app. O arquivo continua no CDN, em Arquivos.');
      redraw();
    }, { className: 'danger' });

    const url = published && `${CDN}/${published.path}`;
    const preview = !published ? h('div', { className: 'missing' }, 'Faltando')
      : isVideo ? h('video', { src: url, controls: true, preload: 'none', poster: files[cover] ? `${CDN}/${files[cover].path}` : '' })
        : h('img', { src: url, loading: 'lazy', alt: label });
    return h('figure', {}, preview,
      h('figcaption', {}, h('strong', {}, label),
        published && h('div', { className: 'muted' }, size(published.bytes)),
        shared && h('div', { className: 'muted' }, shared)),
      h('div', { className: 'actions' }, publish, withdraw || null));
  }

  function itemCard(item) {
    const media = h('div', { className: 'media' });
    // An image can be in the item twice, so the whole item is drawn again.
    const redraw = () => media.replaceChildren(...item.media.map((one) => mediaCard(item, one, redraw)));
    redraw();
    return h('article', { className: 'card' },
      h('h3', {}, item.title), h('p', { className: 'muted' }, `${item.ref} · ${item.id}`), media);
  }

  const content = h('div');
  function showSection(section) {
    for (const tab of tabs.children) tab.ariaPressed = String(tab.dataset.id === section);
    if (section === 'files') {
      showFiles(content);
      return;
    }
    const all = items[section];
    const bookOf = (item) => item.era?.split('_')[0];
    const books = Object.fromEntries([...new Set(all.map(bookOf))].filter(Boolean).map((id) => [id, bookNames[id] ?? id]));
    const media = [...new Set(all.flatMap((item) => item.media.map((one) => one.asset)))];
    const published = media.filter((asset) => files[asset]);
    const list = h('div');
    const count = h('p', { className: 'muted' });
    const refresh = () => {
      const words = search.value.trim().toLowerCase();
      const shown = all.filter((item) =>
        (!book.value || bookOf(item) === book.value)
        && (!status.value || item.media.some((one) => Boolean(files[one.asset]) === (status.value === 'published')))
        && `${item.title} ${item.ref} ${item.id}`.toLowerCase().includes(words));
      count.textContent = `${number(shown.length)} de ${number(all.length)}`;
      const cards = pages(shown, itemCard, 12);
      // Most stories and portraits have a single image.
      if (section === 'stories' || section === 'portraits') cards.className = 'grid';
      list.replaceChildren(cards);
    };
    const book = select({ '': 'Todos', ...books }, refresh);
    const status = select({ published: 'Com mídia publicada', missing: 'Com mídia faltando', '': 'Todas' }, refresh);
    const search = h('input', { type: 'search', onchange: refresh });
    content.replaceChildren(
      h('p', { className: 'muted' },
        `${number(published.length)} de ${number(media.length)} mídias publicadas · `
        + size(published.reduce((total, asset) => total + files[asset].bytes, 0))),
      section === 'reels' ? h('p', { className: 'muted' }, 'Os vídeos vão como estão: envie MP4 já em 720p. As capas são otimizadas aqui.') : '',
      h('div', { className: 'row' },
        section === 'portraits' ? '' : field('Livro', book), field('Situação', status), field('Buscar', search)),
      count, list);
    refresh();
  }

  const tabs = h('nav', { className: 'sections', ariaLabel: 'Seções do CDN' },
    Object.entries({ ...sections, files: 'Arquivos' }).map(([id, label]) => {
      const tab = h('button', { type: 'button', onclick: () => showSection(id) }, label);
      tab.dataset.id = id;
      return tab;
    }));
  box.replaceChildren(cdnPlan(), h('h2', {}, 'Mídias'), tabs, content);
  showSection('posts');
}
