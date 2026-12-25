// Thống kê buổi trực: tháng đang chọn và cộng dồn cả năm.
import { tally } from '../core/index.js';
import { h, monthLabel } from './dom.js';

const zero = { total: 0, sat: 0, sunHol: 0, bv: 0 };

export function summaryView(app) {
  const year = Number(app.month.slice(0, 4));
  const m = app.state.months[app.month];
  const inMonth = new Map(tally({ doctors: app.state.doctors, months: m ? { [app.month]: m } : {} }, year).map((r) => [r.name, r]));
  const rows = tally(app.state, year).map((y) => ({ name: y.name, m: inMonth.get(y.name) ?? zero, y }));
  const key = app.ui.sort ?? 'name';
  const get = { total: (r) => r.m.total, weekend: (r) => r.m.sat + r.m.sunHol, year: (r) => r.y.total, yearWeekend: (r) => r.y.sat + r.y.sunHol };
  if (get[key]) rows.sort((a, b) => get[key](b) - get[key](a));
  const max = Math.max(1, ...rows.map((r) => r.m.total));
  const head = (k, label) => h('th', { 'aria-sort': key === k ? 'descending' : null },
    h('button', { class: 'link', onClick: () => { app.ui.sort = k; app.render(); } }, label));
  const bar = (r) => {
    const part = (n, cls) => n > 0 && h('i', { class: cls, style: `width:${(n / max) * 100}%` });
    return h('span', { class: 'stack', title: `Ngày thường ${r.total - r.sat - r.sunHol}, thứ Bảy ${r.sat}, CN và lễ ${r.sunHol}` },
      part(r.total - r.sat - r.sunHol, 'wk'), part(r.sat, 'sa'), part(r.sunHol, 'su'));
  };
  const showDoctor = (name) => { app.ui.focus = name; app.ui.layout = 'calendar'; location.hash = 'lich'; };

  return h('section', null,
    h('h2', null, `Buổi trực ${monthLabel(app.month).toLowerCase()} và cả năm ${year}`),
    h('p', { class: 'muted' }, 'Tính cọc 1, cọc 2, Hoàng Mai và cọc 1 BV. Bấm tên bác sỹ để xem ngày trực, bấm tên cột để sắp xếp.'),
    h('p', { class: 'legend' }, [['wk', 'Ngày thường'], ['sa', 'Thứ Bảy'], ['su', 'CN và lễ']].map(([c, t]) => h('span', null, h('i', { class: c }), t))),
    h('div', { class: 'table-wrap' }, h('table', { class: 'plain numbers' },
      h('thead', null, h('tr', null, head('name', 'Bác sỹ'), head('total', 'Tháng này'), head('weekend', 'T7, CN, lễ'),
        h('th', null, 'Cọc 1 BV'), h('th', null, ''), head('year', 'Cả năm'), head('yearWeekend', 'T7, CN, lễ cả năm'))),
      h('tbody', null, rows.map((r) => h('tr', null,
        h('td', null, h('button', { class: 'link', onClick: () => showDoctor(r.name) }, r.name)),
        h('td', null, r.m.total), h('td', null, r.m.sat + r.m.sunHol), h('td', null, r.m.bv),
        h('td', { class: 'bar' }, bar(r.m)),
        h('td', null, r.y.total), h('td', null, r.y.sat + r.y.sunHol)))))));
}
