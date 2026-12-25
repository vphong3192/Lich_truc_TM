import { addDays, dayDiff, daysInMonth, prevMonth, weekday } from './dates.js';

export const WARD = ['c1', 'c2', 'hm']; // ba vòng tua trực thường
export const COLS = ['bv', 'c1', 'c2', 'hm', 'tee', 'canthiep', 'nhip'];
export const COL_LABEL = {
  bv: 'Cọc 1 BV', c1: 'Cọc 1', c2: 'Cọc 2', hm: 'CS Hoàng Mai',
  tee: 'SA thực quản', canthiep: 'Can thiệp', nhip: 'Cấp cứu nhịp',
};
export const LEAVE_LABEL = {
  congtac: 'đi công tác', dihoc: 'đi học', cuoihoi: 'cưới hỏi', tang: 'việc tang',
  viecrieng: 'việc riêng', khac: 'bận',
};
const NEEDS_DEADLINE = ['congtac', 'dihoc'];

export const DEFAULT_SETTINGS = {
  holidays: [], minGapDays: 3, maxConsecWeekends: 2, weekendSpread: 1,
  leaveDeadlineDay: 15, sitePairs: [], nhipTeam: [],
};

export const settingsOf = (state) => ({ ...DEFAULT_SETTINGS, ...(state.settings || {}) });
export const doctorMap = (state) => new Map((state.doctors || []).map((d) => [d.name, d]));
export const splitNames = (s) => String(s || '').split(/\s*[-+,]\s*/).map((x) => x.trim()).filter(Boolean);

export function buildSlots(month, holidays = []) {
  const slots = [];
  for (let d = 1; d <= daysInMonth(month); d++) {
    const date = `${month}-${String(d).padStart(2, '0')}`;
    const holiday = holidays.includes(date);
    for (const shift of weekday(date) === 0 || holiday ? ['D', 'N'] : ['']) {
      const slot = { id: date + shift, date, shift, holiday, planned: {}, notes: {} };
      for (const c of COLS) slot[c] = '';
      slots.push(slot);
    }
  }
  return slots;
}

export const isWeekend = (slot) => slot.holiday || weekday(slot.date) === 0 || weekday(slot.date) === 6;

// Hạn nộp công văn: ngày N của tháng liền trước tháng trực.
export const deadlineFor = (month, day) => `${prevMonth(month)}-${String(day).padStart(2, '0')}`;

// Lịch nghỉ này có buộc bộ xếp lịch phải tránh không?
export function leaveBlocks(leave, month, settings) {
  if (leave.type === 'viecrieng') return false; // tự đổi trực cá nhân
  // Hạn ngày 15 là quy tắc mềm: việc gấp đã được người phụ trách đồng ý thì vẫn hoãn.
  if (leave.urgent) return true;
  if (NEEDS_DEADLINE.includes(leave.type) && leave.submitted
      && leave.submitted > deadlineFor(month, settings.leaveDeadlineDay)) return false;
  return true;
}

// Vắng từ 2 tuần trở lên thì cắt lượt, không bù (C7).
export const LONG_LEAVE_DAYS = 14;
export const isLongLeave = (l) => dayDiff(l.from, l.to || l.from) + 1 >= LONG_LEAVE_DAYS;

// Buổi đã bốc thăm trực Tết: giữ nguyên, không tính lượt vòng tròn (C11).
export const FIXED_NOTE = 'trực Tết bốc thăm';
export const isFixed = (slot, col) => (slot.notes?.[col] || '').startsWith(FIXED_NOTE);

export const leaveCovers = (l, date) => l.from <= date && date <= (l.to || l.from);

export function blockedLeave(monthObj, settings, name, date) {
  return (monthObj.inputs.leaves || []).find(
    (l) => l.name === name && leaveCovers(l, date) && leaveBlocks(l, monthObj.month, settings));
}

export const nextDay = (s) => addDays(s, 1);
export const cloneMonth = (m) => JSON.parse(JSON.stringify(m));
