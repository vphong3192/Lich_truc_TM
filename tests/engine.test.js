import test from 'node:test';
import assert from 'node:assert/strict';
import { generate, check, newMonthSetup, ledger, adjust } from '../js/core/index.js';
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

test('nghỉ cả tháng thì có người trực thay và ghi sổ bù', () => {
  const state = makeState();
  const leaves = [{ name: 'A1', from: '2027-01-01', to: '2027-01-31', type: 'dihoc' }];
  state.months['2027-01'] = generate(state, '2027-01', { ...none(), leaves });
  assert.ok(ledger(state, '2027-02').some((r) => r.name === 'A1' && r.count > 0));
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
