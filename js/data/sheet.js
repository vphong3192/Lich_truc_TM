// Chuyển qua lại giữa state và các tab của Google Sheet. Web app và công cụ xếp lịch dùng chung.
import { DEFAULT_SETTINGS, COL_LABEL } from '../core/common.js';
import { tally } from '../core/tally.js';
import { daysInMonth } from '../core/dates.js';

export const TAB = {
  doctors: 'Bác sĩ', queues: 'Vòng tua', settings: 'Cấu hình', months: 'Tháng',
  leaves: 'Công tác - nghỉ', debts: 'Sổ bù', comments: 'Ghi chú', cuts: 'Cắt tua', edits: 'Sửa tay', month: (m) => `Lịch ${m}`, summary: (y) => `Tổng hợp ${y}`,
};
const STATUS = { draft: 'dự thảo', review: 'chờ duyệt', approved: 'đã duyệt', final: 'đã chốt' };
const LEAVE = {
  congtac: 'công tác', dihoc: 'đi học', cuoihoi: 'cưới hỏi', tang: 'tang', viecrieng: 'việc riêng', khac: 'khác',
};
const SHIFT = { D: 'ngày', N: 'đêm' };
const QUEUES = ['c1', 'c2', 'hm', 'tee'];
const SETTING_ROWS = [
  ['holidays', 'Ngày lễ (yyyy-mm-dd, cách nhau dấu phẩy)'], ['minGapDays', 'Số ngày tối thiểu giữa hai buổi'],
  ['maxConsecWeekends', 'Tối đa cuối tuần liên tiếp'], ['weekendSpread', 'Chênh lệch cuối tuần cho phép'],
  ['leaveDeadlineDay', 'Hạn nộp công văn (ngày của tháng trước)'], ['sitePairs', 'Cặp đổi cơ sở hàng tháng (A=B; C=D)'],
  ['nhipTeam', 'Nhóm cấp cứu nhịp (cách nhau dấu phẩy)'],
];
const LICH_HEADER = ['Ngày', 'Buổi', 'Lễ', 'Cọc 1 BV', 'Cọc 1', 'Cọc 2', 'Hoàng Mai', 'SA thực quản',
  'Can thiệp', 'Cấp cứu nhịp', 'Dự kiến cọc 1', 'Dự kiến cọc 2', 'Dự kiến Hoàng Mai', 'Ghi chú'];
const LICH_COLS = ['bv', 'c1', 'c2', 'hm', 'tee', 'canthiep', 'nhip'];

export const COMMENT_HEADER = ['Mã', 'Thời gian', 'Người ghi', 'Bác sĩ', 'Từ ngày', 'Đến ngày', 'Nội dung',
  'Trạng thái', 'Kết quả xử lý'];
const COMMENT_STATUS = { moi: 'chờ xử lý', daxep: 'đã xử lý' };
export const commentRow = (n) => [n.id, n.at, n.author || '', n.name || '', n.from || '', n.to || '', n.text,
  COMMENT_STATUS[n.status] || COMMENT_STATUS.moi, n.reply || ''];

const invert = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [v, k]));
const str = (v) => (v === undefined || v === null ? '' : String(v).trim().normalize('NFC'));
const num = (v, fallback) => (str(v) === '' ? fallback : Number(str(v).replace(',', '.')));
const list = (v) => str(v).split(/\s*[,;]\s*/).filter(Boolean);

// Sheet có thể tự đổi chuỗi ngày thành ngày: nhận cả yyyy-mm-dd, d/m/yyyy và số serial.
export function isoDate(v) {
  if (typeof v === 'number') return new Date(Math.round((v - 25569) * 864e5)).toISOString().slice(0, 10);
  const s = str(v);
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : s;
}

export const EDIT_HEADER = ['Thời gian', 'Người sửa', 'Tháng', 'Ngày', 'Buổi', 'Vị trí', 'Bác sĩ cũ', 'Bác sĩ mới',
  'Lý do', 'Cảnh báo lúc sửa'];
export const editRow = (month, e) => [e.at, e.by || '', month, e.date, SHIFT[e.shift] || '', COL_LABEL[e.col],
  e.from || '', e.to || '', e.reason || '', e.warnings || ''];

export const noteText = (notes) => Object.entries(notes || {}).map(([c, t]) => `${COL_LABEL[c]}: ${t}`).join(' | ');

// Vị trí cột (từ 0) của một ô trong tab lịch tháng.
export const cellColumn = (col) => 3 + LICH_COLS.indexOf(col);
export const NOTE_COLUMN = LICH_HEADER.length - 1;

export function monthTable(m) {
  return [LICH_HEADER, ...m.slots.map((s) => [
    s.date, SHIFT[s.shift] || '', s.holiday ? 'x' : '', ...LICH_COLS.map((c) => s[c] || ''),
    s.planned?.c1 || '', s.planned?.c2 || '', s.planned?.hm || '',
    noteText(s.notes),
  ])];
}

export function stateToTables(state) {
  const settings = { ...DEFAULT_SETTINGS, ...state.settings };
  const months = Object.values(state.months || {}).sort((a, b) => a.month.localeCompare(b.month));
  const tables = {};
  tables[TAB.doctors] = [['Tên', 'Tỷ lệ trực', 'Nhóm (CT/SA)', 'Trực kèm', 'Tham vấn', 'Cọc 1 BV', 'Bắt đầu', 'Kết thúc'],
    ...state.doctors.map((d) => [d.name, d.rate ?? 1, d.group || '', d.companion || '', d.consultant || '',
      d.bv ? 'x' : '', d.start || '', d.end || ''])];
  const len = Math.max(0, ...QUEUES.map((q) => (state.queues[q] || []).length));
  tables[TAB.queues] = [['STT', 'Cọc 1', 'Cọc 2', 'Hoàng Mai', 'SA thực quản'],
    ...Array.from({ length: len }, (_, i) => [i + 1, ...QUEUES.map((q) => state.queues[q]?.[i] || '')])];
  tables[TAB.settings] = [['Quy định', 'Giá trị'], ...SETTING_ROWS.map(([key, label]) => [label,
    key === 'holidays' ? settings.holidays.join(', ')
      : key === 'nhipTeam' ? (settings.nhipTeam || []).join(', ')
      : key === 'sitePairs' ? settings.sitePairs.map((p) => p.join('=')).join('; ') : settings[key]])];
  tables[TAB.months] = [['Tháng', 'Trạng thái', 'Dừng cọc 1', 'Dừng cọc 2', 'Dừng Hoàng Mai',
    'Người 1/2 bỏ lượt kế', 'Vòng cọc 1', 'Vòng cọc 2', 'Vòng Hoàng Mai', 'Vòng SA thực quản', 'Nhận xét'],
    ...months.map((m) => [m.month, STATUS[m.status] || m.status,
      m.stops?.c1 || '', m.stops?.c2 || '', m.stops?.hm || '',
      Object.entries(m.halfEnd || {}).filter(([, v]) => v).map(([n]) => n).join(', '),
      ...QUEUES.map((q) => (m.queues?.[q] || []).join(', ')), m.reviewNote || ''])];
  const seen = new Set();
  const leaves = months.flatMap((m) => m.inputs?.leaves || []).filter((l) => {
    const key = [l.name, l.from, l.to, l.type].join('|');
    return !seen.has(key) && seen.add(key);
  });
  tables[TAB.leaves] = [['Tên', 'Từ ngày', 'Đến ngày', 'Loại', 'Ngày nộp', 'Ghi chú', 'Việc gấp (vẫn hoãn)'],
    ...leaves.sort((a, b) => a.from.localeCompare(b.from))
      .map((l) => [l.name, l.from, l.to || l.from, LEAVE[l.type] || l.type, l.submitted || '', l.note || '', l.urgent ? 'x' : ''])];
  tables[TAB.debts] = [['Tháng', 'Tên', 'Vòng', 'Số buổi (+ còn nợ, - đã trực thay)', 'Lý do'],
    ...[...months.flatMap((m) => m.debts || []), ...(state.debts || [])]
      .map((d) => [d.month, d.name, d.queue || '', d.count, d.reason || ''])];
  tables[TAB.cuts] = [['Tháng', 'Ngày', 'Vòng', 'Bác sĩ', 'Lý do'],
    ...months.flatMap((m) => (m.cuts || []).map((c) => [m.month, c.date || '', COL_LABEL[c.queue] || '', c.name, c.reason || '']))];
  tables[TAB.edits] = [EDIT_HEADER, ...months.flatMap((m) => (m.edits || []).map((e) => editRow(m.month, e)))];
  tables[TAB.comments] = [COMMENT_HEADER, ...(state.comments || []).map(commentRow)];
  for (const m of months) if (m.slots.length) tables[TAB.month(m.month)] = monthTable(m);
  for (const year of new Set(months.map((m) => m.month.slice(0, 4)))) {
    tables[TAB.summary(year)] = [['Tên', 'Tổng buổi', 'Thứ Bảy', 'CN, lễ', 'Cọc 1 BV'],
      ...tally(state, year).filter((r) => r.total || r.bv).map((r) => [r.name, r.total, r.sat, r.sunHol, r.bv])];
  }
  return tables;
}

const body = (tables, tab) => (tables[tab] || []).slice(1).filter((r) => r.some((v) => str(v) !== ''));

function weeksFrom(slots) {
  const weeks = [];
  for (const type of ['canthiep', 'nhip']) {
    let run = null;
    for (const s of slots) {
      if (run && run.key === s[type]) { run.to = s.date; continue; }
      run = null;
      if (s[type]) {
        run = { key: s[type], type, from: s.date, to: s.date, names: s[type].split(/\s+-\s+/) };
        weeks.push(run);
      }
    }
  }
  return weeks.map(({ key, ...w }) => w);
}

export function tablesToState(tables) {
  const state = { version: 1, doctors: [], queues: {}, settings: { ...DEFAULT_SETTINGS }, months: {}, debts: [] };
  state.doctors = body(tables, TAB.doctors).map((r) => ({
    name: str(r[0]), rate: num(r[1], 1), group: str(r[2]).toUpperCase(), companion: str(r[3]),
    consultant: str(r[4]), bv: !!str(r[5]), start: isoDate(r[6] || ''), end: isoDate(r[7] || ''),
  }));
  const rows = body(tables, TAB.queues);
  QUEUES.forEach((q, i) => { state.queues[q] = rows.map((r) => str(r[i + 1])).filter(Boolean); });
  const byLabel = Object.fromEntries(body(tables, TAB.settings).map((r) => [str(r[0]), r[1]]));
  for (const [key, label] of SETTING_ROWS) {
    const v = byLabel[label];
    if (v === undefined) continue;
    if (key === 'holidays') state.settings.holidays = list(typeof v === 'number' ? isoDate(v) : v).map(isoDate);
    else if (key === 'nhipTeam') state.settings.nhipTeam = list(v);
    else if (key === 'sitePairs') state.settings.sitePairs = str(v).split(';').map((p) => p.split('=').map(str)).filter((p) => p[0] && p[1]);
    else state.settings[key] = num(v, DEFAULT_SETTINGS[key]);
  }
  const status = invert(STATUS), leaveType = invert(LEAVE), label = invert(COL_LABEL);
  const leaves = body(tables, TAB.leaves).map((r) => ({
    name: str(r[0]), from: isoDate(r[1]), to: isoDate(r[2] || r[1]), type: leaveType[str(r[3])] || 'khac',
    submitted: isoDate(r[4] || ''), note: str(r[5]), ...(str(r[6]) ? { urgent: true } : {}),
  }));
  const debts = body(tables, TAB.debts).map((r) => ({
    month: str(r[0]).slice(0, 7), name: str(r[1]), queue: str(r[2]), count: num(r[3], 0), reason: str(r[4]),
  }));
  const cuts = body(tables, TAB.cuts).map((r) => ({
    month: str(r[0]).slice(0, 7), date: isoDate(r[1] || ''), queue: label[str(r[2])] || '', name: str(r[3]), reason: str(r[4]),
  }));
  const colOf = (v) => label[str(v)] || '';
  const edits = body(tables, TAB.edits).map((r) => ({
    month: str(r[2]).slice(0, 7), at: str(r[0]), by: str(r[1]), date: isoDate(r[3]),
    shift: str(r[4]) === 'ngày' ? 'D' : str(r[4]) === 'đêm' ? 'N' : '', col: colOf(r[5]),
    from: str(r[6]), to: str(r[7]), reason: str(r[8]), warnings: str(r[9]),
  }));
  for (const r of body(tables, TAB.months)) {
    const month = str(r[0]).slice(0, 7);
    const slots = body(tables, TAB.month(month)).map((row) => {
      const date = isoDate(row[0]);
      const shift = str(row[1]) === 'ngày' ? 'D' : str(row[1]) === 'đêm' ? 'N' : '';
      const slot = { id: date + shift, date, shift, holiday: !!str(row[2]), planned: {}, notes: {} };
      LICH_COLS.forEach((c, i) => { slot[c] = str(row[3 + i]); });
      ['c1', 'c2', 'hm'].forEach((c, i) => { slot.planned[c] = str(row[10 + i]); });
      for (const part of str(row[13]).split(' | ').filter(Boolean)) {
        const at = part.indexOf(': ');
        const col = label[part.slice(0, at)];
        if (col) slot.notes[col] = part.slice(at + 2);
      }
      return slot;
    });
    const first = `${month}-01`, last = `${month}-${daysInMonth(month)}`;
    state.months[month] = {
      month, status: status[str(r[1])] || 'draft',
      stops: { c1: str(r[2]), c2: str(r[3]), hm: str(r[4]), tee: '' },
      start: { c1: '', c2: '', hm: '', tee: '' },
      halfStart: {}, halfEnd: Object.fromEntries(list(r[5]).map((n) => [n, true])),
      queues: Object.fromEntries(QUEUES.map((q, i) => [q, list(r[6 + i])])),
      reviewNote: str(r[10]),
      inputs: {
        bv: slots.filter((s) => s.bv).map((s) => ({ date: s.date, shift: s.shift, name: s.bv })),
        weeks: weeksFrom(slots),
        leaves: leaves.filter((l) => l.from <= last && l.to >= first),
        cuts: [],
      },
      slots, cuts: cuts.filter((c) => c.month === month).map(({ month: _, ...c }) => c),
      debts: debts.filter((d) => d.month === month),
      edits: edits.filter((e) => e.month === month).map(({ month: _, ...e }) => e),
    };
  }
  state.debts = debts.filter((d) => !state.months[d.month]);
  state.comments = body(tables, TAB.comments).map((r) => ({
    id: str(r[0]), at: str(r[1]), author: str(r[2]), name: str(r[3]), from: isoDate(r[4] || ''),
    to: isoDate(r[5] || ''), text: str(r[6]), status: str(r[7]) === COMMENT_STATUS.daxep ? 'daxep' : 'moi',
    reply: str(r[8]),
  }));
  return state;
}
