// Chấm điểm một bảng phân công: càng thấp càng tốt.
import { WARD, isWeekend, blockedLeave, splitNames } from './common.js';
import { dayDiff, weekId, weekday } from './dates.js';

// Trả về danh sách vi phạm mềm/cứng; dùng chung cho tối ưu và cảnh báo.
export function findIssues(ctx, month) {
  const { settings, doctors, prevSlots } = ctx;
  const issues = [];
  const add = (code, weight, name, slotId, col) => issues.push({ code, weight, name, slotId, col });
  const byName = new Map();
  const onCall = new Map(); // date -> Set tên can thiệp/nhịp

  for (const s of month.slots) {
    const set = onCall.get(s.date) || new Set();
    for (const c of ['canthiep', 'nhip']) splitNames(s[c]).forEach((n) => set.add(n));
    onCall.set(s.date, set);
  }
  for (const s of month.slots) {
    for (const col of ['bv', ...WARD]) {
      const n = s[col];
      if (!n || (col === 'bv' && s.c1 === n)) continue;
      if (!byName.has(n)) byName.set(n, []);
      byName.get(n).push({ s, col });
      if (blockedLeave(month, settings, n, s.date)) add('away', 1000, n, s.id, col);
      if (col === 'hm' && onCall.get(s.date).has(n)) add('hmClash', 50, n, s.id, col);
    }
    const a = doctors.get(s.c1), b = doctors.get(s.c2);
    if (a?.group && a.group === b?.group) add('pair', 4, s.c2, s.id, 'c2');
  }

  for (const [name, list] of byName) {
    list.sort((x, y) => x.s.date.localeCompare(y.s.date));
    const before = prevSlots.filter((s) => ['bv', ...WARD].some((c) => s[c] === name));
    let last = before.length ? before[before.length - 1].date : null;
    let lastIn = false;
    for (const { s, col } of list) {
      if (last !== null) {
        const gap = dayDiff(last, s.date);
        if (lastIn && gap === 0) add('sameDay', 100, name, s.id, col);
        else if (gap < settings.minGapDays) add('gap', 50, name, s.id, col);
      }
      last = s.date; lastIn = true;
    }
    const weeks = new Set(before.filter((s) => [0, 6].includes(weekday(s.date))).map((s) => weekId(s.date)));
    for (const { s, col } of list) {
      if (![0, 6].includes(weekday(s.date))) continue;
      const w = weekId(s.date);
      weeks.add(w);
      let run = 1;
      while (weeks.has(w - run)) run++;
      if (run > settings.maxConsecWeekends) add('consec', 40, name, s.id, col);
    }
    const hol = list.filter((x) => x.s.holiday);
    hol.slice(1).forEach((x) => add('holiday', 30, name, x.s.id, x.col));
  }
  return issues;
}

// Số buổi cuối tuần/lễ của từng người trong mỗi vòng tua.
export function weekendCounts(ctx, month) {
  const out = {};
  for (const col of WARD) {
    const eligible = month.queues[col].filter((n) => (ctx.doctors.get(n)?.rate ?? 1) === 1
      && month.slots.some((s) => s[col] === n));
    const counts = new Map(eligible.map((n) => [n, 0]));
    for (const s of month.slots) if (isWeekend(s) && counts.has(s[col])) counts.set(s[col], counts.get(s[col]) + 1);
    out[col] = counts;
  }
  return out;
}

export function score(ctx, month) {
  const by = {};
  for (const i of findIssues(ctx, month)) by[i.code] = (by[i.code] || 0) + i.weight;
  let spread = 0, fair = 0;
  for (const counts of Object.values(weekendCounts(ctx, month))) {
    const v = [...counts.values()];
    if (!v.length) continue;
    const min = Math.min(...v);
    for (const [name, c] of counts) {
      spread += 20 * Math.max(0, c - min - ctx.settings.weekendSpread);
      fair += 3 * c * c; // dồn nhiều buổi vào một người thì đắt hơn
      fair += 0.05 * c * (ctx.ytdWeekend.get(name) || 0); // ai đã trực cuối tuần nhiều thì nhường
    }
  }
  by.spread = spread;
  by.fair = fair;
  return by;
}

export const total = (by) => Object.values(by).reduce((a, b) => a + b, 0);
