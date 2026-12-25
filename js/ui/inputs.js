import { ledger, leaveBlocks, deadlineFor, fillWeekly } from '../core/index.js';
import { h, short, field, select, doctorOptions, weekdayName, LEAVE_TYPES, COL_LABEL, addMonths } from './dom.js';
import { peekMonth, ensureMonth } from './month.js';

const WEEK_TYPES = { canthiep: COL_LABEL.canthiep, nhip: COL_LABEL.nhip };

function leaveNote(state, month, leave) {
  if (leave.urgent) return 'Được hoãn (việc gấp, được đồng ý)';
  if (leaveBlocks(leave, month, state.settings)) return 'Được hoãn';
  if (leave.type === 'viecrieng') return 'BS tự đổi trực';
  return `Nộp sau hạn ${short(deadlineFor(month, state.settings.leaveDeadlineDay))}`;
}

function change(app, fn) {
  app.update((state) => fn(ensureMonth(state, app.month)));
}

function form(fields, submitLabel, onSubmit) {
  return h('form', { class: 'row-form', onSubmit: (e) => { e.preventDefault(); onSubmit(); } },
    fields, h('button', { type: 'submit' }, submitLabel));
}

function table(head, rows, empty) {
  if (!rows.length) return h('p', { class: 'muted' }, empty);
  return h('div', { class: 'table-wrap' }, h('table', { class: 'plain' },
    h('thead', null, h('tr', null, head.map((t) => h('th', null, t)), h('th', null))),
    h('tbody', null, rows.map(([cells, remove]) => h('tr', null, cells.map((c) => h('td', null, c)),
      h('td', null, remove && h('button', { class: 'link', onClick: remove }, 'Xoá')))))));
}

function dateInput(month, value) {
  return h('input', { type: 'date', required: true, value: value ?? `${month}-01` });
}

function leaveSection(app, m) {
  const who = select(doctorOptions(app.state, 'Chọn bác sỹ'), '', null, { required: true });
  const type = select(Object.entries(LEAVE_TYPES), 'congtac');
  const from = dateInput(app.month);
  const to = dateInput(app.month);
  from.addEventListener('change', () => { if (to.value < from.value) to.value = from.value; });
  const submitted = h('input', { type: 'date', value: new Date().toISOString().slice(0, 10) });
  const note = h('input', { type: 'text', placeholder: 'VD: công tác Nghệ An' });
  const urgent = h('input', { type: 'checkbox' });

  return h('section', null,
    h('h2', null, 'Công tác và nghỉ'),
    h('p', { class: 'muted' }, `Công tác, đi học: công văn nộp chậm nhất ngày ${app.state.settings.leaveDeadlineDay} của tháng trước mới được hoãn. Cưới hỏi, việc tang được hoãn. Việc riêng bác sỹ tự đổi.`),
    form([field('Bác sỹ', who), field('Loại', type), field('Từ ngày', from), field('Đến ngày', to),
      field('Ngày nộp', submitted), field('Ghi chú', note), field('Việc gấp, đồng ý hoãn', urgent)], 'Thêm', () => {
      if (to.value < from.value) return app.toast('Ngày kết thúc đang trước ngày bắt đầu', true);
      change(app, (month) => month.inputs.leaves.push({ name: who.value, type: type.value,
        from: from.value, to: to.value, submitted: submitted.value, note: note.value.trim(), ...(urgent.checked ? { urgent: true } : {}) }));
    }),
    table(['Bác sỹ', 'Loại', 'Ngày', 'Xử lý', 'Ghi chú'], m.inputs.leaves.map((l, i) => [
      [l.name, LEAVE_TYPES[l.type] ?? l.type, l.from === l.to ? short(l.from) : `${short(l.from)}–${short(l.to)}`,
        leaveNote(app.state, app.month, l), l.note],
      () => change(app, (month) => month.inputs.leaves.splice(i, 1)),
    ]), 'Chưa có ai báo công tác hay nghỉ.'));
}

function bvSection(app, m) {
  const slot = select(m.slots.map((s) => [s.id, `${weekdayName(s.date)} ${short(s.date)}${{ D: ' (ngày)', N: ' (đêm)' }[s.shift] ?? ''}`]),
    app.ui.bvSlot ?? m.slots[0].id);
  const who = select([['', 'Chọn bác sỹ'], ...app.state.doctors.filter((d) => d.bv).map((d) => [d.name, d.name])], '', null, { required: true });
  const sorted = m.inputs.bv.map((b, i) => [b, i]).sort((a, b) => (a[0].date + a[0].shift).localeCompare(b[0].date + b[0].shift));
  const setSlot = (month, date, shift, name) => {
    const s = month.slots.find((x) => x.date === date && x.shift === shift);
    if (s) s.bv = name;
  };
  return h('section', null,
    h('h2', null, `Cọc 1 BV (${m.inputs.bv.length} buổi)`),
    h('p', { class: 'muted' }, 'Theo lịch bệnh viện giao. Khi xếp, cố cho người đó trực luôn cọc 1 TTT cùng buổi, nhưng không bắt buộc trùng.'),
    form([field('Buổi', slot), field('Bác sỹ', who)], 'Thêm', () => {
      const s = m.slots.find((x) => x.id === slot.value);
      app.ui.bvSlot = m.slots[m.slots.indexOf(s) + 1]?.id;
      change(app, (month) => {
        month.inputs.bv = month.inputs.bv.filter((b) => !(b.date === s.date && b.shift === s.shift));
        month.inputs.bv.push({ date: s.date, shift: s.shift, name: who.value });
        setSlot(month, s.date, s.shift, who.value);
      });
    }),
    table(['Ngày', 'Bác sỹ'], sorted.map(([b, i]) => [
      [`${weekdayName(b.date)} ${short(b.date)}${{ D: ' (ngày)', N: ' (đêm)' }[b.shift] ?? ''}`, b.name],
      () => change(app, (month) => { month.inputs.bv.splice(i, 1); setSlot(month, b.date, b.shift, ''); }),
    ]), 'Chưa nhập lịch của bệnh viện.'));
}

function weekSection(app, m) {
  const type = select(Object.entries(WEEK_TYPES), 'canthiep');
  const from = dateInput(app.month, app.ui.weekFrom);
  const to = dateInput(app.month, app.ui.weekTo ?? `${app.month}-07`);
  const names = h('input', { type: 'text', required: true, list: 'doctor-names', placeholder: 'BS … - BS …' });
  return h('section', null,
    h('h2', null, 'Tuần trực can thiệp và cấp cứu nhịp'),
    h('p', { class: 'muted' }, 'Người trực can thiệp trong tuần được cắt 1 buổi trực thường.'),
    h('datalist', { id: 'doctor-names' }, app.state.doctors.map((d) => h('option', { value: d.name }))),
    form([field('Loại', type), field('Từ ngày', from), field('Đến ngày', to), field('Người trực (cách nhau bằng dấu -)', names)], 'Thêm', () => {
      const list = names.value.split(/\s*[-,–]\s*/).filter(Boolean);
      const unknown = list.filter((n) => !app.state.doctors.some((d) => d.name === n));
      if (unknown.length) return app.toast('Không có trong danh sách: ' + unknown.join(', '), true);
      change(app, (month) => {
        month.inputs.weeks.push({ type: type.value, from: from.value, to: to.value, names: list });
        fillWeekly(month);
      });
    }),
    table(['Loại', 'Ngày', 'Người trực'], m.inputs.weeks.map((w, i) => [
      [WEEK_TYPES[w.type] ?? w.type, `${short(w.from)}–${short(w.to)}`, w.names.join(' - ')],
      () => change(app, (month) => {
        const [gone] = month.inputs.weeks.splice(i, 1);
        for (const s of month.slots) if (gone.from <= s.date && s.date <= gone.to) s[gone.type] = '';
        fillWeekly(month);
      }),
    ]), 'Chưa phân tuần can thiệp.'));
}

function cutSection(app, m) {
  const who = select(doctorOptions(app.state, 'Chọn bác sỹ'), '', null, { required: true });
  const reason = h('input', { type: 'text', required: true, placeholder: 'VD: trực nhiều tháng trước' });
  return h('section', null,
    h('h2', null, 'Cắt tua thêm'),
    h('p', { class: 'muted' }, 'Cắt ngoài trường hợp trực can thiệp.'),
    form([field('Bác sỹ', who), field('Lý do', reason)], 'Thêm', () =>
      change(app, (month) => (month.inputs.cuts ??= []).push({ name: who.value, reason: reason.value.trim() }))),
    table(['Bác sỹ', 'Lý do'], (m.inputs.cuts ?? []).map((c, i) => [
      [c.name, c.reason], () => change(app, (month) => month.inputs.cuts.splice(i, 1)),
    ]), 'Không có ai được cắt thêm.'));
}

// Sổ trực bù: số dư tính từ lịch các tháng và các dòng nhập tay.
function debtSection(app) {
  const who = select(doctorOptions(app.state, 'Chọn bác sỹ'), '', null, { required: true });
  const count = h('input', { type: 'number', required: true, value: '1', step: 1 });
  const reason = h('input', { type: 'text', required: true, placeholder: 'VD: hoãn từ tháng trước' });
  const manual = app.state.debts ?? [];
  const balance = ledger(app.state, app.month).filter((d) => d.count);
  return h('section', null,
    h('h2', null, 'Sổ trực bù'),
    h('p', { class: 'muted' }, 'Số dư mang sang tháng này: số dương là còn nợ buổi, số âm là đã trực thay. Lịch xếp tự ghi; dưới đây để thêm tay.'),
    table(['Bác sỹ', 'Vòng', 'Còn nợ'], balance.map((d) => [[d.name, COL_LABEL[d.queue] ?? '', d.count], null]), 'Không ai đang nợ buổi.'),
    h('h3', null, 'Nhập tay'),
    form([field('Bác sỹ', who), field('Số buổi', count), field('Lý do', reason)], 'Thêm', () =>
      app.update((state) => (state.debts ??= []).push({ name: who.value, month: addMonths(app.month, -1),
        count: Number(count.value), reason: reason.value.trim() }))),
    table(['Bác sỹ', 'Phát sinh tháng', 'Số buổi', 'Lý do'], manual.map((d, i) => [
      [d.name, `${Number(d.month.slice(5))}/${d.month.slice(0, 4)}`, d.count, d.reason],
      () => app.update((state) => state.debts.splice(i, 1)),
    ]), 'Chưa có dòng nhập tay.'));
}

// Chỉ hiện khi lớp dữ liệu có hàm AI.
function aiSection(app) {
  if (!app.store.parseLeaves) return null;
  const text = h('textarea', { rows: 4, placeholder: 'Dán tin nhắn xin nghỉ, báo công tác…' });
  const drafts = app.ui.drafts ?? [];
  return h('section', null,
    h('h2', null, 'Đọc tin nhắn bằng AI'),
    h('p', { class: 'muted' }, 'AI chỉ đề xuất, anh kiểm lại rồi mới thêm.'),
    text,
    h('button', { onClick: async () => {
      try { app.ui.drafts = await app.store.parseLeaves(text.value, app.month); app.render(); }
      catch (e) { app.toast('AI chưa đọc được: ' + e.message, true); }
    } }, 'Đọc'),
    drafts.length ? h('ul', null, drafts.map((l, i) => h('li', null,
      `${l.name}, ${LEAVE_TYPES[l.type] ?? l.type}, ${short(l.from)}–${short(l.to)} `,
      h('button', { class: 'link', onClick: () => {
        drafts.splice(i, 1);
        change(app, (month) => month.inputs.leaves.push(l));
      } }, 'Thêm')))) : null);
}

export function inputsView(app) {
  const m = peekMonth(app.state, app.month);
  if (m.status === 'approved' || m.status === 'final') {
    return h('p', { class: 'note' }, 'Lịch tháng này đã duyệt. Muốn sửa đầu vào thì mở lại ở ', h('a', { href: '#lich' }, 'Lịch tháng'), '.');
  }
  return [aiSection(app), leaveSection(app, m), bvSection(app, m), weekSection(app, m), cutSection(app, m), debtSection(app),
    h('p', null, h('a', { class: 'button primary', href: '#lich' }, 'Sang Lịch tháng để xếp'))];
}
