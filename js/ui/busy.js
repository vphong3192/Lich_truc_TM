// Ai đang bận: mỗi bác sỹ một hàng, mỗi ngày một cột.
import { h, short, weekdayNo, monthLabel, LEAVE_TYPES } from './dom.js';
import { allLeaves, peekMonth } from './month.js';

export function busyView(app) {
  const m = peekMonth(app.state, app.month);
  const dates = [...new Set(m.slots.map((s) => s.date))];
  const first = dates[0], last = dates.at(-1);
  const list = allLeaves(app.state).filter((l) => l.from <= last && (l.to || l.from) >= first)
    .sort((a, b) => a.from.localeCompare(b.from) || a.name.localeCompare(b.name, 'vi'));
  if (!list.length) return h('section', null, h('p', null, `${monthLabel(app.month)} chưa có ai báo công tác hay nghỉ.`));
  const names = [...new Set(list.map((l) => l.name))];
  const today = new Date().toLocaleDateString('sv-SE');
  const dayClass = (d) => [weekdayNo(d) === 0 ? 'sunday' : weekdayNo(d) === 6 ? 'saturday' : '', d === today ? 'today' : ''].join(' ').trim();
  return [
    h('section', null,
      h('h2', null, `Ai đang bận (${names.length} người)`),
      h('p', { class: 'legend' }, Object.entries(LEAVE_TYPES).filter(([k]) => list.some((l) => l.type === k))
        .map(([k, label]) => h('span', null, h('i', { class: 'away ' + k }), label))),
      h('div', { class: 'table-wrap' }, h('table', { class: 'gantt' },
        h('thead', null, h('tr', null, h('th', null, 'Bác sỹ'), dates.map((d) => h('th', { class: dayClass(d) }, Number(d.slice(8)))))),
        h('tbody', null, names.map((n) => h('tr', null, h('th', { scope: 'row' }, n), dates.map((d) => {
          const l = list.find((x) => x.name === n && x.from <= d && d <= (x.to || x.from));
          return h('td', { class: dayClass(d) }, l && h('i', { class: 'away ' + l.type,
            title: `${LEAVE_TYPES[l.type] ?? l.type} ${short(l.from)}–${short(l.to || l.from)}${l.note ? ': ' + l.note : ''}` }));
        }))))))),
    h('section', null,
      h('h2', null, 'Chi tiết'),
      h('div', { class: 'table-wrap' }, h('table', { class: 'plain' },
        h('thead', null, h('tr', null, ['Bác sỹ', 'Ngày', 'Việc', 'Ghi chú'].map((t) => h('th', null, t)))),
        h('tbody', null, list.map((l) => h('tr', null, h('td', null, l.name),
          h('td', null, l.from === (l.to || l.from) ? short(l.from) : `${short(l.from)}–${short(l.to)}`),
          h('td', null, LEAVE_TYPES[l.type] ?? l.type), h('td', null, [l.urgent && 'Việc gấp, được đồng ý hoãn', l.note].filter(Boolean).join('. ')))))))),
  ];
}
