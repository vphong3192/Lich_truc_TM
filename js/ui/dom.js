// Tạo phần tử DOM. Mọi chữ từ dữ liệu đi qua textContent, không dùng innerHTML.
export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'class') el.className = v;
    else if (k === 'value' || k === 'checked' || k === 'selected') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false)
    .map((c) => (c instanceof Node ? c : document.createTextNode(String(c)))));
  return el;
}

export const short = (iso) => `${Number(iso.slice(8, 10))}/${Number(iso.slice(5, 7))}`;
export const monthLabel = (m) => `Tháng ${Number(m.slice(5))}/${m.slice(0, 4)}`;
export const addMonths = (m, n) => {
  const d = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5)) - 1 + n, 1));
  return d.toISOString().slice(0, 7);
};
const WEEKDAY = ['CN', 'Hai', 'Ba', 'Tư', 'Năm', 'Sáu', 'Bảy'];
export const weekdayName = (iso) => WEEKDAY[new Date(iso + 'T00:00:00Z').getUTCDay()];
export const weekdayNo = (iso) => new Date(iso + 'T00:00:00Z').getUTCDay();

export const COL_LABEL = {
  bv: 'Cọc 1 BV', c1: 'Cọc 1 TTT', c2: 'Cọc 2 TTTM', hm: 'CS Hoàng Mai',
  tee: 'SA thực quản', canthiep: 'Can thiệp', nhip: 'Cấp cứu nhịp',
};
export const QUEUES = ['c1', 'c2', 'hm', 'tee'];
export const LEAVE_TYPES = {
  congtac: 'Công tác (có công văn)', dihoc: 'Đi học (có công văn)', cuoihoi: 'Cưới hỏi',
  tang: 'Người thân mất', viecrieng: 'Việc riêng (tự đổi trực)', khac: 'Khác',
};
export const STATUS = { draft: 'Bản nháp', review: 'Chờ duyệt', approved: 'Đã duyệt', final: 'Đã chốt' };

export function field(label, control) {
  return h('label', { class: 'field' }, h('span', null, label), control);
}
export function select(options, value, onChange, props = {}) {
  const el = h('select', { ...props, onChange: (e) => onChange?.(e.target.value) },
    options.map(([v, text]) => h('option', { value: v }, text)));
  el.value = value ?? '';
  return el;
}
export const doctorOptions = (state, blank = '(để trống)') =>
  [['', blank], ...state.doctors.map((d) => [d.name, d.name])];
