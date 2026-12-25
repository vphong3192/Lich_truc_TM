// Xuất lịch theo mẫu bản gửi bác sĩ.
import { tally } from '../core/tally.js';
import { splitNames, LEAVE_LABEL, doctorMap } from '../core/common.js';
import { weekday, vn } from '../core/dates.js';

const CDN = 'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js';
const DOW = ['CN', 'HAI', 'BA', 'TƯ', 'NĂM', 'SÁU', 'BẢY'];
const bs = (n) => (n ? `BS ${n.toLocaleUpperCase('vi')}` : '');
const list = (s) => splitNames(s).map(bs).join(' - ');

export function buildWorkbook(ExcelJS, state, month) {
  const m = state.months[month];
  const docs = doctorMap(state);
  const person = (name) => {
    if (!name) return '';
    const d = docs.get(name);
    if (d?.companion) return `${bs(name)} + ${bs(d.companion)}`;
    return bs(name);
  };
  const tee = (name) => {
    const c = docs.get(name)?.consultant;
    return c ? `${bs(name)}\n(${bs(c)} tham vấn)` : bs(name);
  };
  const wb = new ExcelJS.Workbook();
  const mm = +month.slice(5);
  const ws = wb.addWorksheet(`THÁNG ${mm}.${month.slice(0, 4)}`, {
    pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  const widths = [5, 6, 13, 18, 22, 18, 17, 26, 17, 20];
  widths.forEach((w, i) => { ws.getColumn(i + 1).width = w; });
  const border = { style: 'thin', color: { argb: 'FF808080' } };
  const style = (cell, extra = {}) => Object.assign(cell, {
    border: { top: border, left: border, bottom: border, right: border },
    alignment: { vertical: 'middle', horizontal: 'center', wrapText: true },
    font: { name: 'Times New Roman', size: 11, ...(extra.font || {}) },
    ...(extra.fill ? { fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: extra.fill } } } : {}),
  });

  ws.mergeCells('A1:J1');
  ws.getCell('A1').value = `LỊCH TRỰC BÁC SĨ THÁNG ${mm}/${month.slice(0, 4)}`;
  ws.getCell('A1').font = { name: 'Times New Roman', size: 14, bold: true };
  ws.getCell('A1').alignment = { horizontal: 'center' };
  const bvCount = m.slots.filter((s) => s.bv).length;
  ['STT', 'Ngày', 'THỨ', `Trực cọc 1 BV\n(${bvCount} buổi)`, 'Trực cọc 1\nchính thức', 'Trực cọc 2\nchính thức',
    'CS Hoàng Mai', 'Lịch trực can thiệp', 'Lịch trực can thiệp\ncấp cứu nhịp', 'Lịch trực siêu âm\nthực quản']
    .forEach((text, i) => {
      const cell = ws.getRow(2).getCell(i + 1);
      cell.value = text;
      style(cell, { font: { bold: true } });
    });
  ws.getRow(2).height = 34;

  m.slots.forEach((s, i) => {
    const r = i + 3;
    const shift = s.shift === 'D' ? ' (NGÀY)' : s.shift === 'N' ? ' (ĐÊM)' : '';
    const values = [i + 1, +s.date.slice(8), DOW[weekday(s.date)] + shift, bs(s.bv), person(s.c1), person(s.c2),
      person(s.hm), list(s.canthiep), list(s.nhip), tee(s.tee)];
    const fill = s.holiday ? 'FFEA9999' : [0, 6].includes(weekday(s.date)) ? 'FF9FC5E8' : null;
    values.forEach((v, k) => {
      const cell = ws.getRow(r).getCell(k + 1);
      cell.value = v;
      style(cell, { fill: k === 1 || k === 2 ? fill : k === 3 && s.bv ? 'FFF9CB9C' : null });
    });
  });
  // Gộp ô ngày cho buổi ngày/đêm.
  m.slots.forEach((s, i) => {
    if (s.shift === 'D' && m.slots[i + 1]?.date === s.date) ws.mergeCells(i + 3, 2, i + 4, 2);
  });

  let row = m.slots.length + 4;
  const line = (text) => {
    ws.mergeCells(row, 3, row, 10);
    ws.getCell(row, 3).value = text;
    ws.getCell(row, 3).font = { name: 'Times New Roman', size: 11 };
    row++;
  };
  const stops = ['c1', 'c2', 'hm'].map((c) => m.stops?.[c]).filter(Boolean);
  if (stops.length) line(`Tháng ${mm} dừng tại: ${stops.map(bs).join(', ')}`);
  const cut = [...new Set((m.inputs.weeks || []).filter((w) => w.type === 'canthiep').flatMap((w) => w.names))];
  if (cut.length) line(`Trực can thiệp được cắt 1 buổi: ${cut.map(bs).join(', ')}`);
  const leaves = (m.inputs.leaves || []).filter((l) => l.type !== 'viecrieng');
  if (leaves.length) {
    line('Lịch công tác:');
    for (const l of leaves) {
      const span = l.to && l.to !== l.from ? `${vn(l.from)} - ${vn(l.to)}` : vn(l.from);
      line(`${bs(l.name)} ${l.note || LEAVE_LABEL[l.type] || ''} ${span}`);
    }
  }

  const year = month.slice(0, 4);
  const sum = wb.addWorksheet(`TỔNG ${year}`);
  sum.columns = [['Bác sĩ', 24], ['Tổng buổi', 12], ['Thứ Bảy', 10], ['CN, lễ', 10], ['Cọc 1 BV', 10]]
    .map(([header, width]) => ({ header, width }));
  for (const r of tally(state, year).filter((x) => x.total || x.bv)) sum.addRow([bs(r.name), r.total, r.sat, r.sunHol, r.bv]);
  sum.getRow(1).font = { bold: true };
  return wb;
}

const loadExcelJS = () => globalThis.ExcelJS ? Promise.resolve(globalThis.ExcelJS) : new Promise((resolve, reject) => {
  const el = document.createElement('script');
  el.src = CDN;
  el.onload = () => resolve(globalThis.ExcelJS);
  el.onerror = () => reject(new Error('Không tải được thư viện Excel'));
  document.head.append(el);
});

export async function exportMonth(state, month) {
  const wb = buildWorkbook(await loadExcelJS(), state, month);
  const blob = new Blob([await wb.xlsx.writeBuffer()],
    { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `Lich truc BS thang ${+month.slice(5)}.${month.slice(0, 4)}.xlsx`;
  a.click();
  URL.revokeObjectURL(a.href);
}
