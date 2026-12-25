// Thống kê buổi trực và hồ sơ từng bác sỹ.
import { h, short, weekdayName, monthLabel, select, COL_LABEL, LEAVE_TYPES, STATUS } from './dom.js';
import { monthsIn, figuresFor, groups } from './figures.js';

const SHIFT = { D: ' (ngày)', N: ' (đêm)' };
const num = (x) => x.toLocaleString('vi-VN', { maximumFractionDigits: 1 });
const when = (s) => `${weekdayName(s.date)} ${short(s.date)}${SHIFT[s.shift] ?? ''}`;
const span = (a, b) => (a === (b || a) ? short(a) : `${short(a)}–${short(b)}`);

const scope = (months) => months.map((m) => `${Number(m.month.slice(5))}/${m.month.slice(0, 4)}${m.status === 'final' ? '' : ` (${(STATUS[m.status] ?? 'dự kiến').toLowerCase()})`}`).join(', ');

function controls(app, period) {
  return [
    h('span', { class: 'tabs', role: 'group', 'aria-label': 'Khoảng thời gian' },
      [['month', monthLabel(app.month)], ['year', 'Từ đầu năm']].map(([id, label]) =>
        h('button', { 'aria-pressed': String(period === id), onClick: () => { app.ui.period = id; app.render(); } }, label))),
    h('span', { class: 'spacer' }),
    h('button', { onClick: () => window.print() }, 'In / lưu PDF'),
  ];
}

function groupTable(app, g, settings) {
  const [lo, hi] = g.weekend.range;
  const within = hi - lo <= settings.weekendSpread;
  const max = Math.max(1, ...g.rows.map((r) => r.total));
  const part = (n, cls) => n > 0 && h('i', { class: cls, style: `width:${(n / max) * 100}%` });
  const diff = (v, avg) => (Math.abs(v - avg) < 0.05 ? '0' : (v > avg ? '+' : '−') + num(Math.abs(v - avg)));
  return h('section', null,
    h('h2', null, g.col === 'other' ? 'Ngoài ba vòng tua' : `Vòng ${COL_LABEL[g.col]} (${g.rows.length} người)`),
    g.col !== 'other' && h('p', null,
      `Trung bình ${num(g.total.avg)} buổi (ít nhất ${g.total.range[0]}, nhiều nhất ${g.total.range[1]}). `,
      `Thứ Bảy, CN và lễ: trung bình ${num(g.weekend.avg)}, từ ${lo} đến ${hi}. `,
      h('span', { class: 'count ' + (within ? 'good' : 'warn') },
        within ? `Chênh ${hi - lo}, trong ngưỡng ${settings.weekendSpread}` : `Chênh ${hi - lo}, vượt ngưỡng ${settings.weekendSpread}`)),
    h('div', { class: 'table-wrap' }, h('table', { class: 'plain numbers' },
      h('thead', null, h('tr', null, ['Bác sỹ', 'Tổng buổi', 'So trung bình', 'Thứ Bảy', 'CN, lễ', '', 'Cuối tuần liền nhau', 'Cách gần nhất (ngày)', 'Cọc 1 BV', 'Tuần can thiệp, nhịp', 'Được cắt', 'Vắng']
        .map((t) => h('th', null, t)))),
      h('tbody', null, g.rows.map((r) => h('tr', null,
        h('td', null, h('button', { class: 'link', onClick: () => { app.ui.who = r.name; app.render(); } }, r.name), r.half && h('small', { class: 'muted' }, ' trực ½')),
        h('td', null, r.total), h('td', null, g.col === 'other' ? '' : diff(r.total, g.total.avg)), h('td', null, r.sat), h('td', null, r.sunHol),
        h('td', { class: 'bar' }, h('span', { class: 'stack' }, part(r.total - r.weekend, 'wk'), part(r.sat, 'sa'), part(r.sunHol, 'su'))),
        h('td', { class: r.run > settings.maxConsecWeekends ? 'over' : null }, r.run),
        h('td', { class: r.gap !== null && r.gap < settings.minGapDays ? 'over' : null }, r.gap ?? '–'),
        h('td', null, r.bv), h('td', null, r.weeks.length || ''), h('td', null, r.cuts.length || ''), h('td', null, r.leaves.length ? r.leaves.map((l) => span(l.from, l.to)).join(', ') : ''))))))) ;
}

function list(title, items, empty) {
  return [h('h3', null, title), items.length ? h('ul', null, items.map((x) => h('li', null, x))) : h('p', { class: 'muted' }, empty)];
}

// Hồ sơ một người: đủ từng buổi và từng lý do, in ra được.
function dossier(app, months, name, period) {
  const r = figuresFor(app.state, months, name);
  const group = groups(app.state, app.month, months).find((g) => g.col !== 'other' && g.rows.some((x) => x.name === name));
  const open = () => { app.ui.focus = name; app.ui.layout = 'calendar'; location.hash = 'lich'; };
  const compare = (label, mine, avg) => h('tr', null, h('td', null, label), h('td', null, mine), h('td', null, avg === undefined ? '–' : num(avg)));
  return [
    h('div', { class: 'toolbar' }, h('button', { onClick: () => { app.ui.who = null; app.render(); } }, '← Cả nhóm'),
      controls(app, period), h('button', { onClick: open }, 'Xem trên lịch')),
    h('section', null,
      h('h2', null, `BS ${name.replace(/^BS\s+/i, '')}`),
      h('p', { class: 'muted' }, `Tính trên lịch: ${scope(months)}.${group ? ` So với vòng ${COL_LABEL[group.col]}.` : ''}`),
      h('table', { class: 'plain numbers compare' },
        h('thead', null, h('tr', null, h('th', null, ''), h('th', null, 'Bác sỹ này'), h('th', null, 'Trung bình vòng'))),
        h('tbody', null, compare('Tổng buổi', r.total, group?.total.avg), compare('Thứ Bảy, CN và lễ', r.weekend, group?.weekend.avg))),
      months.some((m) => !(m.cuts ?? []).length && (m.inputs?.weeks ?? []).length) &&
        h('p', { class: 'note' }, 'Có tháng chưa ghi danh sách cắt buổi, nên mục "Được cắt buổi" của tháng đó có thể thiếu.'),
      r.planned !== null && h('p', null, `Theo xoay tua thuần: ${r.planned} buổi. Thực trực: ${r.total} buổi.`),
      h('h3', null, `Từng buổi trực (${r.total})`),
      h('table', { class: 'plain' }, h('tbody', null, r.duties.map((d) => h('tr', null,
        h('td', null, when(d.slot)), h('td', null, d.positions.map((c) => COL_LABEL[c]).join(' + ')),
        h('td', { class: 'muted' }, d.slot.holiday ? 'Ngày lễ' : ''))))),
      list('Được cắt buổi', r.cuts.map((c) => [c.date && short(c.date), c.reason].filter(Boolean).join(': ')), 'Không.'),
      list('Công tác, nghỉ', r.leaves.map((l) => `${span(l.from, l.to)}: ${LEAVE_TYPES[l.type] ?? l.type}${l.urgent ? ' (việc gấp, được đồng ý hoãn)' : ''}${l.note ? ', ' + l.note : ''}`), 'Không.'),
      list('Trực bù, trực thay', r.debts.map((d) => `${d.count > 0 ? 'Còn nợ' : 'Đã trực thay'} ${Math.abs(d.count)} buổi: ${d.reason}`), 'Không.'),
      list('Buổi đã đổi so với xoay tua', r.swaps.map((c) => `${when(c.slot)}, ${COL_LABEL[c.col]}: xoay tua là ${c.planned}, thực trực ${c.actual || 'trống'}. `
        + (c.reason ? `Lý do${c.noteSlot ? ` (ghi ở buổi ${short(c.noteSlot.date)})` : ''}: ${c.reason}` : 'Chưa ghi lý do.')), 'Không.'),
      r.edits.length ? list('Lịch sử đổi tay', r.edits.map((e) => `${when(e)}, ${COL_LABEL[e.col]}: ${e.from || 'trống'} → ${e.to || 'trống'}. `
        + `${e.reason || 'Chưa ghi lý do'}. Sửa ngày ${new Date(e.at).toLocaleDateString('vi-VN')}${e.by ? `, bởi ${e.by}` : ''}.`), '') : null,
      r.changes.length ? list('Ghi chú đổi trực khác', r.changes.map((c) => `${when(c.slot)}, ${COL_LABEL[c.col]} (${c.holder || 'trống'}): ${c.text}`), '') : null,
      r.weeks.length ? list('Tuần trực can thiệp, cấp cứu nhịp', r.weeks.map((w) => `${COL_LABEL[w.type]} ${span(w.from, w.to)}`), '') : null),
  ];
}

export function summaryView(app) {
  const period = app.ui.period ?? 'month';
  const months = monthsIn(app.state, app.month, period);
  if (!months.length) return [h('div', { class: 'toolbar' }, controls(app, period)), h('p', { class: 'note' }, 'Chưa có lịch nào trong khoảng này.')];
  if (app.ui.who) return dossier(app, months, app.ui.who, period);
  const settings = app.state.settings;
  return [
    h('div', { class: 'toolbar' }, controls(app, period)),
    h('h2', { class: 'print-only' }, 'SỐ LIỆU TRỰC ' + (period === 'month' ? monthLabel(app.month).toUpperCase() : `NĂM ${app.month.slice(0, 4)}`)),
    h('p', null, `Tính trên lịch: ${scope(months)}. So trong cùng vòng tua vì mỗi vòng có số người khác nhau. `,
      'Một buổi gồm cọc 1, cọc 2, Hoàng Mai hoặc cọc 1 BV; siêu âm thực quản, can thiệp và nhịp không tính. Bấm tên để xem từng buổi và lý do.'),
    h('p', { class: 'legend' }, [['wk', 'Ngày thường'], ['sa', 'Thứ Bảy'], ['su', 'CN và lễ']].map(([c, t]) => h('span', null, h('i', { class: c }), t)),
      h('span', null, `Số đỏ: quá quy định (hơn ${settings.maxConsecWeekends} cuối tuần liền nhau, hoặc hai buổi cách dưới ${settings.minGapDays} ngày)`)),
    months.some((m) => !(m.cuts ?? []).length && (m.inputs?.weeks ?? []).length) &&
      h('p', { class: 'note' }, 'Có tháng chưa ghi danh sách cắt buổi (lịch nhập từ file Excel), nên cột "Được cắt" có thể thiếu.'),
    groups(app.state, app.month, months).map((g) => groupTable(app, g, settings)),
  ];
}
