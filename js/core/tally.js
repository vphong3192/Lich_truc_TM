import { WARD } from './common.js';
import { weekday } from './dates.js';

// Tổng hợp cả năm. `before`: chỉ tính các tháng trước tháng này.
export function tally(state, year, before = '9999-99') {
  const rows = new Map();
  const row = (name) => {
    if (!rows.has(name)) rows.set(name, { name, total: 0, sat: 0, sunHol: 0, bv: 0 });
    return rows.get(name);
  };
  for (const d of state.doctors || []) row(d.name);
  for (const m of Object.values(state.months || {})) {
    if (!m.month.startsWith(String(year)) || m.month >= before) continue;
    for (const s of m.slots) {
      if (s.bv) row(s.bv).bv++;
      const names = new Set(['bv', ...WARD].map((c) => s[c]).filter(Boolean));
      for (const name of names) {
        const r = row(name);
        r.total++;
        if (s.holiday || weekday(s.date) === 0) r.sunHol++;
        else if (weekday(s.date) === 6) r.sat++;
      }
    }
  }
  return [...rows.values()];
}
