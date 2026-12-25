import { COLS, WARD, settingsOf, cloneMonth, buildSlots as emptySlots } from './common.js';
import { prevMonth } from './dates.js';
import { generate as run, ledger } from './generate.js';

export { COLS, WARD };
export { COL_LABEL, LEAVE_LABEL, DEFAULT_SETTINGS, splitNames, leaveBlocks, deadlineFor } from './common.js';
export { check } from './check.js';
export { tally } from './tally.js';
export { checkChange, applyChange } from './edit.js';
export { ledger, fillWeekly, adjust } from './generate.js';

export const buildSlots = (month, holidays) => emptySlots(month, holidays);

// Nối tiếp tháng trước: đổi cơ sở theo cặp, giữ vị trí "dừng tại".
export function newMonthSetup(state, month) {
  // Bỏ qua tháng mới nhập dữ liệu mà chưa xếp (chưa có "dừng tại").
  let prev = null, cursor = month;
  for (let k = 0; k < 6 && !prev; k++) {
    cursor = prevMonth(cursor);
    const m = state.months?.[cursor];
    if (m && Object.values(m.stops || {}).some(Boolean)) prev = m;
  }
  // Vòng tua khác mọi tháng đã lưu nghĩa là người dùng vừa sửa tay (tab "Vòng tua"): lấy bản sửa.
  const shape = (q) => JSON.stringify(['c1', 'c2', 'hm', 'tee'].map((c) => q?.[c] || []));
  const months = Object.values(state.months || {}).filter((m) => m.queues);
  const edited = !!prev && state.queues?.c1?.length > 0 && !months.some((m) => shape(m.queues) === shape(state.queues));
  // Xếp lại tháng mới nhất: bản sửa tay đã ở đúng cơ sở của tháng đó, không đổi cơ sở lần nữa.
  const again = edited && Object.values(state.months[month]?.stops || {}).some(Boolean);
  const queues = cloneMonth(edited ? state.queues : prev?.queues || state.queues);
  const start = { c1: '', c2: '', hm: '', tee: '', ...(prev?.stops || {}) };
  if (prev) {
    const partner = new Map();
    for (const [a, b] of settingsOf(state).sitePairs) { partner.set(a, b); partner.set(b, a); }
    const swapper = (q) => (n) => {
      const p = partner.get(n);
      const crosses = p && ((q.c2.includes(n) && q.hm.includes(p)) || (q.hm.includes(n) && q.c2.includes(p)));
      return crosses ? p : n;
    };
    const moveQueue = swapper(cloneMonth(queues)), moveStart = swapper(prev.queues);
    for (const col of ['c2', 'hm']) {
      if (!again) queues[col] = queues[col].map(moveQueue);
      if (start[col]) start[col] = moveStart(start[col]);
    }
    // Người "dừng tại" đã rời vòng: nối từ người đứng trước gần nhất còn lại.
    for (const col of ['c1', 'c2', 'hm']) {
      if (!start[col] || queues[col].includes(start[col])) continue;
      const order = ['c2', 'hm'].includes(col) ? prev.queues[col].map(moveStart) : prev.queues[col];
      const at = order.indexOf(start[col]);
      for (let k = 1; at >= 0 && k < order.length; k++) {
        const n = order[(at - k + order.length) % order.length];
        if (queues[col].includes(n)) { start[col] = n; break; }
      }
    }
  }
  return { queues, start, half: { ...(prev?.halfEnd || {}) } };
}

export function generate(state, month, inputs, setup) {
  return run(state, month, inputs, setup || newMonthSetup(state, month));
}

// Đổi tay hai ô cùng cột.
export function swapCells(monthObj, col, slotIdA, slotIdB) {
  const m = cloneMonth(monthObj);
  const a = m.slots.find((s) => s.id === slotIdA), b = m.slots.find((s) => s.id === slotIdB);
  if (!a || !b) return m;
  const x = a[col], y = b[col];
  a[col] = y; b[col] = x;
  a.notes[col] = `đổi tay với ${x}`;
  b.notes[col] = `đổi tay với ${y}`;
  return m;
}
