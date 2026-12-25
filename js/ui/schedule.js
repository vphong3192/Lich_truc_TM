import { generate, check, splitNames, COLS } from '../core/index.js';
import { editor, openCell, marksOf, monthProblems, slotTitle, SHIFT } from './editor.js';
import { exportMonth } from '../data/excel.js';
import { h, short, monthLabel, weekdayName, weekdayNo, select, field, COL_LABEL, QUEUES, STATUS } from './dom.js';
import { peekMonth, ensureMonth, isGenerated } from './month.js';
import { calendar, dayPanel } from './calendar.js';
import { pendingComments, commentText } from './notes.js';

function problemsOf(state, m) {
  return isGenerated(m) ? monthProblems(state, m) : [];
}

function generateMonth(app) {
  const current = peekMonth(app.state, app.month);
  if (isGenerated(current) && !confirm('Xếp lại sẽ thay toàn bộ lịch tháng này, kể cả chỗ đã sửa tay. Tiếp tục?')) return;
  app.ui.cell = null;
  // Xếp mất vài giây: hiện thông báo rồi mới chạy để trình duyệt kịp vẽ.
  const busy = h('div', { class: 'busy', role: 'status' }, h('p', null, 'Đang xếp lịch…'));
  document.body.append(busy);
  setTimeout(async () => {
    try {
      await app.update((state) => {
        const m = ensureMonth(state, app.month);
        state.months[app.month] = generate(state, app.month, m.inputs);
      });
    } finally { busy.remove(); }
  }, 50);
}

function setStatus(app, status, reviewNote = '') {
  app.update((state) => Object.assign(ensureMonth(state, app.month), { status, reviewNote }));
}

function toolbar(app, m, problems) {
  const done = isGenerated(m);
  const errors = problems.filter((p) => p.level === 'error').length;
  const btn = (label, onClick, cls) => h('button', { class: cls, onClick }, label);
  const actions = {
    draft: [
      btn(done ? 'Xếp lại' : 'Xếp lịch', () => generateMonth(app), done ? '' : 'primary'),
      done && btn('Gửi duyệt', () => {
        if (errors && !confirm(`Lịch còn ${errors} chỗ trái quy tắc. Vẫn gửi duyệt?`)) return;
        setStatus(app, 'review');
      }, 'primary'),
    ],
    review: [
      btn('Duyệt', () => setStatus(app, 'approved'), 'primary'),
      btn('Trả lại', () => {
        const note = prompt('Cần sửa gì?');
        if (note !== null) setStatus(app, 'draft', note);
      }),
    ],
    approved: [btn('Chốt lịch', () => setStatus(app, 'final'), 'primary'), btn('Mở lại để sửa', () => setStatus(app, 'draft'))],
    final: [btn('Mở lại để sửa', () => confirm('Lịch đã chốt. Mở lại để sửa?') && setStatus(app, 'draft'))],
  }[m.status] ?? [];

  const layout = app.ui.layout ?? 'calendar';
  const tab = (id, label) => h('button', { 'aria-pressed': String(layout === id),
    onClick: () => { app.ui.layout = id; app.ui.cell = app.ui.day = null; app.render(); } }, label);
  return h('div', { class: 'toolbar' },
    done && h('span', { class: 'badge ' + m.status }, STATUS[m.status] ?? m.status),
    h('span', { class: 'tabs', role: 'group', 'aria-label': 'Kiểu xem' }, tab('calendar', 'Lịch'), tab('table', 'Bảng')),
    app.canEdit() && actions,
    h('span', { class: 'spacer' }),
    field('Xem theo bác sỹ', select([['', 'Tất cả'], ...app.state.doctors.map((d) => [d.name, d.name])],
      app.ui.focus ?? '', (v) => { app.ui.focus = v; app.render(); })),
    done && btn('Xuất Excel', async () => {
      try { await exportMonth(app.state, app.month); } catch (e) { app.toast('Không xuất được: ' + e.message, true); }
    }),
    done && btn('In', () => window.print()));
}

// Ô cảnh báo của tháng: bấm để xem gộp mọi cảnh báo, bấm từng dòng để tới đúng ô.
function problemList(app, problems) {
  if (!problems.length) return h('p', { class: 'ok' }, 'Tháng này không có cảnh báo nào.');
  const errors = problems.filter((p) => p.level === 'error');
  const warns = problems.filter((p) => p.level !== 'error');
  return h('details', { class: 'problems', open: app.ui.showProblems,
    onToggle: (e) => { app.ui.showProblems = e.target.open; } },
    h('summary', null, h('strong', null, `Cảnh báo của tháng (${problems.length}) `),
      errors.length ? h('span', { class: 'count error' }, `${errors.length} trái quy tắc`) : null,
      warns.length ? h('span', { class: 'count warn' }, `${warns.length} nên xem`) : null),
    h('ul', null, [...errors, ...warns].map((p) => h('li', { class: p.level },
      p.slotId
        ? h('button', { class: 'link', onClick: () => openCell(app, p.slotId, p.col || 'c1') }, p.message)
        : p.message))));
}

function grid(app, m, problems) {
  const marks = marksOf(problems);
  const focus = app.ui.focus;
  const docs = new Map(app.state.doctors.map((d) => [d.name, d]));
  const cell = (s, col) => {
    const value = s[col] || '';
    const mark = marks.get(s.id + '|' + col);
    const hit = focus && splitNames(value).includes(focus);
    const doc = docs.get(value);
    const extra = col === 'tee' ? doc?.consultant && `${doc.consultant} tham vấn`
      : ['c1', 'c2', 'hm'].includes(col) && doc?.companion && `+ ${doc.companion}`;
    const open = app.ui.cell?.slotId === s.id && app.ui.cell.col === col;
    const note = s.notes?.[col];
    return h('td', { class: col, 'data-label': COL_LABEL[col] },
      h('button', {
        class: ['cell', mark?.level, hit && 'hit', open && 'open', note && 'noted'].filter(Boolean).join(' '),
        title: [...(mark?.messages ?? []), note].filter(Boolean).join('\n') || null,
        'aria-label': `${COL_LABEL[col]} ${slotTitle(s)}: ${value || 'trống'}`,
        onClick: () => openCell(app, s.id, col),
      }, value || '–', extra ? h('small', null, ' ' + extra) : null));
  };
  return h('div', { class: 'table-wrap' }, h('table', { class: 'schedule' },
    h('thead', null, h('tr', null, h('th', null, 'Ngày'), h('th', null, 'Thứ'),
      COLS.map((c) => h('th', { class: c }, COL_LABEL[c])))),
    h('tbody', null, m.slots.map((s, i) => {
      const off = s.holiday || weekdayNo(s.date) === 0;
      const cls = [off ? 'sunday' : weekdayNo(s.date) === 6 ? 'saturday' : '',
        weekdayNo(s.date) === 1 && m.slots[i - 1]?.date !== s.date ? 'week-start' : '',
        focus && !COLS.some((c) => splitNames(s[c]).includes(focus)) ? 'dim' : ''].join(' ');
      return h('tr', { class: cls },
        h('th', { scope: 'row' }, short(s.date)),
        h('td', { class: 'wd' }, weekdayName(s.date), s.shift && h('small', null, ' ' + SHIFT[s.shift])),
        COLS.map((c) => cell(s, c)));
    }))));
}

function footer(m) {
  const stops = QUEUES.filter((q) => m.stops?.[q]).map((q) => h('li', null, `${COL_LABEL[q]}: ${m.stops[q]}`));
  const notes = m.slots.flatMap((s) => Object.entries(s.notes ?? {})
    .map(([col, text]) => h('li', null, `${slotTitle(s)}, ${COL_LABEL[col]} (${s[col] || 'trống'}): ${text}`)));
  const leaves = m.inputs.leaves.map((l) => h('li', null,
    `${l.name} ${short(l.from)}${l.to !== l.from ? '–' + short(l.to) : ''}${l.note ? ': ' + l.note : ''}`));
  const cuts = (m.cuts ?? []).map((c) => h('li', null, [c.name, COL_LABEL[c.queue], c.date && short(c.date), c.reason].filter(Boolean).join(', ')));
  const debts = (m.debts ?? []).filter((d) => d.count > 0).map((d) => h('li', null, `${d.name}, ${COL_LABEL[d.queue] ?? ''}: ${d.reason}`));
  const block = (title, items) => items.length ? h('section', null, h('h3', null, title), h('ul', null, items)) : null;
  return h('div', { class: 'footnotes' },
    block(`${monthLabel(m.month)} dừng tại`, stops),
    block('Được cắt buổi', cuts),
    block('Còn nợ, trực bù sau', debts),
    block('Lịch công tác', leaves),
    block('Đổi trực', notes));
}

// Ai trực hôm nay, chỉ hiện khi đang xem đúng tháng.
function todayCard(m) {
  const today = new Date().toLocaleDateString('sv-SE');
  const slots = m.slots.filter((s) => s.date === today);
  if (!slots.length) return null;
  return h('div', { class: 'today-card' }, h('strong', null, `Trực hôm nay ${short(today)}`),
    slots.map((s) => h('p', null, s.shift ? `${SHIFT[s.shift]}: ` : '',
      COLS.filter((c) => s[c]).map((c) => `${COL_LABEL[c]} ${s[c]}`).join(' · '))));
}

// Ghi chú chờ xử lý thuộc tháng đang xem (hoặc không ghi ngày).
function pendingNote(app) {
  const list = pendingComments(app.state).filter((c) => !c.from ||
    (c.from.slice(0, 7) <= app.month && app.month <= (c.to || c.from).slice(0, 7)));
  if (!list.length) return null;
  return h('div', { class: 'note' }, h('strong', null, `${list.length} ghi chú chờ xếp lại: `),
    list.slice(0, 3).map(commentText).join(' · '), list.length > 3 ? ' …' : '', ' ', h('a', { href: '#ghichu' }, 'Xem'));
}

function undoNote(app) {
  const u = app.ui.undo;
  return h('p', { class: 'note' }, `Đã đổi ${u.label}: ${u.from || 'trống'} → ${u.to || 'trống'}. `,
    h('button', { class: 'link', onClick: () => app.undo() }, 'Hoàn tác'));
}

export function scheduleView(app) {
  const m = peekMonth(app.state, app.month);
  const problems = problemsOf(app.state, m);
  const done = isGenerated(m);
  const table = (app.ui.layout ?? 'calendar') === 'table';
  return [
    toolbar(app, m, problems),
    m.reviewNote && h('p', { class: 'note' }, 'Lãnh đạo yêu cầu sửa: ' + m.reviewNote),
    pendingNote(app),
    !done && h('p', { class: 'note' }, app.canEdit()
      ? ['Chưa xếp tháng này. Nhập cọc 1 BV, tuần trực can thiệp và lịch công tác ở ',
        h('a', { href: '#dauvao' }, 'Đầu vào tháng'), ', rồi bấm Xếp lịch.']
      : `${monthLabel(app.month)} chưa có lịch dự kiến.`),
    done && todayCard(m),
    app.ui.undo?.month === app.month && undoNote(app),
    done && problemList(app, problems),
    h('h2', { class: 'print-only' }, 'LỊCH TRỰC BÁC SĨ ' + monthLabel(m.month).toUpperCase()),
    // Bảng luôn có mặt để in đúng mẫu, kể cả khi đang xem dạng lịch.
    done && !table && calendar(app, m, problems),
    h('div', { class: done && !table ? 'print-table' : '' }, (done || app.canEdit()) && grid(app, m, problems), done && footer(m)),
    editor(app, m, problems) ?? dayPanel(app, m),
  ];
}
