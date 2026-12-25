// Ngày dạng chuỗi 'YYYY-MM-DD', tính theo UTC để không lệch múi giờ.
export const toDate = (s) => new Date(s + 'T00:00:00Z');
export const iso = (d) => d.toISOString().slice(0, 10);
export const addDays = (s, n) => iso(new Date(toDate(s).getTime() + n * 864e5));
export const dayDiff = (a, b) => Math.round((toDate(b) - toDate(a)) / 864e5);
export const weekday = (s) => toDate(s).getUTCDay(); // 0 = Chủ nhật
export const weekId = (s) => Math.floor((dayDiff('2024-01-01', s)) / 7); // tuần bắt đầu thứ Hai
export const daysInMonth = (m) => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).getUTCDate();
export const prevMonth = (m) => iso(new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7) - 2, 1))).slice(0, 7);
export const vn = (s) => `${+s.slice(8, 10)}/${+s.slice(5, 7)}`;
