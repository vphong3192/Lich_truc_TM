import test from 'node:test';
import assert from 'node:assert/strict';
import { generate, check, newMonthSetup, ledger, adjust, checkChange, applyChange } from '../js/core/index.js';
import { createStore } from '../js/data/api.js';
import { stateToTables, tablesToState, isoDate, TAB } from '../js/data/sheet.js';

const names = (p, n) => Array.from({ length: n }, (_, i) => `${p}${i + 1}`);
const makeState = () => ({
  doctors: [...names('A', 12), ...names('B', 13), ...names('C', 12), ...names('T', 8)]
    .map((name) => ({ name, rate: name === 'B5' ? 0.5 : 1 })),
  queues: { c1: names('A', 12), c2: names('B', 13), hm: names('C', 12), tee: names('T', 8) },
  settings: { holidays: ['2027-01-01'], sitePairs: [['B2', 'C2']] },
  months: {},
});
const none = () => ({ bv: [], weeks: [], leaves: [], cuts: [] });

test('Chủ nhật và ngày lễ chia hai buổi', () => {
  const m = generate(makeState(), '2027-01', none());
  assert.equal(m.slots.length, 31 + 5 + 1);
  assert.ok(m.slots.every((s) => s.c1 && s.c2 && s.hm && s.tee));
});

test('xoay tua theo thứ tự và người 1/2 bỏ cách lượt', () => {
  const m = generate(makeState(), '2027-01', none());
  assert.deepEqual(m.slots.slice(0, 13).map((s) => s.planned.c1), [...names('A', 12), 'A1']);
  const planned = m.slots.map((s) => s.planned.c2);
  const count = (n) => planned.filter((x) => x === n).length;
  assert.ok(count('B5') <= Math.ceil(count('B4') / 2));
});

test('trực can thiệp được bỏ lượt trong tuần đó', () => {
  const inputs = { ...none(), weeks: [{ type: 'canthiep', from: '2027-01-01', to: '2027-01-03', names: ['A2'] }] };
  const m = generate(makeState(), '2027-01', inputs);
  assert.deepEqual(m.slots.slice(0, 3).map((s) => s.planned.c1), ['A1', 'A3', 'A4']);
  assert.equal(m.cuts[0].name, 'A2');
});

test('người đi công tác không bị xếp, số buổi giữ nguyên', () => {
  const leaves = [{ name: 'A1', from: '2027-01-01', to: '2027-01-05', type: 'congtac', submitted: '2026-12-10' }];
  const state = makeState();
  const m = generate(state, '2027-01', { ...none(), leaves });
  assert.ok(m.slots.every((s) => !(s.c1 === 'A1' && s.date <= '2027-01-05')));
  const planned = m.slots.filter((s) => s.planned.c1 === 'A1').length;
  assert.equal(m.slots.filter((s) => s.c1 === 'A1').length, planned);
  assert.deepEqual(check(state, m).filter((i) => i.level === 'error'), []);
});

test('nộp công văn sau ngày 15 thì không tự hoãn, chỉ cảnh báo', () => {
  const leaves = [{ name: 'A1', from: '2027-01-01', to: '2027-01-31', type: 'congtac', submitted: '2026-12-20' }];
  const state = makeState();
  const m = generate(state, '2027-01', { ...none(), leaves });
  assert.ok(check(state, m).some((i) => i.code === 'selfSwap'));
});

test('cọc 1 khoa trùng ngày với cọc 1 BV', () => {
  const bv = [{ date: '2027-01-08', shift: '', name: 'A3' }];
  const m = generate(makeState(), '2027-01', { ...none(), bv });
  const slot = m.slots.find((s) => s.date === '2027-01-08');
  assert.equal(slot.c1, 'A3');
  assert.equal(slot.bv, 'A3');
});

test('nghỉ cả tháng thì cắt lượt, tháng sau không phải trực bù', () => {
  const state = makeState();
  const leaves = [{ name: 'A1', from: '2027-01-01', to: '2027-01-31', type: 'dihoc' }];
  state.months['2027-01'] = generate(state, '2027-01', { ...none(), leaves });
  assert.ok(state.months['2027-01'].slots.every((s) => s.c1 !== 'A1'));
  assert.deepEqual(ledger(state, '2027-02').filter((r) => r.name === 'A1'), []);
});

test('tháng sau nối tiếp và đổi cơ sở theo cặp', () => {
  const state = makeState();
  state.months['2027-01'] = generate(state, '2027-01', none());
  const setup = newMonthSetup(state, '2027-02');
  assert.equal(setup.queues.c2[1], 'C2');
  assert.equal(setup.queues.hm[1], 'B2');
  assert.equal(setup.start.c1, state.months['2027-01'].stops.c1);
  state.months['2027-02'] = { month: '2027-02', stops: {}, slots: [] };
  assert.equal(newMonthSetup(state, '2027-03').start.c1, state.months['2027-01'].stops.c1);
});

test('ghi ra Sheet rồi đọc lại giữ nguyên lịch và dữ liệu xếp tháng sau', () => {
  const state = makeState();
  const leaves = [{ name: 'A1', from: '2027-01-05', to: '2027-01-07', type: 'congtac', submitted: '2026-12-10', note: 'đi họp' }];
  const bv = [{ date: '2027-01-08', shift: '', name: 'A3' }];
  state.months['2027-01'] = generate(state, '2027-01', { ...none(), leaves, bv });
  const back = tablesToState(stateToTables(state));
  const a = state.months['2027-01'], b = back.months['2027-01'];
  for (const key of ['bv', 'c1', 'c2', 'hm', 'tee', 'planned', 'notes']) {
    assert.deepEqual(b.slots.map((s) => s[key]), a.slots.map((s) => s[key]), key);
  }
  assert.deepEqual(b.inputs.leaves, leaves);
  assert.deepEqual(back.queues, state.queues);
  assert.deepEqual(back.settings, { ...back.settings, ...state.settings });
  assert.deepEqual(newMonthSetup(back, '2027-02'), newMonthSetup(state, '2027-02'));
});

test('đọc được ngày do Sheet tự định dạng', () => {
  assert.equal(isoDate('5/1/2027'), '2027-01-05');
  assert.equal(isoDate(46388), '2027-01-01');
  assert.equal(isoDate('2027-01-05'), '2027-01-05');
  assert.equal(TAB.month('2027-01'), 'Lịch 2027-01');
});

test('vắng đột xuất chỉ đổi các buổi từ ngày bắt đầu, số buổi mỗi người giữ nguyên', () => {
  const state = makeState();
  state.months['2027-01'] = generate(state, '2027-01', none());
  const before = state.months['2027-01'].slots;
  const target = before.find((s) => s.date >= '2027-01-15');
  const absent = target.c1;
  const { month, changes } = adjust(state, '2027-01', [{ name: absent, from: target.date, to: target.date }], '2027-01-15');
  assert.ok(changes.length >= 2);
  assert.ok(changes.every((c) => c.date >= '2027-01-15'));
  assert.notEqual(month.slots.find((s) => s.id === target.id).c1, absent);
  const count = (slots) => slots.filter((s) => s.c1 === absent).length;
  assert.equal(count(month.slots), count(before));
});

test('ghi chú ghi ra Sheet và đọc lại nguyên vẹn', () => {
  const state = makeState();
  state.comments = [{ id: 'a1', at: '2027-01-02T03:00:00.000Z', author: 'x@y.z', name: 'A1', from: '2027-01-05',
    to: '2027-01-06', text: '=nghỉ gấp', status: 'moi', reply: '' }];
  assert.deepEqual(tablesToState(stateToTables(state)).comments, state.comments);
});

test('cắt tua được giữ qua Google Sheet', () => {
  const state = makeState();
  state.months['2027-02'] = generate(state, '2027-02', { ...none(), cuts: [{ name: 'B2', reason: 'lý do thử' }] });
  const cuts = state.months['2027-02'].cuts;
  assert.equal(cuts.length, 1);
  assert.deepEqual(tablesToState(stateToTables(state)).months['2027-02'].cuts, cuts);
});

test('công văn nộp sau hạn chỉ được hoãn khi là việc gấp đã đồng ý', () => {
  const late = { name: 'A1', from: '2027-02-01', to: '2027-02-28', type: 'congtac', submitted: '2027-01-20' };
  const free = generate(makeState(), '2027-02', { ...none(), leaves: [late] });
  assert.ok(free.slots.some((s) => s.c1 === 'A1'));
  const state = makeState();
  state.months['2027-02'] = generate(state, '2027-02', { ...none(), leaves: [{ ...late, urgent: true }] });
  assert.ok(state.months['2027-02'].slots.every((s) => s.c1 !== 'A1'));
  const back = tablesToState(stateToTables(state)).months['2027-02'].inputs.leaves;
  assert.equal(back[0].urgent, true);
});

test('đổi tay: cảnh báo theo quy tắc, lưu dấu vết, giữ qua Google Sheet', () => {
  const state = makeState();
  state.months['2027-02'] = generate(state, '2027-02', { ...none(), leaves: [{ name: 'A1', from: '2027-02-01', to: '2027-02-28', type: 'tang' }] });
  const m = state.months['2027-02'];
  const slot = m.slots[3];
  const away = checkChange(state, m, slot.id, 'c1', 'A1');
  assert.equal(away[0].level, 'error');
  assert.ok(checkChange(state, m, slot.id, 'c1', 'B1').some((w) => w.code === 'queue'));
  assert.ok(checkChange(state, m, slot.id, 'c1', slot.c2).some((w) => w.code === 'sameDay'));
  assert.equal(state.months['2027-02'].slots[3].c1, slot.c1);
  const { month, record } = applyChange(m, { slotId: slot.id, col: 'c1', name: 'A1', note: 'thử | lý do', warnings: away });
  assert.equal(record.from, slot.c1);
  assert.match(month.slots[3].notes.c1, /A1 thay .* \(đổi tay: thử \/ lý do\)/);
  state.months['2027-02'] = month;
  const back = tablesToState(stateToTables(state)).months['2027-02'];
  assert.deepEqual(back.edits, month.edits);
  assert.equal(back.slots[3].c1, 'A1');
});

test('không ghi đè ô người khác vừa đổi', async () => {
  const mem = new Map();
  globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  const state = makeState();
  state.months['2027-02'] = generate(state, '2027-02', none());
  const store = createStore();
  if (store.mode !== 'local') return;
  await store.save(state);
  const s = state.months['2027-02'].slots[0];
  const base = { month: '2027-02', slotId: s.id, col: 'c1', prev: s.c1 };
  await store.saveCell({ ...base, name: 'A5' });
  await assert.rejects(store.saveCell({ ...base, name: 'A6' }), { code: 'conflict' });
  assert.equal((await store.load()).months['2027-02'].slots[0].c1, 'A5');
  delete globalThis.localStorage;
});

test('sửa tab Vòng tua có tác dụng từ lần xếp sau, không lệch chỗ dừng', () => {
  const state = makeState();
  state.months['2027-01'] = generate(state, '2027-01', none());
  state.queues = state.months['2027-01'].queues;
  const stop = state.months['2027-01'].stops.c2;
  // Người dừng tại ở cọc 2 được chuyển lên cọc 1.
  const queues = JSON.parse(JSON.stringify(state.queues));
  const at = queues.c2.indexOf(stop);
  const prevPerson = queues.c2[(at - 1 + queues.c2.length) % queues.c2.length];
  queues.c2.splice(at, 1);
  queues.c1.push(stop);
  state.queues = queues;
  const setup = newMonthSetup(state, '2027-02');
  assert.ok(setup.queues.c1.includes(stop) && !setup.queues.c2.includes(stop));
  assert.equal(setup.start.c2, prevPerson);
});

test('người được miễn cắt tua vẫn giữ lượt', () => {
  const inputs = { ...none(), weeks: [{ type: 'canthiep', from: '2027-01-01', to: '2027-01-03', names: ['A2'] }],
    noCuts: [{ name: 'A2', reason: 'mới vào vòng' }] };
  const m = generate(makeState(), '2027-01', inputs);
  assert.deepEqual(m.slots.slice(0, 3).map((s) => s.planned.c1), ['A1', 'A2', 'A3']);
  assert.equal(m.cuts.length, 0);
  assert.ok(m.slots.some((s) => s.notes.c1?.includes('không cắt tua')));
});

test('người thiếu cuối tuần tháng trước được bù ở tháng sau', () => {
  const state = makeState();
  const jan = generate(state, '2027-01', none());
  const weekend = (s) => s.holiday || [0, 6].includes(new Date(`${s.date}T00:00:00Z`).getUTCDay());
  for (const s of jan.slots) if (weekend(s) && s.c1 === 'A6') s.c1 = jan.slots.find((x) => !weekend(x) && x.c1 !== 'A6').c1;
  state.months['2027-01'] = jan;
  const feb = generate(state, '2027-02', none());
  assert.ok(feb.slots.some((s) => weekend(s) && s.c1 === 'A6'));
});

test('vắng từ 2 tuần thì cắt, không ghi nợ; vắng ngắn thì giữ lượt', () => {
  const long = [{ name: 'A2', from: '2027-02-01', to: '2027-02-20', type: 'dihoc' }];
  const m = generate(makeState(), '2027-02', { ...none(), leaves: long });
  assert.ok(m.cuts.some((c) => c.name === 'A2' && c.reason.startsWith('vắng dài')));
  assert.equal(m.debts.filter((d) => d.name === 'A2').length, 0);
  assert.ok(m.slots.every((s) => !(s.c1 === 'A2' && s.date <= '2027-02-20')));
});

test('cọc 1 hoặc cọc 2 làm được SA thực quản thì kiêm; buổi bốc thăm Tết giữ nguyên', () => {
  const state = makeState();
  state.queues.tee = ['A3', 'B3', 'T1'];
  const fixed = [{ date: '2027-02-07', shift: 'D', col: 'c1', name: 'A9' }];
  const m = generate(state, '2027-02', { ...none(), fixed });
  for (const s of m.slots) {
    const able = [s.c1, s.c2].filter((n) => state.queues.tee.includes(n));
    if (able.length) assert.ok(able.includes(s.tee), s.id);
  }
  const tet = m.slots.find((s) => s.id === '2027-02-07D');
  assert.equal(tet.c1, 'A9');
  const free = m.slots.filter((s) => s.id !== tet.id).map((s) => s.planned.c1).slice(0, 12);
  assert.equal(new Set(free).size, 12);
});

test('hoàn tác trả ghi chú về như trước nhưng vẫn lưu lịch sử', () => {
  const m = generate(makeState(), '2027-02', none());
  const s = m.slots[2];
  const one = applyChange(m, { slotId: s.id, col: 'c1', name: 'A9', note: 'thử' }).month;
  const two = applyChange(one, { slotId: s.id, col: 'c1', name: s.c1, note: '' }).month;
  assert.equal(two.slots[2].notes.c1, s.notes.c1);
  assert.equal(two.edits.length, 2);
});
