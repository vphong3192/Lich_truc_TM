// Số liệu công bằng tính thẳng từ lịch đã xếp, để ai cũng kiểm lại được từng buổi.
import { WARD, splitNames } from '../core/index.js';
import { weekdayNo } from './dom.js';
import { isGenerated } from './month.js';

const POSITIONS = ['bv', ...WARD];
const dayNo = (iso) => Date.parse(iso + 'T00:00:00Z') / 86400000;
const weekNo = (iso) => Math.floor((dayNo(iso) + 3) / 7); // tuần bắt đầu thứ Hai

export function monthsIn(state, month, period) {
  return Object.values(state.months)
    .filter((m) => isGenerated(m) && (period === 'month' ? m.month === month : m.month.slice(0, 4) === month.slice(0, 4) && m.month <= month))
    .sort((a, b) => a.month.localeCompare(b.month));
}

// Ô thực trực khác thứ tự xoay tua là ô đã đổi. Lý do thường chỉ ghi ở một ô trong vòng đổi,
// nên tìm vòng đổi ngắn nhất cùng vị trí đi qua ô đó.
function swapCycle(cells, start) {
  let paths = [[start]];
  const seen = new Set([start]);
  while (paths.length) {
    // cùng độ dài thì ưu tiên vòng có ghi lý do
    const closed = paths.filter((path) => path.at(-1).actual === start.planned);
    if (closed.length) return closed.find((path) => path.some((c) => c.note)) ?? closed[0];
    const next = [];
    for (const path of paths) {
      const { actual } = path.at(-1);
      for (const c of cells) {
        if (c.col !== start.col || c.planned !== actual || seen.has(c)) continue;
        seen.add(c);
        next.push([...path, c]);
      }
    }
    paths = next;
  }
  return [start];
}

export function swapsIn(month) {
  const cells = month.slots.flatMap((slot) => WARD
    .filter((col) => slot.planned?.[col] && slot.planned[col] !== slot[col])
    .map((col) => ({ slot, col, planned: slot.planned[col], actual: slot[col], note: slot.notes?.[col] })));
  return cells.map((c) => {
    const from = c.note ? c : swapCycle(cells, c).find((x) => x.note);
    return { ...c, reason: from?.note ?? null, noteSlot: from && from !== c ? from.slot : null };
  });
}

export function figuresFor(state, months, name) {
  const duties = [];
  const byRotation = { n: 0, has: false };
  for (const m of months) {
    for (const s of m.slots) {
      const positions = POSITIONS.filter((c) => s[c] === name);
      // cọc 1 BV và cọc 1 khoa cùng buổi tính một buổi
      if (positions.length) duties.push({ slot: s, positions });
      if (s.planned && Object.keys(s.planned).length) byRotation.has = true;
      if (WARD.some((c) => s.planned?.[c] === name)) byRotation.n++;
    }
  }
  const sunHol = duties.filter(({ slot }) => slot.holiday || weekdayNo(slot.date) === 0).length;
  const sat = duties.filter(({ slot }) => !slot.holiday && weekdayNo(slot.date) === 6).length;
  const weeks = [...new Set(duties.filter(({ slot }) => [0, 6].includes(weekdayNo(slot.date))).map(({ slot }) => weekNo(slot.date)))].sort((a, b) => a - b);
  let run = 0, longest = 0;
  weeks.forEach((w, i) => { run = i && w === weeks[i - 1] + 1 ? run + 1 : 1; longest = Math.max(longest, run); });
  const days = duties.map(({ slot }) => dayNo(slot.date)).sort((a, b) => a - b);
  const gaps = days.slice(1).map((d, i) => d - days[i]);
  const own = (list) => list.filter((x) => x.name === name);
  return {
    name, duties, total: duties.length, sat, sunHol, weekend: sat + sunHol,
    run: longest, gap: gaps.length ? Math.min(...gaps) : null,
    bv: duties.filter((d) => d.positions.includes('bv')).length,
    cuts: months.flatMap((m) => own(m.cuts ?? [])),
    debts: [...months.flatMap((m) => own(m.debts ?? [])), ...own(state.debts ?? [])],
    leaves: months.flatMap((m) => own(m.inputs?.leaves ?? [])),
    weeks: months.flatMap((m) => (m.inputs?.weeks ?? []).filter((w) => w.names.includes(name))),
    swaps: months.flatMap((m) => swapsIn(m).filter((c) => c.planned === name || c.actual === name)),
    // ghi chú khác nhắc đến người này, ngoài các ô đã đổi ở trên
    changes: months.flatMap((m) => m.slots.flatMap((s) => Object.entries(s.notes ?? {})
      .filter(([col, text]) => !(s.planned?.[col] && s.planned[col] !== s[col])
        && (splitNames(s[col]).includes(name) || text.includes(name)))
      .map(([col, text]) => ({ slot: s, col, holder: s[col], text })))),
    edits: months.flatMap((m) => (m.edits ?? []).filter((e) => [...splitNames(e.from), ...splitNames(e.to)].includes(name))),
    planned: byRotation.has ? byRotation.n : null,
  };
}

// So trong cùng vòng tua của tháng đang xem. Người trực 1/2 không tính vào mức chênh.
export function groups(state, month, months) {
  const ref = state.months[month]?.queues ?? months.at(-1)?.queues ?? state.queues;
  const rate = new Map(state.doctors.map((d) => [d.name, d.rate ?? 1]));
  const seen = new Set();
  const out = WARD.map((col) => ({ col, rows: (ref[col] ?? []).map((n) => { seen.add(n); return figuresFor(state, months, n); }) }));
  const others = state.doctors.map((d) => d.name).filter((n) => !seen.has(n)).map((n) => figuresFor(state, months, n)).filter((r) => r.total);
  if (others.length) out.push({ col: 'other', rows: others });
  for (const g of out) {
    g.rows.forEach((r) => { r.half = rate.get(r.name) < 1; });
    const full = g.rows.filter((r) => !r.half);
    const range = (k) => (full.length ? [Math.min(...full.map((r) => r[k])), Math.max(...full.map((r) => r[k]))] : [0, 0]);
    const avg = (k) => (full.length ? full.reduce((sum, r) => sum + r[k], 0) / full.length : 0);
    g.total = { range: range('total'), avg: avg('total') };
    g.weekend = { range: range('weekend'), avg: avg('weekend') };
  }
  return out;
}
