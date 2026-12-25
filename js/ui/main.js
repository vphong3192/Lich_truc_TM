import { createStore } from '../data/api.js';
import { h, addMonths, monthLabel, COL_LABEL } from './dom.js';
import { scheduleView } from './schedule.js';
import { inputsView } from './inputs.js';
import { doctorsView } from './doctors.js';
import { summaryView } from './stats.js';
import { busyView } from './busy.js';
import { notesView, pendingComments } from './notes.js';
import { ensureMonth, peekMonth } from './month.js';
import { slotTitle } from './editor.js';

const root = document.getElementById('app');
const LOGO = 'assets/logo-bv.png';
const store = createStore();
const VIEWS = {
  lich: ['Lịch trực', scheduleView],
  ban: ['Ai đang bận', busyView],
  ghichu: ['Ghi chú', notesView],
  tonghop: ['Thống kê & công bằng', summaryView],
  dauvao: ['Đầu vào tháng', inputsView, 'edit'],
  bacsy: ['Bác sỹ & vòng tua', doctorsView, 'edit'],
};

const app = {
  store,
  state: null,
  month: nextMonth(),
  ui: {}, // lựa chọn tạm của từng màn hình
  // Mọi thay đổi dữ liệu đi qua đây: sửa state, lưu, vẽ lại.
  async update(change) {
    try {
      change(app.state);
      render();
      await store.save(app.state);
    } catch (e) {
      app.toast('Chưa lưu được: ' + e.message, true);
    }
  },
  render: () => render(),
  // Đổi người ở từng ô: luôn sẵn khi nguồn dữ liệu cho ghi.
  canAssign: () => !!store.saveCell || !store.readonly,
  // Công cụ xếp lịch (xếp tự động, đầu vào, duyệt) chỉ hiện khi bật.
  canEdit: () => !store.readonly && !!app.ui.editing,
  async assign({ month, slotId, col, name, note }) {
    const slot = peekMonth(app.state, month).slots.find((s) => s.id === slotId);
    const prev = slot[col] || '';
    app.ui.undo = { month, slotId, col, label: `${COL_LABEL[col]}, ${slotTitle(slot)}`, from: prev, to: name };
    if (prev === name) app.ui.undo = null;
    await app.write({ month, slotId, col, name, prev, note });
  },
  async undo() {
    const u = app.ui.undo;
    app.ui.undo = null;
    await app.write({ month: u.month, slotId: u.slotId, col: u.col, name: u.from, prev: u.to, note: '' });
  },
  async write(cell) {
    // Tháng chưa có trong dữ liệu (đang soạn bằng công cụ xếp lịch) thì lưu cả bộ như cũ.
    if (store.saveCell && app.state.months[cell.month]) {
      render(); // đóng ô chọn trước khi chờ lưu, tránh bấm hai lần
      const busy = h('div', { class: 'busy', role: 'status' }, h('p', null, 'Đang lưu…'));
      document.body.append(busy);
      try {
        app.state = await store.saveCell(cell);
      } catch (e) {
        app.ui.undo = null;
        // Người khác vừa đổi ô này: hiện bản mới nhất để xem lại.
        if (e.code === 'conflict') app.state = e.state;
        app.toast(e.code === 'conflict' ? e.message : 'Chưa lưu được: ' + e.message, true);
      } finally { busy.remove(); }
      return render();
    }
    await app.update((state) => {
      const m = ensureMonth(state, cell.month);
      const s = m.slots.find((x) => x.id === cell.slotId);
      s[cell.col] = cell.name;
      s.notes = { ...s.notes };
      if (cell.note) s.notes[cell.col] = cell.note; else delete s.notes[cell.col];
      if (cell.col === 'bv') {
        m.inputs.bv = m.inputs.bv.filter((b) => !(b.date === s.date && b.shift === s.shift));
        if (cell.name) m.inputs.bv.push({ date: s.date, shift: s.shift, name: cell.name });
      }
    });
  },
  toast(text, bad) {
    const el = h('div', { class: 'toast' + (bad ? ' bad' : ''), role: 'status' }, text);
    document.body.append(el);
    setTimeout(() => el.remove(), 4000);
  },
  async importSeed(file) {
    try {
      app.state = await store.importSeed(JSON.parse(await file.text()));
      pickMonth();
      app.toast('Đã nạp dữ liệu');
      render();
    } catch (e) {
      app.toast('Không nạp được file: ' + e.message, true);
    }
  },
};

function nextMonth() {
  return addMonths(new Date().toISOString().slice(0, 7), 1);
}

const visible = () => Object.entries(VIEWS).filter(([, v]) => v[2] !== 'edit' || app.canEdit());
const currentView = () => (visible().some(([id]) => id === location.hash.slice(1)) ? location.hash.slice(1) : 'lich');

// Mở tháng hiện tại nếu đã có lịch, không thì tháng mới nhất.
function pickMonth() {
  const months = Object.keys(app.state.months).sort();
  const now = new Date().toISOString().slice(0, 7);
  if (months.length) app.month = months.includes(now) ? now : months.at(-1);
}

// Nút đăng nhập do lớp dữ liệu (Google) vẽ vào khung này.
function loginView() {
  const slot = h('div', { class: 'gsi' });
  queueMicrotask(async () => {
    try { await store.signIn(slot); await load(); } catch (e) { app.toast(e.message, true); }
  });
  return h('main', { class: 'login' },
    h('img', { src: LOGO, alt: 'Bệnh viện Đại học Y Hà Nội' }),
    h('h1', null, 'Lịch trực Trung tâm Tim mạch'),
    h('p', null, 'Đăng nhập bằng Gmail đã được cấp quyền.'),
    slot);
}

async function load() {
  try {
    app.state = await store.load();
    pickMonth();
    render();
  } catch (e) {
    app.toast('Không tải được dữ liệu: ' + e.message, true);
  }
}

function render() {
  if (!app.state) return root.replaceChildren(loginView());
  const view = currentView();
  const scroll = [window.scrollX, window.scrollY, root.querySelector('.table-wrap')?.scrollLeft ?? 0];
  const user = store.user();
  const needsData = !app.state.doctors.length;
  const fileInput = h('input', { type: 'file', accept: '.json,application/json', hidden: true,
    onChange: (e) => e.target.files[0] && app.importSeed(e.target.files[0]) });

  const parts = [
    h('header', { class: 'top' },
      h('strong', { class: 'brand' }, h('img', { src: LOGO, alt: 'Bệnh viện Đại học Y Hà Nội' }), 'Lịch trực TT Tim mạch'),
      h('nav', null, visible().map(([id, [label]]) =>
        h('a', { href: '#' + id, 'aria-current': id === view ? 'page' : null }, label,
          id === 'ghichu' && pendingComments(app.state).length > 0 && h('span', { class: 'count warn pill' }, pendingComments(app.state).length)))),
      h('span', { class: 'account' },
        h('span', { class: 'muted' }, store.mode === 'google' ? user?.email ?? '' : 'Lưu trong trình duyệt này'),
        !store.readonly && h('button', { class: 'link', onClick: () => fileInput.click() }, 'Nạp dữ liệu'),
        !store.readonly && h('label', { class: 'switch' },
          h('input', { type: 'checkbox', checked: !!app.ui.editing, onChange: (e) => {
            app.ui.editing = e.target.checked; app.ui.cell = null; app.ui.day = null;
            app.ui.layout = e.target.checked ? 'table' : 'calendar'; render();
          } }), 'Công cụ xếp lịch'),
        store.mode === 'google' && h('button', { class: 'link', onClick: async () => {
          await store.signOut(); app.state = null; render();
        } }, 'Đăng xuất'),
        fileInput)),
    view !== 'bacsy' && view !== 'ghichu' && h('div', { class: 'monthbar' },
      h('button', { 'aria-label': 'Tháng trước', onClick: () => goMonth(-1) }, '‹'),
      h('h1', null, monthLabel(app.month)),
      h('button', { 'aria-label': 'Tháng sau', onClick: () => goMonth(1) }, '›')),
    h('main', null, needsData && view !== 'bacsy'
      ? h('section', { class: 'empty' },
          h('h2', null, 'Chưa có danh sách bác sỹ'),
          h('p', null, store.readonly ? 'Bảng dữ liệu đang trống.' : 'Chọn file dữ liệu lịch trực (seed.json) để xem.'),
          !store.readonly && h('button', { class: 'primary', onClick: () => fileInput.click() }, 'Chọn file dữ liệu'))
      : VIEWS[view][1](app)),
  ];
  // replaceChildren in chữ "false" nếu nhận giá trị rỗng, nên lọc trước.
  root.replaceChildren(...parts.filter(Boolean));
  window.scrollTo(scroll[0], scroll[1]);
  const wrap = root.querySelector('.table-wrap');
  if (wrap) wrap.scrollLeft = scroll[2];
}

function goMonth(n) {
  app.month = addMonths(app.month, n);
  app.ui.cell = null;
  app.ui.day = null;
  render();
}

window.addEventListener('hashchange', () => { app.ui.cell = app.ui.day = app.ui.who = null; render(); });
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && (app.ui.cell || app.ui.day)) { app.ui.cell = app.ui.day = null; render(); }
});

if (store.mode === 'google' && !store.user()) render();
else load();

