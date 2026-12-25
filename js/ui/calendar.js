// Lịch tháng dạng ô: mỗi ngày một ô, bấm vào để xem đủ các vị trí.
import { splitNames, COLS } from '../core/index.js';
import { h, short, weekdayName, weekdayNo, COL_LABEL, LEAVE_TYPES } from './dom.js';
import { leavesOn } from './month.js';
import { commentsOn, commentText } from './notes.js';
import { openCell, marksOf } from './editor.js';

const SHORT = { bv: 'BV', c1: 'C1', c2: 'C2', hm: 'HM', tee: 'SA' };
const SHIFT = { D: 'Ngày', N: 'Đêm' };
const byDate = (m) => {
  const days = new Map();
  for (const s of m.slots) (days.get(s.date) ?? days.set(s.date, []).get(s.date)).push(s);
  return days;
};

// Mỗi vị trí là một ô; khi được sửa thì bấm vào để đổi người, kể cả ô đang trống.
function lines(app, slot, marks) {
  const focus = app.ui.focus;
  const can = app.canAssign();
  return Object.keys(SHORT)
    .filter((c) => (c === 'bv' ? slot.bv && slot.bv !== slot.c1 : slot[c] || can))
    .map((c) => {
      const mark = marks.get(slot.id + '|' + c);
      const open = app.ui.cell?.slotId === slot.id && app.ui.cell.col === c;
      const cls = ['line', focus && slot[c] === focus && 'hit', mark?.level, open && 'open'].filter(Boolean).join(' ');
      const text = [h('b', null, SHORT[c]), ' ', slot[c] || '–'];
      if (!can) return h('span', { class: cls, title: mark?.messages.join('\n') }, text);
      return h('button', { class: cls, title: mark?.messages.join('\n'),
        'aria-label': `${COL_LABEL[c]} ${short(slot.date)}: ${slot[c] || 'trống'}`,
        onClick: (e) => { e.stopPropagation(); openCell(app, slot.id, c); } }, text);
    });
}

export function calendar(app, m, problems) {
  const focus = app.ui.focus;
  const marks = marksOf(problems);
  const today = new Date().toLocaleDateString('sv-SE');
  const days = [...byDate(m)];
  const lead = (weekdayNo(days[0][0]) + 6) % 7; // tuần bắt đầu từ thứ Hai
  return h('div', { class: 'calendar' },
    ['Hai', 'Ba', 'Tư', 'Năm', 'Sáu', 'Bảy', 'CN'].map((d) => h('div', { class: 'cal-head' }, d)),
    Array.from({ length: lead }, () => h('div', { class: 'cal-pad' })),
    days.map(([date, slots]) => {
      const mine = focus && slots.some((s) => COLS.some((c) => splitNames(s[c]).includes(focus)));
      const off = slots[0].holiday || weekdayNo(date) === 0;
      const cls = ['day', off ? 'sunday' : weekdayNo(date) === 6 ? 'saturday' : '',
        focus ? (mine ? 'mine' : 'dim') : '', date === today ? 'today' : '',
        app.ui.day === date ? 'open' : ''].filter(Boolean).join(' ');
      const openDay = () => { app.ui.day = date; app.ui.cell = null; app.render(); };
      return h('div', { class: cls, onClick: openDay },
      h('button', { class: 'date', 'aria-label': `Xem lịch ${weekdayName(date)} ${short(date)}` }, h('strong', null, Number(date.slice(8))),
        h('span', { class: 'mobile-only' }, ' ' + weekdayName(date)),
        commentsOn(app.state, date).length > 0 && h('span', { class: 'flag', title: commentsOn(app.state, date).map(commentText).join('\n') }, 'ghi chú')),
      slots.map((s) => h('span', { class: 'shift' }, s.shift && h('em', null, SHIFT[s.shift]), lines(app, s, marks))));
    }));
}

export function dayPanel(app, m) {
  const date = app.ui.day;
  const slots = date && m.slots.filter((s) => s.date === date);
  if (!slots?.length) return null;
  const away = leavesOn(app.state, date);
  return h('aside', { class: 'drawer', 'aria-label': 'Lịch trong ngày' },
    h('div', { class: 'drawer-head' }, h('h2', null, `${weekdayName(date)} ${short(date)}`),
      h('button', { 'aria-label': 'Đóng', onClick: () => { app.ui.day = null; app.render(); } }, '×')),
    slots.map((s) => [s.shift && h('h3', null, SHIFT[s.shift]),
      h('dl', null, COLS.map((c) => [h('dt', null, COL_LABEL[c]), h('dd', null, app.canAssign()
        ? h('button', { class: 'pick', 'aria-label': `Đổi ${COL_LABEL[c]}`, onClick: () => openCell(app, s.id, c) }, s[c] || '–')
        : s[c] || '–')]))]),
    commentsOn(app.state, date).length > 0 && [h('h3', null, 'Ghi chú chờ xử lý'),
      h('ul', null, commentsOn(app.state, date).map((c) => h('li', null, commentText(c))))],
    h('h3', null, 'Đang bận'),
    away.length ? h('ul', null, away.map((l) => h('li', null, `${l.name}: ${LEAVE_TYPES[l.type] ?? l.type}${l.note ? ', ' + l.note : ''}`)))
      : h('p', { class: 'muted' }, 'Không ai báo công tác hay nghỉ.'));
}
