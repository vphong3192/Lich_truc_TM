// Đổi tay một ô trong lịch: cảnh báo theo quy tắc và lưu dấu vết.
import { COL_LABEL, WARD, splitNames, cloneMonth, doctorMap, settingsOf } from './common.js';
import { check } from './check.js';
import { tally } from './tally.js';
import { vn } from './dates.js';

const SINGLE = ['c1', 'c2', 'hm', 'tee'];
const key = (i) => (i.code === 'spread' ? `spread|${i.col}|${i.message}` : [i.code, i.slotId, i.col, i.name].join('|'));

function withName(monthObj, slotId, col, name) {
  const m = cloneMonth(monthObj);
  const slot = m.slots.find((s) => s.id === slotId);
  if (!slot) throw new Error('Không tìm thấy buổi trực cần đổi');
  slot[col] = name;
  return { m, slot };
}

// Cảnh báo nếu đặt `name` vào ô (slotId, col) của tháng `monthObj`. Không sửa gì. Trả về
// [{level:'error'|'warn'|'info', code, slotId, col, name, message}], nặng đứng trước.
export function checkChange(state, monthObj, slotId, col, name) {
  const { m, slot } = withName(monthObj, slotId, col, name);
  const old = monthObj.slots.find((s) => s.id === slotId)[col] || '';
  const before = new Set(check(state, monthObj).map(key));
  const out = check(state, m).filter((i) => !before.has(key(i)) || (i.slotId === slotId && i.col === col));
  const add = (level, code, message) => out.push({ level, code, message, slotId, col, name });
  if (!name) return out;

  const doctors = doctorMap(state);
  const queues = m.queues || state.queues;
  const inRotation = (n) => ['c1', 'c2', 'hm', 'tee'].some((q) => queues[q]?.includes(n));
  const nhipTeam = settingsOf(state).nhipTeam || [];
  for (const n of splitNames(name)) {
    const doc = doctors.get(n);
    if (!doc) { add('warn', 'unknown', `${n} không có trong danh sách bác sĩ`); continue; }
    if (doc.start && slot.date < doc.start) add('warn', 'inactive', `${n} chưa vào tua (từ ${vn(doc.start)})`);
    if (doc.end && slot.date > doc.end) add('warn', 'inactive', `${n} đã nghỉ tua`);
    if (col !== 'bv' && doc.bv && !inRotation(n)) add('warn', 'bvOnly', `${n} chỉ trực cọc 1 BV`);
    if (col === 'nhip' && nhipTeam.length && !nhipTeam.includes(n)) add('warn', 'nhipTeam', `${n} không thuộc nhóm cấp cứu nhịp`);
  }
  const doc = doctors.get(name);
  if (SINGLE.includes(col) && queues[col]?.length && !queues[col].includes(name)) {
    add('warn', 'queue', `${name} không thuộc ${col === 'tee' ? 'danh sách SA thực quản' : `vòng ${COL_LABEL[col]}`}`);
  }
  if (col === 'bv') {
    if (doc && !doc.bv) add('warn', 'queue', `${name} không thuộc danh sách trực cọc 1 BV`);
    if (name !== old) add('warn', 'bvSchedule', 'Cọc 1 BV theo lịch bệnh viện giao, chỉ đổi khi bệnh viện đổi');
  }
  const sameDay = m.slots.filter((s) => s.date === slot.date);
  if ((col === 'tee' && sameDay.some((s) => s.hm === name)) || (col === 'hm' && sameDay.some((s) => s.tee === name))) {
    add('warn', 'teeHm', `${name} vừa trực Hoàng Mai vừa SA thực quản cùng ngày`);
  }
  if (col === 'c1' || col === 'c2') {
    const a = doctors.get(slot.c1), b = doctors.get(slot.c2);
    if (a?.group && a.group === b?.group) add('warn', 'pair', `Cọc 1 và cọc 2 cùng nhóm ${a.group}, nên ghép 1 can thiệp + 1 siêu âm`);
  }
  if (col === 'tee' && doc?.consultant) add('info', 'consultant', `${name} trực SA thực quản cần ${doc.consultant} tham vấn`);
  if (WARD.includes(col) && doc?.companion) add('info', 'companion', `${name} có ${doc.companion} trực cùng`);
  // Công bằng: đổi xong người này có trực nhiều hơn mọi người cùng vòng không.
  if (WARD.includes(col) && queues[col]?.includes(name) && old !== name) {
    const month = m.month;
    const totals = new Map(tally({ doctors: state.doctors, months: { [month]: m } }, month.slice(0, 4))
      .map((r) => [r.name, r.total]));
    const peers = queues[col].filter((n) => n !== name).map((n) => totals.get(n) || 0);
    const mine = totals.get(name) || 0;
    if (peers.length && mine > Math.max(...peers)) {
      add('warn', 'load', `${name} sẽ trực ${mine} buổi trong tháng, nhiều nhất vòng ${COL_LABEL[col]} (người khác nhiều nhất ${Math.max(...peers)})`);
    }
  }
  const rank = { error: 0, warn: 1, info: 2 };
  return out.sort((a, b) => rank[a.level] - rank[b.level]);
}

const reverseOf = (from, to) => `${from || 'bỏ trống'} thay ${to || 'ô trống'} (đổi tay`;
const clean = (v) => String(v || '').replace(/\s*\|\s*/g, ' / ').trim().slice(0, 300);

// Đổi ô và ghi lại ai đổi, đổi gì, vì sao. Trả về { month, record }.
// name giữ nguyên người cũ nghĩa là chỉ sửa lý do của ô đó.
export function applyChange(monthObj, { slotId, col, name, note = '', by = '', warnings = [] }) {
  const from = monthObj.slots.find((s) => s.id === slotId)?.[col] || '';
  const { m, slot } = withName(monthObj, slotId, col, name);
  const old = slot.notes?.[col] || '';
  // Giao diện có thể gửi kèm ghi chú cũ trong ô nhập: chỉ lấy phần mới.
  const added = note.startsWith(old) && old && name !== from ? note.slice(old.length).replace(/^[;\s]+/, '') : note;
  const record = {
    at: new Date().toISOString(), by, date: slot.date, shift: slot.shift, col, from, to: name,
    reason: clean(added), warnings: warnings.filter((w) => w.level !== 'info').map((w) => w.message).join('; '),
  };
  slot.notes = { ...slot.notes };
  if (name === from) {
    if (record.reason) slot.notes[col] = record.reason; else delete slot.notes[col];
  } else if (old.lastIndexOf(reverseOf(from, name)) >= 0 && !old.slice(old.lastIndexOf(reverseOf(from, name))).includes('; ')) {
    // Đổi ngược đúng lần vừa rồi (hoàn tác): bỏ dòng ghi chú của lần đó.
    const rest = old.slice(0, old.lastIndexOf(reverseOf(from, name))).replace(/;\s*$/, '');
    if (rest) slot.notes[col] = rest; else delete slot.notes[col];
    record.reason = record.reason || 'đổi lại như cũ';
  } else {
    const text = `${name || 'bỏ trống'} thay ${from || 'ô trống'} (đổi tay${record.reason && record.reason !== old ? `: ${record.reason}` : ', chưa ghi lý do'})`;
    slot.notes[col] = old ? `${old}; ${text}` : text;
  }
  if (col === 'bv') {
    m.inputs.bv = (m.inputs.bv || []).filter((b) => !(b.date === slot.date && (b.shift || '') === slot.shift));
    if (name) m.inputs.bv.push({ date: slot.date, shift: slot.shift, name });
  }
  (m.edits ||= []).push(record);
  return { month: m, record };
}
