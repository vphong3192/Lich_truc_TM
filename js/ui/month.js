// Tạo và đọc bản ghi một tháng trong state.
import { buildSlots, newMonthSetup } from '../core/index.js';

export function draftMonth(state, month) {
  const setup = newMonthSetup(state, month);
  return {
    month, status: 'draft', queues: setup.queues, start: setup.start,
    inputs: { bv: [], weeks: [], leaves: [], ...setup.inputs },
    slots: buildSlots(month, state.settings.holidays), cuts: [], stops: {},
  };
}
// Chỉ đọc: không ghi vào state khi người dùng mới mở xem.
export const peekMonth = (state, month) => state.months[month] ?? draftMonth(state, month);
// Gọi trong app.update trước khi sửa.
export const ensureMonth = (state, month) => (state.months[month] ??= draftMonth(state, month));

export const isGenerated = (m) => m.slots.some((s) => s.c1 || s.c2 || s.hm);

// Công tác, nghỉ của mọi tháng (một đợt có thể vắt qua hai tháng).
export const allLeaves = (state) => Object.values(state.months).flatMap((m) => m.inputs?.leaves ?? []);
export const leavesOn = (state, date) => allLeaves(state).filter((l) => l.from <= date && date <= (l.to || l.from));
