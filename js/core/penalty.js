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

// Số buổi thứ Bảy và Chủ nhật/lễ của từng người trong mỗi vòng tua: {col: Map(tên -> [t7, cn])}.
// owe: số buổi cuối tuần người đó còn thiếu so với mức chung các tháng trước (được nhận bù).
export function weekendCounts(ctx, month) {
  const out = {};
  for (const col of WARD) {
    const counts = new Map();
    const eligible = new Set(month.queues[col].filter((n) => (ctx.doctors.get(n)?.rate ?? 1) === 1));
    for (const s of month.slots) {
      const name = s[col];
      if (!eligible.has(name)) continue;
      if (!counts.has(name)) counts.set(name, [0, 0]);
      if (isWeekend(s)) counts.get(name)[weekday(s.date) === 6 && !s.holiday ? 0 : 1]++;
    }
    out[col] = counts;
  }
  return out;
}

export function weekendOwed(ctx, counts) {
  const done = (name) => (ctx.ytd.get(name)?.sat || 0) + (ctx.ytd.get(name)?.sun || 0);
  const names = [...counts.keys()].filter((n) => !ctx.cutLong.has(n));
  const mean = names.reduce((sum, n) => sum + done(n), 0) / (names.length || 1);
  return new Map([...counts.keys()].map((n) => [n, ctx.cutLong.has(n) ? 0 : Math.max(0, Math.floor(mean - done(n)))]));
}

export function score(ctx, month) {
  const by = {};
  for (const i of findIssues(ctx, month)) by[i.code] = (by[i.code] || 0) + i.weight;
  let spread = 0, fair = 0;
  for (const counts of Object.values(weekendCounts(ctx, month))) {
    if (!counts.size) continue;
    const owed = weekendOwed(ctx, counts);
    const net = [...counts].map(([n, [sat, sun]]) => sat + sun - owed.get(n));
    const min = Math.min(...net);
    for (const v of net) spread += 20 * Math.max(0, v - min - ctx.settings.weekendSpread);
    const usual = Math.floor([...counts.values()].reduce((sum, [sat, sun]) => sum + sat + sun, 0) / counts.size);
    for (const [name, [sat, sun]] of counts) {
      const done = ctx.ytd.get(name);
      fair += 3 * (sat + sun) ** 2; // dồn nhiều buổi vào một người thì đắt hơn
      // Còn thiếu từ tháng trước thì tháng này trực nhiều hơn mức thường đúng số đó.
      if (owed.get(name)) fair += 10 * Math.max(0, usual + owed.get(name) - sat - sun);
      // Bù trừ sang tháng sau: cộng dồn cả năm riêng T7 và CN/lễ, ai đang thiếu loại nào được nhận loại đó.
      fair += 2 * sat * (sat + 2 * (done?.sat || 0)) + 2 * sun * (sun + 2 * (done?.sun || 0));
    }
  }
  by.spread = spread;
  by.fair = fair;
  return by;
}

export const total = (by) => Object.values(by).reduce((a, b) => a + b, 0);
