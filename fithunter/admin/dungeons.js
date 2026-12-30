import { action, ask, db, field, friendlyError, h, number, ranks, rankStyle, title, toast, unwrap } from './core.js';

const bucket = db.storage.from('dungeons');
// What each metric accepts, as admin_save_dungeon checks it.
const metrics = {
  steps: { label: 'Passos', text: 'Passos (Caminhada)', max: 200000, step: 1 },
  distance: { label: 'Distância (km)', text: 'Distância (km)', max: 500, step: 0.1 },
  calories: { label: 'Calorias ativas', text: 'Calorias (Ativas)', max: 20000, step: 1 },
  time_limit_minutes: { label: 'Tempo limite (min)', text: 'Tempo (min)', max: 1440, step: 1 },
};
const imageSide = 512;

/** RPGEngine.calculateXpGain: the app pays by effort, there is no field for it. */
const expectedXp = ({ steps = 0, calories = 0, distance = 0 }) =>
  Math.trunc(steps * 0.1) + Math.trunc(calories) + Math.trunc(distance * 50);

/** The dungeon as the app shows it, in lib/features/quests/pages/gates_page.dart. */
const gateCard = (dungeon, image, button) =>
  h('article', { className: `gate${dungeon.is_draft ? ' draft' : ''}`, style: rankStyle(dungeon.required_rank) },
    h('div', { className: 'gate-text' },
      dungeon.is_draft && h('span', { className: 'tag' }, 'Rascunho'),
      h('h2', {}, dungeon.names.pt || 'Nome do portal'),
      dungeon.boss_name && h('p', {}, `Chefe: ${dungeon.boss_name}`),
      h('p', { className: 'rank' }, `Rank ${dungeon.required_rank}`),
      h('h3', {}, 'Desafios'),
      h('ul', {}, Object.keys(metrics).filter((metric) => dungeon.challenges[metric])
        .map((metric) => h('li', {}, `${number(dungeon.challenges[metric])} ${metrics[metric].text}`))),
      h('p', { className: 'reward' }, 'Recompensa: ', h('b', {}, `+${number(expectedXp(dungeon.challenges))} XP`))),
    h('div', { className: 'gate-side' },
      h('div', { className: 'orb' }, image
        ? h('img', { src: image, alt: '', loading: 'lazy' })
        : h('span', {}, (dungeon.names.en || '?')[0].toUpperCase())),
      button));

const imageUrl = (dungeon) => dungeon.image_url && bucket.getPublicUrl(dungeon.image_url).data.publicUrl;

export async function showDungeons(box) {
  const [dungeons, items] = await Promise.all([
    unwrap(db.rpc('admin_list_dungeons')),
    unwrap(db.from('items').select('id, name, icon, rank').order('name')),
  ]);
  const drafts = dungeons.filter((dungeon) => dungeon.is_draft).length;
  const edit = (dungeon) => showEditor(box, dungeon, items);
  box.replaceChildren(
    title('Portais', `${dungeons.length - drafts} abertos no app · ${drafts} em rascunho`,
      h('button', { type: 'button', className: 'primary', onclick: () => edit() }, 'Novo portal')),
    h('div', { className: 'gates' }, dungeons.map((dungeon) => gateCard(dungeon, imageUrl(dungeon),
      h('button', {
        type: 'button', className: 'enter', onclick: () => edit(dungeon), ariaLabel: `Editar ${dungeon.names.pt}`,
      }, 'Editar')))));
}

function showEditor(box, saved, items) {
  // A new dungeon starts as an empty draft.
  const dungeon = saved ?? { is_draft: true, required_rank: 'E', reward_gold: 100, names: {}, challenges: {} };
  let id = saved?.id;
  let chosenImage; // { blob, url } waiting to be uploaded

  const text = (value, props) => h('input', { value: value ?? '', maxLength: 60, ...props });
  const inputs = {
    pt: text(dungeon.names.pt, { required: true }),
    en: text(dungeon.names.en, { required: true }),
    boss: text(dungeon.boss_name),
    icon: text(dungeon.icon, { maxLength: 8, placeholder: '⚔️' }),
    gold: h('input', { type: 'number', min: 0, max: 100000, required: true, value: dungeon.reward_gold }),
    item: h('select', {}, h('option', { value: '' }, 'Nenhum'),
      items.map((item) => h('option', { value: item.id }, `${item.icon} ${item.name} (rank ${item.rank})`))),
    image: h('input', { type: 'file', accept: 'image/*' }),
  };
  inputs.item.value = dungeon.reward_item_id ?? '';
  const rankInputs = ranks.map((rank) =>
    h('input', { type: 'radio', name: 'rank', value: rank, checked: rank === dungeon.required_rank }));
  const targets = Object.fromEntries(Object.entries(metrics).map(([metric, { max, step }]) => [metric, h('input', {
    type: 'number', min: step, max, step, value: dungeon.challenges[metric] ?? '',
    // The kinds of challenge are fixed after the launch; see admin_save_dungeon.
    disabled: !dungeon.is_draft && !dungeon.challenges[metric],
    required: !dungeon.is_draft && Boolean(dungeon.challenges[metric]),
  })]));

  const values = () => ({
    is_draft: dungeon.is_draft,
    names: { pt: inputs.pt.value.trim(), en: inputs.en.value.trim() },
    boss_name: inputs.boss.value.trim(),
    icon: inputs.icon.value.trim(),
    required_rank: rankInputs.find((input) => input.checked).value,
    reward_gold: inputs.gold.valueAsNumber,
    reward_item_id: inputs.item.value || null,
    image_url: dungeon.image_url ?? null,
    challenges: Object.fromEntries(Object.entries(targets)
      .filter(([, input]) => input.value !== '').map(([metric, input]) => [metric, input.valueAsNumber])),
  });

  const preview = h('div');
  const updatePreview = () => preview.replaceChildren(gateCard(values(), chosenImage?.url ?? imageUrl(dungeon),
    h('span', { className: 'enter', ariaHidden: 'true' }, 'Entrar')));

  inputs.image.onchange = async () => {
    const [file] = inputs.image.files;
    if (!file) return;
    try {
      const blob = await squareWebp(file);
      chosenImage = { blob, url: URL.createObjectURL(blob) };
      updatePreview();
    } catch (error) {
      inputs.image.value = '';
      toast(friendlyError(error));
    }
  };

  async function save(launch) {
    if (!form.reportValidity()) return;
    const isOpening = dungeon.is_draft && launch;
    const data = values();
    if (isOpening && !(await ask(`Lançar ${data.names.pt}?`, [
      'O portal aparece na hora para todos os caçadores, inclusive em quem já tem o app aberto.',
      'Depois de lançado ele não volta a ser rascunho, e só os valores dos desafios podem mudar.',
    ], { confirm: 'Lançar portal' }))) return;

    if (chosenImage) {
      // A new name every time: the apps keep each image address in cache.
      const slug = data.names.en.toLowerCase().replace(/[^a-z0-9]+/g, '_');
      const { path } = await unwrap(bucket.upload(`${slug}-${Date.now()}.webp`, chosenImage.blob, {
        contentType: 'image/webp', cacheControl: '31536000',
      }));
      dungeon.image_url = data.image_url = path;
      chosenImage = undefined;
    }
    // Kept, so that trying again after a failure does not create a second one.
    id = await unwrap(db.rpc('admin_save_dungeon', { p_id: id ?? null, p_dungeon: data, p_launch: launch }));
    if (isOpening) celebrate(data, imageUrl(dungeon));
    else toast(dungeon.is_draft ? 'Rascunho salvo. Ele ainda não aparece no app.' : 'Portal atualizado no app.');
    await showDungeons(box);
  }

  const form = h('form', { className: 'editor-form stack', oninput: updatePreview },
    h('fieldset', {}, h('legend', {}, 'Identidade'),
      field('Nome em português', inputs.pt),
      field('Nome em inglês', inputs.en),
      h('div', { className: 'pair' },
        field('Chefe (opcional)', inputs.boss, 'O mesmo nos dois idiomas.'),
        field('Emoji', inputs.icon, 'Usado na missão de equipe.')),
      field('Imagem', inputs.image, 'É cortada em um quadrado; o app a mostra em um círculo.')),
    h('fieldset', {}, h('legend', {}, 'Rank'),
      h('div', { className: 'ranks' }, rankInputs.map((input) =>
        h('label', { style: rankStyle(input.value) }, input, h('span', {}, input.value))))),
    h('fieldset', {}, h('legend', {}, 'Desafios'),
      h('p', { className: 'muted' }, dungeon.is_draft
        ? 'Preencha só os que valem para este portal. O XP é calculado pelo app a partir deles.'
        : 'Portal já lançado: os valores podem mudar, os tipos de desafio não.'),
      h('div', { className: 'pair' },
        Object.entries(metrics).map(([metric, { label }]) => field(label, targets[metric])))),
    h('fieldset', {}, h('legend', {}, 'Recompensa'),
      h('div', { className: 'pair' },
        field('Ouro', inputs.gold, 'Dobra para quem conclui com nota A ou S, e triplica com SSS.'),
        field('Item', inputs.item))),
    h('div', { className: 'row end' },
      action('Cancelar', () => showDungeons(box)),
      dungeon.is_draft
        ? [action('Salvar rascunho', () => save(false)), action('Lançar portal', () => save(true), { className: 'primary' })]
        : action('Salvar no app', () => save(false), { className: 'primary' })));
  form.onsubmit = (event) => event.preventDefault();

  updatePreview();
  box.replaceChildren(
    title(saved ? 'Editar portal' : 'Novo portal', dungeon.is_draft
      ? 'Só aparece no app depois de lançado.' : 'As mudanças valem na hora para todos os caçadores.'),
    h('div', { className: 'editor' }, form, h('aside', {}, h('p', { className: 'system' }, 'No app'), preview)));
  scrollTo(0, 0);
}

/** The center of the picture as a square WebP, the only format the bucket takes. */
async function squareWebp(file) {
  const picture = await createImageBitmap(file).catch(() => {
    throw new Error('bad_image');
  });
  const side = Math.min(picture.width, picture.height);
  const canvas = h('canvas', { width: imageSide, height: imageSide });
  canvas.getContext('2d').drawImage(picture,
    (picture.width - side) / 2, (picture.height - side) / 2, side, side, 0, 0, imageSide, imageSide);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.85));
  if (blob?.type !== 'image/webp') throw new Error('webp_unsupported');
  return blob;
}

/** The moment of the launch, for the person who worked on it. */
function celebrate(dungeon, image) {
  const overlay = h('dialog', { className: 'launch', style: rankStyle(dungeon.required_rank), ariaLabel: 'Portal aberto' },
    h('div', { className: 'orb' }, h('img', { src: image, alt: '' })),
    h('h1', {}, 'Portal aberto'),
    h('p', {}, dungeon.names.pt),
    h('button', { type: 'button', className: 'enter', onclick: () => overlay.close() }, 'Continuar'));
  overlay.onclose = () => overlay.remove();
  document.body.append(overlay);
  overlay.showModal();
}
