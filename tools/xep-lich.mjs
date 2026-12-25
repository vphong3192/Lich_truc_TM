// Xếp lịch một tháng. Claude chạy công cụ này mỗi tháng; xem docs/quy-trinh-hang-thang.md.
//   node tools/xep-lich.mjs <state.json> <dau-vao.json> <thư-mục-ra> [sua-tu-sheet.json]
import fs from 'node:fs';
import path from 'node:path';
import { generate, check, newMonthSetup } from '../js/core/index.js';
import { stateToTables, tablesToState, TAB } from '../js/data/sheet.js';
import { buildWorkbook } from '../js/data/excel.js';

const [stateFile, inputFile, outDir, editsFile] = process.argv.slice(2);
if (!outDir) {
  console.error('Cách dùng: node tools/xep-lich.mjs <state.json> <dau-vao.json> <thư-mục-ra> [sua-tu-sheet.json]');
  process.exit(1);
}
const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
let state = read(stateFile);
// Các tab đọc lại từ Sheet (đã có người sửa tay) đè lên bản đang giữ.
if (editsFile) state = tablesToState({ ...stateToTables(state), ...read(editsFile) });

const input = read(inputFile);
const { month, status = 'draft', ...inputs } = input;
if (!/^\d{4}-\d{2}$/.test(month || '')) throw new Error('dau-vao.json cần "month": "YYYY-MM"');
const known = new Set(state.doctors.map((d) => d.name));
const unknown = [
  ...(inputs.bv || []).map((x) => x.name), ...(inputs.leaves || []).map((x) => x.name),
  ...(inputs.cuts || []).map((x) => x.name), ...(inputs.noCuts || []).map((x) => x.name), ...(inputs.fixed || []).map((x) => x.name), ...(inputs.weeks || []).flatMap((w) => w.names),
].filter((n) => !known.has(n));
if (unknown.length) throw new Error(`Tên không có trong danh sách bác sĩ: ${[...new Set(unknown)].join(', ')}`);

const setup = newMonthSetup(state, month);
const result = generate(state, month, inputs, setup);
result.status = status;
state.months[month] = result;
state.queues = result.queues;

fs.mkdirSync(outDir, { recursive: true });
const write = (name, value) => fs.writeFileSync(path.join(outDir, name), JSON.stringify(value, null, 1));
const tables = stateToTables(state);
write('state.json', state);
write('tabs.json', Object.fromEntries([TAB.month(month), TAB.queues, TAB.months, TAB.leaves, TAB.debts, TAB.cuts,
  TAB.summary(month.slice(0, 4))].map((t) => [t, tables[t]])));

const ExcelJS = (await import('exceljs')).default;
await buildWorkbook(ExcelJS, state, month).xlsx.writeFile(path.join(outDir, `lich-truc-${month}.xlsx`));

console.log(`Tháng ${month}: ${result.slots.length} buổi. Dừng tại: ${['c1', 'c2', 'hm'].map((c) => result.stops[c]).join(', ')}`);
const issues = check(state, result);
console.log(issues.length ? `${issues.length} cảnh báo:` : 'Không có cảnh báo.');
for (const i of issues) console.log(`  [${i.level === 'error' ? 'LỖI' : 'xem'}] ${i.message}`);
for (const s of result.slots) {
  for (const [col, text] of Object.entries(s.notes)) console.log(`  đảo ${s.date}${s.shift} ${col} ${s[col]}: ${text}`);
}
