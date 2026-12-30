// The pieces the pages with numbers are made of.
import { field, friendlyError, h, number } from './core.js';

export const tile = (label, value, detail) => h('div', { className: 'card tile' },
  h('span', { className: 'muted' }, label), h('strong', {}, typeof value === 'number' ? number(value) : value), detail && h('small', {}, detail));

export const day = (value) => value.split('-').reverse().join('/');

/** One bar per day; pointing at one tells its value, and the table below has them all. */
export function dailyChart(label, days, key, format = number) {
  const peak = Math.max(...days.map((entry) => entry[key])) || 1;
  const summary = `Maior dia: ${format(Math.max(...days.map((entry) => entry[key])))}`;
  const readout = h('p', { className: 'muted' }, summary);
  return h('div', { className: 'card chart' }, h('h3', {}, label), readout,
    h('div', { className: 'bars', ariaHidden: 'true', onmouseleave: () => (readout.textContent = summary) },
      days.map((entry) => h('div', {
        onmouseenter: () => (readout.textContent = `${day(entry.day)}: ${format(entry[key])}`),
      }, h('i', { style: `height: ${(entry[key] / peak) * 100}%` })))),
    h('div', { className: 'ends muted' }, h('span', {}, day(days[0].day)), h('span', {}, day(days.at(-1).day))));
}

export const table = (titles, rows) => h('div', { className: 'scroll' }, h('table', {},
  h('thead', {}, h('tr', {}, titles.map((text) => h('th', { scope: 'col' }, text)))),
  h('tbody', {}, rows.map((cells) => h('tr', {}, cells.map((cell) => h('td', {}, cell)))))));

/** The choice of period, and under it what `load` gives for that many days. */
export function periodReport(load) {
  const content = h('div', { className: 'area' });
  const select = h('select', {}, [[7, '7 dias'], [30, '30 dias'], [90, '90 dias'], [365, '1 ano']]
    .map(([days, label]) => h('option', { value: days, selected: days === 30 }, label)));
  const show = async () => {
    const requested = select.value;
    const report = await load(Number(requested));
    // Someone may have picked another period while this one was loading.
    if (select.value === requested) content.replaceChildren(...report);
  };
  select.onchange = () => show().catch((error) => {
    console.error(error);
    content.replaceChildren(h('p', { className: 'error' }, friendlyError(error)));
  });
  return { period: field('Período', select), content, show };
}
