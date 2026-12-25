import {
  WARD, LEAVE_LABEL, buildSlots, settingsOf, doctorMap, blockedLeave, isWeekend, splitNames, cloneMonth,
} from './common.js';
import { dayDiff, prevMonth, vn } from './dates.js';
import { score, total, findIssues } from './penalty.js';
import { tally } from './tally.js';

const REASONS = {
  consec: 'tránh trực cuối tuần liên tiếp', spread: 'cân bằng trực cuối tuần', fair: 'cân bằng trực cuối tuần',
  gap: 'giãn khoảng cách giữa hai buổi trực', sameDay: 'tránh trùng buổi', holiday: 'chia đều trực lễ',
  hmClash: 'tránh trùng trực can thiệp/nhịp', pair: 'ghép cặp siêu âm - can thiệp', away: 'người đang vắng',
};

export function contextFor(state, month) {
  const prev = state.months?.[prevMonth(month)];
  const ytdWeekend = new Map(tally(state, month.slice(0, 4), month).map((r) => [r.name, r.sat + r.sunHol]));
  return {
    settings: settingsOf(state), doctors: doctorMap(state),
    prevSlots: prev ? prev.slots.slice(-12) : [], ytdWeekend,
  };
}

const activeOn = (doc, date) => !doc || ((!doc.start || doc.start <= date) && (!doc.end || date <= doc.end));

// Cột "dự kiến": xoay tua thuần, bỏ lượt khi được cắt tua, người 1/2 bỏ cách lượt.
function rotate(ctx, m, col, cuts) {
  const queue = m.queues[col];
  if (!queue.length) return;
  let i = queue.indexOf(m.start[col]);
  const half = m.halfEnd;
  let last = m.start[col] || '';
  for (const slot of m.slots) {
    for (let tries = 0; tries < queue.length * 3; tries++) {
      i = (i + 1) % queue.length;
      const name = queue[i];
      const doc = ctx.doctors.get(name);
      if (!activeOn(doc, slot.date)) continue;
      const cut = cuts.find((c) => !c.used && c.name === name && c.from <= slot.date && slot.date <= c.to);
      if (cut) {
        cut.used = true;
        m.cuts.push({ name, queue: col, date: slot.date, reason: cut.reason });
        continue;
      }
      if ((doc?.rate ?? 1) < 1) {
        half[name] = !half[name];
        if (!half[name]) continue;
      }
      slot.planned[col] = slot[col] = name;
      last = name;
      break;
    }
  }
  m.stops[col] = last;
}

const note = (slot, col, text) => { slot.notes[col] = slot.notes[col] ? `${slot.notes[col]}; ${text}` : text; };

function swap(a, b, col, reason) {
  const x = a[col], y = b[col];
  a[col] = y; b[col] = x;
  note(a, col, `đổi cho ${x} ${reason}`);
  note(b, col, `đổi cho ${y} ${reason}`);
}

// Xếp cọc 1 khoa trùng ngày với cọc 1 BV.
function alignHospital(ctx, m, locked) {
  for (const item of m.inputs.bv || []) {
    const slot = m.slots.find((s) => s.date === item.date && (!item.shift || s.shift === item.shift));
    if (!slot) continue;
    slot.bv = item.name;
    if (!m.queues.c1.includes(item.name) || blockedLeave(m, ctx.settings, item.name, slot.date)) continue;
    if (slot.c1 !== item.name) {
      const options = m.slots
        .filter((s) => s.c1 === item.name && !locked.has(s.id))
        .filter((s) => !blockedLeave(m, ctx.settings, slot.c1, s.date))
        .sort((a, b) => Math.abs(dayDiff(slot.date, a.date)) - Math.abs(dayDiff(slot.date, b.date)));
      if (options.length) swap(slot, options[0], 'c1', 'để trực cọc 1 BV');
      else {
        // Hết lượt trong tua: nhận thêm buổi, người bị thay được trả lại tháng sau.
        const other = slot.c1;
        slot.c1 = item.name;
        note(slot, 'c1', `trực cọc 1 BV, thay ${other}`);
        if (other) {
          m.debts.push({ name: other, queue: 'c1', month: m.month, count: 1, reason: `${item.name} trực thay (cọc 1 BV)` });
          m.debts.push({ name: item.name, queue: 'c1', month: m.month, count: -1, reason: `trực thay ${other}` });
        }
      }
    }
    locked.add(slot.id);
  }
}

// Chuyển người đang vắng sang buổi khác; hết chỗ đổi thì người khác trực thay và ghi sổ bù.
function moveAbsent(ctx, m, col, locked, frozen = new Set()) {
  for (const slot of m.slots) {
    if (frozen.has(slot.id)) continue;
    const name = slot[col];
    const leave = name && blockedLeave(m, ctx.settings, name, slot.date);
    if (!leave) continue;
    const reason = `${LEAVE_LABEL[leave.type] || 'bận'} ${vn(leave.from)}${leave.to && leave.to !== leave.from ? '-' + vn(leave.to) : ''}`;
    let best = null;
    for (const other of m.slots) {
      const o = other[col];
      if (!o || o === name || frozen.has(other.id) || (col === 'c1' && locked.has(other.id))) continue;
      if (blockedLeave(m, ctx.settings, name, other.date) || blockedLeave(m, ctx.settings, o, slot.date)) continue;
      const trial = cloneMonth(m);
      const a = trial.slots.find((s) => s.id === slot.id), b = trial.slots.find((s) => s.id === other.id);
      [a[col], b[col]] = [b[col], a[col]];
      const cost = total(score(ctx, trial)) + Math.abs(dayDiff(slot.date, other.date)) * 0.2
        + (isWeekend(slot) !== isWeekend(other) ? 3 : 0);
      if (!best || cost < best.cost) best = { other, cost };
    }
    if (best) {
      swap(slot, best.other, col, `(${name} ${reason})`);
      continue;
    }
    const load = (n) => m.slots.filter((s) => s[col] === n).length;
    const sub = m.queues[col]
      .filter((n) => n !== name && !blockedLeave(m, ctx.settings, n, slot.date))
      .sort((a, b) => load(a) - load(b))[0];
    if (!sub) continue;
    slot[col] = sub;
    note(slot, col, `trực thay ${name} (${reason})`);
    m.debts.push({ name, queue: col, month: m.month, count: 1, reason });
    m.debts.push({ name: sub, queue: col, month: m.month, count: -1, reason: `trực thay ${name}` });
  }
}

// Người còn nợ trực được nhận thêm một buổi của người đang trực nhiều nhất.
function payDebts(ctx, m, owed, locked) {
  for (const { name, queue: col, count } of owed) {
    if (count <= 0 || !m.queues[col]?.includes(name)) continue;
    for (let k = 0; k < count; k++) {
      const load = (n) => m.slots.filter((s) => s[col] === n).length;
      let best = null;
      for (const slot of m.slots) {
        if (!slot[col] || slot[col] === name || (col === 'c1' && locked.has(slot.id))) continue;
        if (blockedLeave(m, ctx.settings, name, slot.date)) continue;
        const trial = cloneMonth(m);
        trial.slots.find((s) => s.id === slot.id)[col] = name;
        const cost = total(score(ctx, trial)) - 10 * load(slot[col]);
        if (!best || cost < best.cost) best = { slot, cost };
      }
      if (!best) break;
      note(best.slot, col, `${name} trực bù, thay ${best.slot[col]}`);
      best.slot[col] = name;
      m.debts.push({ name, queue: col, month: m.month, count: -1, reason: 'đã trực bù' });
    }
  }
}

// Đổi chỗ từng cặp trong cùng vòng tua khi điểm vi phạm giảm.
function balance(ctx, m, locked) {
  const CHANGE_COST = 3;
  for (let round = 0; round < 60; round++) {
    const now = score(ctx, m);
    const flagged = new Set(findIssues(ctx, m).map((i) => i.slotId));
    let best = null;
    for (const col of WARD) {
      for (let i = 0; i < m.slots.length; i++) {
        for (let j = i + 1; j < m.slots.length; j++) {
          const a = m.slots[i], b = m.slots[j];
          if (!a[col] || !b[col] || a[col] === b[col]) continue;
          if (col === 'c1' && (locked.has(a.id) || locked.has(b.id))) continue;
          // Đổi giữa hai ngày thường không có lỗi thì điểm không đổi: bỏ qua cho nhanh.
          if (!isWeekend(a) && !isWeekend(b) && !flagged.has(a.id) && !flagged.has(b.id)) continue;
          [a[col], b[col]] = [b[col], a[col]];
          const next = score(ctx, m);
          [a[col], b[col]] = [b[col], a[col]];
          const gain = total(now) - total(next) - CHANGE_COST;
          if (gain <= 0) continue;
          // Chỉ để ghép cặp thì chỉ đổi buổi gần nhau cùng loại (không kéo ngày thường sang cuối tuần).
          const otherGain = (total(now) - (now.pair || 0)) - (total(next) - (next.pair || 0));
          if (otherGain <= 0 && (Math.abs(dayDiff(a.date, b.date)) > 2 || isWeekend(a) !== isWeekend(b))) continue;
          if (!best || gain > best.gain) {
            const why = Object.keys(now).sort((x, y) => (now[y] - (next[y] || 0)) - (now[x] - (next[x] || 0)))[0];
            best = { a, b, col, gain, why };
          }
        }
      }
    }
    if (!best) break;
    swap(best.a, best.b, best.col, `để ${REASONS[best.why] || 'cân bằng'}`);
  }
}

// Đổi trong một tháng đã xếp khi có người vắng đột xuất: chỉ động vào các buổi từ ngày `from`.
export function adjust(state, month, absences, from) {
  const m = cloneMonth(state.months[month]);
  const ctx = contextFor(state, month);
  const frozen = new Set(m.slots.filter((s) => s.date < from).map((s) => s.id));
  const locked = new Set(m.slots.filter((s) => s.bv && s.bv === s.c1).map((s) => s.id));
  const before = cloneMonth(m).slots;
  // Loại 'khac' luôn chặn, không xét hạn nộp công văn.
  const added = absences.map((a) => ({ type: 'khac', ...a, to: a.to || a.from, submitted: '' }));
  m.inputs.leaves.push(...added.map((a) => ({ ...a, type: a.type === 'viecrieng' ? 'khac' : a.type })));
  for (const col of WARD) moveAbsent(ctx, m, col, locked, frozen);

  const attention = [];
  for (const slot of m.slots) {
    if (frozen.has(slot.id)) continue;
    if (slot.tee && blockedLeave(m, ctx.settings, slot.tee, slot.date)) {
      const load = (n) => m.slots.filter((s) => s.tee === n).length;
      const sub = (m.queues.tee || [])
        .filter((n) => !blockedLeave(m, ctx.settings, n, slot.date))
        .sort((a, b) => load(a) - load(b))[0] || '';
      note(slot, 'tee', `thay ${slot.tee} (bận)`);
      slot.tee = sub;
    }
    for (const col of ['bv', 'canthiep', 'nhip']) {
      for (const name of splitNames(slot[col])) {
        if (blockedLeave(m, ctx.settings, name, slot.date)) attention.push({ date: slot.date, col, name });
      }
    }
  }
  const changes = [];
  m.slots.forEach((slot, i) => {
    for (const col of [...WARD, 'tee']) {
      if (slot[col] !== before[i][col]) changes.push({ date: slot.date, shift: slot.shift, col, from: before[i][col], to: slot[col] });
    }
  });
  return { month: m, changes, attention };
}

// Siêu âm thực quản: chia đều, ưu tiên người nghỉ lâu nhất.
function fillTee(ctx, m) {
  const queue = m.queues.tee || [];
  const count = new Map(queue.map((n) => [n, 0]));
  const last = new Map(queue.map((n) => [n, -99]));
  m.slots.forEach((slot, idx) => {
    const pick = queue
      .filter((n) => !blockedLeave(m, ctx.settings, n, slot.date) && activeOn(ctx.doctors.get(n), slot.date))
      .sort((a, b) => (count.get(a) - count.get(b)) || (last.get(a) - last.get(b)))[0];
    if (!pick) return;
    slot.tee = pick;
    count.set(pick, count.get(pick) + 1);
    last.set(pick, idx);
  });
}

export function fillWeekly(m) {
  for (const w of m.inputs.weeks || []) {
    for (const s of m.slots) {
      if (w.from <= s.date && s.date <= w.to) s[w.type] = w.names.filter(Boolean).join(' - ');
    }
  }
}

export function generate(state, month, inputs = {}, setup = {}) {
  const ctx = contextFor(state, month);
  const owed = setup.balance || ledger(state, month);
  const m = {
    month, status: 'draft',
    queues: cloneMonth(setup.queues || state.queues),
    start: { c1: '', c2: '', hm: '', tee: '', ...(setup.start || {}) },
    halfStart: { ...(setup.half || {}) }, halfEnd: { ...(setup.half || {}) },
    inputs: { bv: [], weeks: [], leaves: [], cuts: [], ...inputs },
    slots: buildSlots(month, ctx.settings.holidays),
    cuts: [], debts: [], stops: {},
  };
  fillWeekly(m);

  const first = m.slots[0].date, end = m.slots[m.slots.length - 1].date;
  const cuts = [];
  for (const w of m.inputs.weeks) {
    if (w.type !== 'canthiep') continue;
    for (const name of w.names) cuts.push({ name, from: w.from, to: w.to, reason: 'trực can thiệp' });
  }
  for (const c of m.inputs.cuts || []) cuts.push({ from: first, to: end, reason: 'cắt tua', ...c });
  // Ai đã trực thay tháng trước (số dư âm) được cắt một lượt.
  for (const row of owed) {
    for (let k = 0; k < -row.count; k++) {
      cuts.push({ name: row.name, from: first, to: end, reason: 'đã trực thay tháng trước' });
      m.debts.push({ name: row.name, queue: row.queue, month, count: 1, reason: 'đã được cắt tua' });
    }
  }

  for (const col of WARD) rotate(ctx, m, col, cuts);
  const locked = new Set();
  alignHospital(ctx, m, locked);
  for (const col of WARD) moveAbsent(ctx, m, col, locked);
  payDebts(ctx, m, owed, locked);
  balance(ctx, m, locked);
  fillTee(ctx, m);
  return m;
}

// Số dư sổ bù trước tháng đang xếp: dương là còn nợ buổi trực, âm là đã trực thay.
export function ledger(state, month) {
  const sum = new Map();
  const rows = [
    ...Object.values(state.months || {}).flatMap((m) => m.debts || []),
    ...(state.debts || []), // dòng nhập tay
  ];
  for (const d of rows) {
    if (d.month >= month) continue;
    const queue = d.queue || ['c1', 'c2', 'hm'].find((q) => state.queues?.[q]?.includes(d.name));
    const key = `${d.name}|${queue}`;
    sum.set(key, (sum.get(key) || 0) + (d.count ?? 1));
  }
  return [...sum].filter(([, c]) => c !== 0)
    .map(([key, count]) => ({ name: key.split('|')[0], queue: key.split('|')[1], count }));
}

export { splitNames };
