// Bấm một ô để đổi người: chọn từ danh sách, thấy cảnh báo trước khi lưu, không chặn việc chọn.
import { check, checkChange, splitNames } from '../core/index.js';
import { h, short, weekdayName, field, COL_LABEL } from './dom.js';
import { peekMonth } from './month.js';

export const SHIFT = { D: 'ngày', N: 'đêm' };
export const slotTitle = (s) => `${weekdayName(s.date)} ${short(s.date)}${s.shift ? ` (${SHIFT[s.shift]})` : ''}`;

const WHY = {
  away: 'đang vắng', selfSwap: 'có báo bận', sameDay: 'hai vị trí cùng ngày', gap: 'trực sát ngày',
  consec: 'cuối tuần liên tiếp', holiday: 'hai buổi lễ', hmClash: 'trùng trực can thiệp',
  spread: 'lệch cuối tuần', bv: 'khác cọc 1 BV', unknown: 'không có trong danh sách', inactive: 'ngoài thời gian trực tua',
  bvOnly: 'chỉ trực cọc 1 BV', nhipTeam: 'ngoài nhóm cấp cứu nhịp', queue: 'ngoài vòng', teeHm: 'Hoàng Mai và SA cùng ngày',
  pair: 'trùng nhóm CT/SA', load: 'nhiều buổi nhất vòng', empty: 'bỏ trống',
};

// Ô nào đang có cảnh báo, để tô màu trên lịch.
export function marksOf(problems) {
  const marks = new Map();
  for (const p of problems) {
    if (!p.slotId || !p.col) continue;
    const key = p.slotId + '|' + p.col;
    const cur = marks.get(key) ?? { level: p.level, messages: [] };
    if (p.level === 'error') cur.level = 'error';
    cur.messages.push(p.message);
    marks.set(key, cur);
  }
  return marks;
}

// Cảnh báo của tháng: kiểm cả lịch, cộng quy tắc riêng của các ô đã đổi tay (ghép cặp, ngoài vòng…).
export function monthProblems(state, m) {
  const out = check(state, m);
  const seen = new Set(out.map((p) => `${p.slotId}|${p.message}`));
  for (const cell of new Set((m.edits ?? []).map((e) => `${e.date}${e.shift}|${e.col}`))) {
    const [slotId, col] = cell.split('|');
    const slot = m.slots.find((s) => s.id === slotId);
    if (!slot?.[col]) continue;
    const own = new Set(out.filter((p) => p.slotId === slotId && p.col === col).map((p) => p.code));
    for (const p of checkChange(state, m, slotId, col, slot[col])) {
      if (p.level === 'info' || own.has(p.code)) continue;
      const message = `${short(slot.date)}: ${p.message}`;
      if (!seen.has(`${slotId}|${message}`)) out.push({ ...p, message });
      seen.add(`${slotId}|${message}`);
    }
  }
  return out;
}

export function openCell(app, slotId, col) {
  if (app.canAssign()) {
    app.ui.cell = { slotId, col };
    app.ui.focusEditor = true;
  } else {
    const name = splitNames(peekMonth(app.state, app.month).slots.find((s) => s.id === slotId)?.[col])[0] ?? '';
    app.ui.focus = app.ui.focus === name ? '' : name;
  }
  app.render();
}

// Số buổi trong tháng của từng người, để người ít buổi đứng trước.
function loads(m) {
  const load = new Map();
  for (const s of m.slots) {
    for (const name of new Set([s.bv, s.c1, s.c2, s.hm].filter(Boolean))) load.set(name, (load.get(name) ?? 0) + 1);
  }
  return load;
}

// Danh sách thả xuống cho vị trí thứ `index` của ô: người không vướng đứng trên, người vướng ghi rõ lý do.
function choices(state, m, slot, col, parts, index) {
  const rotation = col === 'bv' ? state.doctors.filter((d) => d.bv).map((d) => d.name) : m.queues?.[col] ?? state.queues[col] ?? [];
  const load = loads(m);
  const current = parts[index] ?? '';
  const names = state.doctors.map((d) => d.name);
  if (current && !names.includes(current)) names.push(current);
  const rows = names.filter((n) => n === current || !parts.includes(n)).map((name) => {
    const value = Object.assign([...parts], { [index]: name }).filter(Boolean).join(' - ');
    const found = checkChange(state, m, slot.id, col, value).filter((p) => p.level !== 'info');
    const inside = !rotation.length || rotation.includes(name);
    // "Ngoài vòng" đã nói ở tên nhóm; "theo lịch bệnh viện" đúng cho mọi người nên không lặp lại.
    const why = [...new Set(found.filter((p) => p.code !== 'bvSchedule' && !(p.code === 'queue' && !inside))
      .map((p) => WHY[p.code]).filter(Boolean))];
    const count = load.get(name) ?? 0;
    return { name, count, why, warn: !inside || why.length > 0, order: inside ? rotation.indexOf(name) : rotation.length,
      group: !inside ? 2 : why.length ? 1 : 0 };
  }).sort((a, b) => a.group - b.group || a.count - b.count || a.order - b.order || a.name.localeCompare(b.name, 'vi'));
  const labels = rotation.length
    ? ['Cùng vòng, không vướng', 'Cùng vòng, có cảnh báo', 'Người ngoài vòng']
    : ['Không vướng', 'Có cảnh báo'];
  const el = h('select', { 'aria-label': parts.length > 1 ? `Người thứ ${index + 1}` : 'Người trực' },
    h('option', { value: '' }, '(để trống)'),
    labels.map((label, g) => {
      const list = rows.filter((r) => r.group === g);
      return list.length > 0 && h('optgroup', { label }, list.map((r) => h('option', { value: r.name },
        `${r.warn ? '⚠ ' : ''}${r.name} · ${r.count} buổi${r.why.length ? ': ' + r.why.join(', ') : ''}`)));
    }));
  el.value = current;
  return el;
}

export function editor(app, m, problems) {
  const at = app.ui.cell;
  const slot = at && m.slots.find((s) => s.id === at.slotId);
  if (!slot || !app.canAssign()) return null;
  const col = at.col;
  const value = slot[col] || '';
  const oldNote = slot.notes?.[col] ?? '';
  const close = () => { app.ui.cell = null; app.render(); };

  // Ô can thiệp có hai người nên có hai danh sách.
  const current = splitNames(value);
  const parts = Array.from({ length: Math.max(col === 'canthiep' ? 2 : 1, current.length) }, (_, i) => current[i] ?? '');
  const selects = parts.map((_, i) => choices(app.state, m, slot, col, parts, i));
  const chosen = () => {
    const picked = selects.map((s) => s.value);
    return picked.every((n, i) => n === parts[i]) ? value : picked.filter(Boolean).join(' - ');
  };

  const reason = h('input', { type: 'text', value: oldNote, placeholder: 'VD: đổi cho BS … vì đi công tác' });
  const box = h('div', { class: 'warnbox', role: 'status' });
  const save = h('button', { class: 'primary', type: 'submit' });
  const refresh = () => {
    const next = chosen();
    const changed = next !== value;
    // Lý do cũ thuộc về lần đổi trước, không mang sang người mới.
    if (changed && reason.value === oldNote) reason.value = '';
    if (!changed && !reason.value) reason.value = oldNote;
    const all = checkChange(app.state, m, slot.id, col, next);
    const found = all.filter((p) => p.level !== 'info');
    const info = all.filter((p) => p.level === 'info');
    box.replaceChildren(...[found.length
      ? h('div', null, h('strong', null, changed ? 'Nếu đổi sẽ vướng:' : 'Ô này đang vướng:'),
          h('ul', { class: 'mine' }, found.map((p) => h('li', { class: p.level }, p.message))))
      : h('p', { class: 'ok' }, changed ? 'Không vướng quy tắc nào đang kiểm.' : 'Ô này không có cảnh báo.'),
      info.length > 0 && h('ul', { class: 'mine muted' }, info.map((p) => h('li', null, p.message)))].filter(Boolean));
    save.textContent = !changed ? 'Lưu lý do' : found.length ? 'Vẫn đổi' : 'Đổi';
    save.disabled = !changed && reason.value.trim() === oldNote;
  };
  selects.forEach((s) => s.addEventListener('change', refresh));
  reason.addEventListener('input', () => { save.disabled = chosen() === value && reason.value.trim() === oldNote; });
  refresh();

  if (app.ui.focusEditor) {
    app.ui.focusEditor = false;
    queueMicrotask(() => selects[0].focus({ preventScroll: true }));
  }

  const submit = (e) => {
    e.preventDefault();
    const name = chosen();
    app.ui.cell = null;
    app.assign({ month: app.month, slotId: slot.id, col, name, note: reason.value.trim() });
  };

  return h('aside', { class: 'drawer', 'aria-label': 'Đổi người trực' },
    h('div', { class: 'drawer-head' },
      h('div', null, h('h2', null, `${COL_LABEL[col]}, ${slotTitle(slot)}`), h('p', { class: 'muted' }, `Đang xếp: ${value || 'trống'}`)),
      h('button', { 'aria-label': 'Đóng', onClick: close }, '×')),
    (m.status === 'approved' || m.status === 'final') &&
      h('p', { class: 'note' }, 'Lịch đã chốt. Đổi xong nhớ gửi bản mới cho các bác sỹ.'),
    h('form', { class: 'edit-form', onSubmit: submit },
      selects.map((s, i) => field(selects.length > 1 ? `Người thứ ${i + 1}` : 'Đổi thành', s)),
      box,
      field('Lý do đổi (ghi vào lịch)', reason),
      save),
    problems.length > 0 && h('button', { class: 'link', onClick: () => {
      app.ui.cell = null;
      app.ui.showProblems = true;
      app.render();
      document.querySelector('.problems')?.scrollIntoView({ block: 'start' });
    } }, `Xem tất cả ${problems.length} cảnh báo của tháng`));
}
