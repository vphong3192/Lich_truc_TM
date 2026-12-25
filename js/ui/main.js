import { createStore } from '../data/api.js';
import { h, addMonths, monthLabel } from './dom.js';
import { scheduleView } from './schedule.js';
import { inputsView } from './inputs.js';
import { doctorsView } from './doctors.js';
import { summaryView } from './summary.js';

const root = document.getElementById('app');
const store = createStore();
const VIEWS = {
  lich: ['Lịch tháng', scheduleView],
  dauvao: ['Đầu vào tháng', inputsView],
  bacsy: ['Bác sỹ & vòng tua', doctorsView],
  tonghop: ['Tổng hợp năm', summaryView],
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
  toast(text, bad) {
    const el = h('div', { class: 'toast' + (bad ? ' bad' : ''), role: 'status' }, text);
    document.body.append(el);
    setTimeout(() => el.remove(), 4000);
  },
  async importSeed(file) {
    try {
      app.state = await store.importSeed(JSON.parse(await file.text()));
      const months = Object.keys(app.state.months).sort();
      if (months.length) app.month = months.at(-1);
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

const currentView = () => (VIEWS[location.hash.slice(1)] ? location.hash.slice(1) : 'lich');

// Nút đăng nhập do lớp dữ liệu (Google) vẽ vào khung này.
function loginView() {
  const slot = h('div', { class: 'gsi' });
  queueMicrotask(async () => {
    try { await store.signIn(slot); await load(); } catch (e) { app.toast(e.message, true); }
  });
  return h('main', { class: 'login' },
    h('h1', null, 'Lịch trực Trung tâm Tim mạch'),
    h('p', null, 'Đăng nhập bằng Gmail đã được cấp quyền.'),
    slot);
}

async function load() {
  try {
    app.state = await store.load();
    const months = Object.keys(app.state.months).sort();
    if (months.length) app.month = months.at(-1);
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
      h('strong', { class: 'brand' }, 'Lịch trực TT Tim mạch'),
      h('nav', null, Object.entries(VIEWS).map(([id, [label]]) =>
        h('a', { href: '#' + id, 'aria-current': id === view ? 'page' : null }, label))),
      h('span', { class: 'account' },
        h('span', { class: 'muted' }, store.mode === 'google' ? user?.email ?? '' : 'Lưu trong trình duyệt này'),
        h('button', { class: 'link', onClick: () => fileInput.click() }, 'Nạp dữ liệu'),
        store.mode === 'google' && h('button', { class: 'link', onClick: async () => {
          await store.signOut(); app.state = null; render();
        } }, 'Đăng xuất'),
        fileInput)),
    view !== 'tonghop' && view !== 'bacsy' && h('div', { class: 'monthbar' },
      h('button', { 'aria-label': 'Tháng trước', onClick: () => goMonth(-1) }, '‹'),
      h('h1', null, monthLabel(app.month)),
      h('button', { 'aria-label': 'Tháng sau', onClick: () => goMonth(1) }, '›')),
    h('main', null, needsData && view !== 'bacsy'
      ? h('section', { class: 'empty' },
          h('h2', null, 'Chưa có danh sách bác sỹ'),
          h('p', null, 'Nạp file seed.json (danh sách bác sỹ, vòng tua, lịch tháng trước), hoặc tự thêm ở mục Bác sỹ & vòng tua.'),
          h('button', { class: 'primary', onClick: () => fileInput.click() }, 'Chọn file dữ liệu'))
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
  render();
}

window.addEventListener('hashchange', () => { app.ui.cell = null; render(); });
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && app.ui.cell) { app.ui.cell = null; render(); }
});

if (store.mode === 'google' && !store.user()) render();
else load();

