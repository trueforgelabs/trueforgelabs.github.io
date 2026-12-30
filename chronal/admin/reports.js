import { action, appLink, CDN, date, db, field, h, loadBookNames, number, pages, select, toast, unwrap } from './core.js';

// Same keys and labels as `imageProblems` in lib/models/image_report.dart.
const problems = {
  historical: 'Inconsistência histórica',
  biblical_text: 'Diverge do texto bíblico',
  context: 'Não combina com o contexto',
  age: 'Idade errada',
  clothing: 'Vestimenta',
  appearance: 'Diferente do retrato do personagem',
  characters: 'Personagem faltando, sobrando ou trocado',
  scenery: 'Cenário ou arquitetura',
  objects: 'Objeto ou animal fora de época',
  continuity: 'Não segue as outras imagens',
  anatomy: 'Corpo, rosto ou mãos com defeito',
  visual_defect: 'Defeito visual ou texto na imagem',
  sensitive: 'Conteúdo inadequado',
  other: 'Outro',
};
const statuses = { open: 'Aberta', fixed: 'Corrigida', dismissed: 'Descartada' };
const types = { post: 'Postagem', story: 'Story', reel: 'Cena', character: 'Retrato' };
const columns = 'id, image_asset, image_url, content_type, content_id, slide_index, categories, note, expected, '
  + 'marks, status, resolution, created_at';

async function fetchReports() {
  const pageSize = 1000; // The most the API returns at once.
  const reports = [];
  while (true) {
    const rows = await unwrap(db.from('image_reports').select(columns)
      .order('created_at', { ascending: false }).order('id')
      .range(reports.length, reports.length + pageSize - 1));
    reports.push(...rows);
    if (rows.length < pageSize) return reports;
  }
}

const bookOf = (report) => report.content_id.match(/^(?:post|st|reel)-(\d?[a-z]+)\d+-/)?.[1] ?? 'outros';

function picture(report) {
  if (!report.image_url?.startsWith(`${CDN}/`)) return h('p', { className: 'muted' }, 'Sem imagem publicada.');
  if (report.image_asset.endsWith('.mp4')) {
    return h('div', { className: 'marked' }, h('video', { src: report.image_url, controls: true, preload: 'metadata' }));
  }
  return h('div', { className: 'marked' },
    h('img', { src: report.image_url, loading: 'lazy', alt: 'Imagem relatada' }),
    report.marks.map(({ x, y }) => {
      const mark = h('span', { className: 'mark' });
      mark.style.left = `${x * 100}%`;
      mark.style.top = `${y * 100}%`;
      return mark;
    }));
}

function card(report) {
  const status = select(statuses);
  status.value = report.status;
  const tag = h('span', { className: 'tag' }, statuses[report.status]);
  const note = h('textarea', { value: report.note });
  const expected = h('textarea', { value: report.expected });
  const resolution = h('textarea', { value: report.resolution });
  const checks = Object.entries(problems).map(([value, label]) => {
    const box = h('input', { type: 'checkbox', value, checked: report.categories.includes(value) });
    return h('label', { className: 'check' }, box, label);
  });

  const save = action('Salvar', async () => {
    const categories = checks.map((label) => label.firstChild).filter((box) => box.checked).map((box) => box.value);
    if (!categories.length) return toast('Marque pelo menos um problema.');
    const changes = {
      categories,
      note: note.value.trim(),
      expected: expected.value.trim(),
      status: status.value,
      resolution: resolution.value.trim(),
    };
    // Without permission the update changes no row and gives no error.
    const saved = await unwrap(db.from('image_reports').update(changes).eq('id', report.id).select('id'));
    if (!saved.length) throw new Error('not_admin');
    Object.assign(report, changes);
    tag.textContent = statuses[report.status];
    toast('Auditoria salva.');
  }, { className: 'primary' });

  const slide = report.slide_index == null ? '' : ` · imagem ${report.slide_index + 1}`;
  return h('article', { className: 'card report' },
    picture(report),
    h('div', { className: 'stack' },
      h('h3', {}, `${types[report.content_type]} · ${report.content_id}${slide}`),
      h('div', {}, tag, ` ${date(report.created_at)} `,
        report.content_type === 'character' ? null : appLink(report.content_type, report.content_id)),
      field('O que está errado', note),
      field('Como deveria ser', expected),
      h('details', {}, h('summary', {}, 'Tipos de problema'), h('div', { className: 'checks' }, checks)),
      field('Resolução', resolution),
      h('div', { className: 'row' }, field('Situação', status), save)));
}

export async function showReports(box) {
  const [reports, bookNames] = await Promise.all([fetchReports(), loadBookNames()]);
  const books = Object.fromEntries([...new Set(reports.map(bookOf))].map((id) => [id, bookNames[id] ?? 'Outros']));
  const list = h('div');
  const count = h('p', { className: 'muted' });

  const refresh = () => {
    const words = search.value.trim().toLowerCase();
    const shown = reports.filter((report) =>
      (!status.value || report.status === status.value)
      && (!type.value || report.content_type === type.value)
      && (!book.value || bookOf(report) === book.value)
      && `${report.content_id} ${report.note} ${report.expected}`.toLowerCase().includes(words));
    count.textContent = `${number(shown.length)} de ${number(reports.length)} auditorias`;
    list.replaceChildren(pages(shown, card));
  };
  const status = select({ open: 'Abertas', fixed: 'Corrigidas', dismissed: 'Descartadas', '': 'Todas' }, refresh);
  const type = select({ '': 'Todos', ...types }, refresh);
  const book = select({ '': 'Todos', ...books }, refresh);
  const search = h('input', { type: 'search', onchange: refresh });

  box.replaceChildren(
    h('h2', {}, 'Auditoria de imagens'),
    h('div', { className: 'row' },
      field('Situação', status), field('Tipo', type), field('Livro', book), field('Buscar', search)),
    count, list);
  refresh();
}
