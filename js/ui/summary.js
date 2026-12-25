import { tally } from '../core/index.js';
import { h, select } from './dom.js';

export function summaryView(app) {
  const years = [...new Set(Object.keys(app.state.months).map((m) => m.slice(0, 4)).concat(app.month.slice(0, 4)))].sort();
  const year = app.ui.year ?? app.month.slice(0, 4);
  const key = app.ui.sort ?? 'name';
  const rows = tally(app.state, Number(year));
  if (key !== 'name') rows.sort((a, b) => b[key] - a[key]);
  const max = Math.max(1, ...rows.map((r) => r.sat + r.sunHol));
  const cols = [['name', 'Bác sỹ'], ['total', 'Tổng buổi'], ['sat', 'Thứ Bảy'], ['sunHol', 'CN và lễ'], ['bv', 'Cọc 1 BV']];
  return h('section', null,
    h('div', { class: 'toolbar' }, h('h2', null, 'Cộng dồn năm'),
      select(years.map((y) => [y, y]), year, (v) => { app.ui.year = v; app.render(); }, { 'aria-label': 'Năm' })),
    h('p', { class: 'muted' }, 'Tự cộng từ lịch các tháng đã xếp. Bấm tên cột để sắp xếp.'),
    h('div', { class: 'table-wrap' }, h('table', { class: 'plain numbers' },
      h('thead', null, h('tr', null, cols.map(([k, label]) => h('th', { 'aria-sort': key === k ? 'descending' : null },
        h('button', { class: 'link', onClick: () => { app.ui.sort = k; app.render(); } }, label))),
        h('th', null, 'Cuối tuần và lễ'))),
      h('tbody', null, rows.map((r) => h('tr', null, cols.map(([k]) => h('td', null, r[k])),
        h('td', { class: 'bar' }, h('span', { style: `width:${((r.sat + r.sunHol) / max) * 100}%` })))))) ));
}
