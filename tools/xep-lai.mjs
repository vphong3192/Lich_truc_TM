// Đổi lịch một tháng đã xếp khi có người vắng đột xuất. Xem docs/quy-trinh-hang-thang.md.
//   node tools/xep-lai.mjs <state.json> <thay-doi.json> <thư-mục-ra> [sua-tu-sheet.json]
import fs from 'node:fs';
import path from 'node:path';
import { adjust, check, COL_LABEL } from '../js/core/index.js';
import { stateToTables, tablesToState, TAB } from '../js/data/sheet.js';
import { buildWorkbook } from '../js/data/excel.js';

const [stateFile, changeFile, outDir, editsFile] = process.argv.slice(2);
if (!outDir) {
  console.error('Cách dùng: node tools/xep-lai.mjs <state.json> <thay-doi.json> <thư-mục-ra> [sua-tu-sheet.json]');
  process.exit(1);
}
const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
let state = read(stateFile);
if (editsFile) state = tablesToState({ ...stateToTables(state), ...read(editsFile) });

const { month, from, leaves } = read(changeFile);
if (!state.months[month]) throw new Error(`Chưa có lịch tháng ${month}`);
if (!from || !leaves?.length) throw new Error('thay-doi.json cần "from" (ngày bắt đầu được đổi) và "leaves"');
const known = new Set(state.doctors.map((d) => d.name));
const unknown = leaves.map((l) => l.name).filter((n) => !known.has(n));
if (unknown.length) throw new Error(`Tên không có trong danh sách bác sĩ: ${unknown.join(', ')}`);

const result = adjust(state, month, leaves, from);
state.months[month] = result.month;

fs.mkdirSync(outDir, { recursive: true });
const write = (name, value) => fs.writeFileSync(path.join(outDir, name), JSON.stringify(value, null, 1));
const tables = stateToTables(state);
write('state.json', state);
write('tabs.json', Object.fromEntries([TAB.month(month), TAB.leaves, TAB.debts, TAB.summary(month.slice(0, 4))]
  .map((t) => [t, tables[t]])));
const ExcelJS = (await import('exceljs')).default;
await buildWorkbook(ExcelJS, state, month).xlsx.writeFile(path.join(outDir, `lich-truc-${month}.xlsx`));

const at = (c) => `${c.date}${c.shift}`;
console.log(result.changes.length ? `${result.changes.length} chỗ đổi:` : 'Không có chỗ nào phải đổi.');
for (const c of result.changes) console.log(`  ${at(c)} ${COL_LABEL[c.col]}: ${c.from} -> ${c.to || '(trống)'}`);
for (const a of result.attention) console.log(`  CẦN NGƯỜI QUYẾT ĐỊNH ${a.date}: ${a.name} đang ở cột ${COL_LABEL[a.col]}`);
for (const i of check(state, result.month)) {
  if (i.level === 'error') console.log(`  [LỖI] ${i.message}`);
}
