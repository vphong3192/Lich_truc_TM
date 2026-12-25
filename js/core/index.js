import { COLS, WARD, settingsOf, cloneMonth, buildSlots as emptySlots } from './common.js';
import { prevMonth } from './dates.js';
import { generate as run, ledger } from './generate.js';

export { COLS, WARD };
export { COL_LABEL, LEAVE_LABEL, DEFAULT_SETTINGS, splitNames, leaveBlocks, deadlineFor } from './common.js';
export { check } from './check.js';
export { tally } from './tally.js';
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
  const queues = cloneMonth(prev?.queues || state.queues);
  const start = { c1: '', c2: '', hm: '', tee: '', ...(prev?.stops || {}) };
  if (prev) {
    const partner = new Map();
    for (const [a, b] of settingsOf(state).sitePairs) { partner.set(a, b); partner.set(b, a); }
    const moved = (n) => {
      const p = partner.get(n);
      const [q1, q2] = [prev.queues, prev.queues];
      const crosses = p && ((q1.c2.includes(n) && q2.hm.includes(p)) || (q1.hm.includes(n) && q2.c2.includes(p)));
      return crosses ? p : n;
    };
    for (const col of ['c2', 'hm']) {
      queues[col] = queues[col].map(moved);
      if (start[col]) start[col] = moved(start[col]);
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
