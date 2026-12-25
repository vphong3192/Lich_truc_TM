import { h, field, select, COL_LABEL, QUEUES } from './dom.js';

const GROUPS = [['', 'Chưa phân'], ['CT', 'Can thiệp'], ['SA', 'Siêu âm'], ['CT/SA', 'Cả hai']];

function rename(state, from, to) {
  // Tên là khoá trong toàn bộ dữ liệu nên đổi ở mọi nơi.
  const walk = (x) => {
    if (typeof x === 'string') return x === from ? to : x.split(' - ').map((p) => (p === from ? to : p)).join(' - ');
    if (Array.isArray(x)) return x.map(walk);
    if (x && typeof x === 'object') for (const k of Object.keys(x)) {
      if (k !== 'note' && k !== 'notes') x[k] = walk(x[k]);
      if (k === from) { x[to] = x[k]; delete x[k]; }
    }
    return x;
  };
  walk(state);
}

function doctorTable(app) {
  const set = (i, patch) => app.update((state) => Object.assign(state.doctors[i], patch));
  return h('div', { class: 'table-wrap' }, h('table', { class: 'plain' },
    h('thead', null, h('tr', null, ['Họ tên', 'Nhóm ghép cặp', 'Số buổi', 'Cọc 1 BV', 'Trực cùng', 'Tham vấn', ''].map((t) => h('th', null, t)))),
    h('tbody', null, app.state.doctors.map((d, i) => h('tr', null,
      h('td', null, h('input', { type: 'text', value: d.name, 'aria-label': 'Họ tên', onChange: (e) => {
        const name = e.target.value.trim();
        if (!name || app.state.doctors.some((x) => x.name === name)) { app.toast('Tên trống hoặc đã có', true); return app.render(); }
        app.update((state) => rename(state, d.name, name));
      } })),
      h('td', null, select(GROUPS, d.group, (v) => set(i, { group: v }), { 'aria-label': 'Nhóm' })),
      h('td', null, select([['1', 'Đủ'], ['0.5', 'Một nửa']], String(d.rate), (v) => set(i, { rate: Number(v) }), { 'aria-label': 'Số buổi' })),
      h('td', null, h('input', { type: 'checkbox', checked: d.bv, 'aria-label': 'Trực cọc 1 BV', onChange: (e) => set(i, { bv: e.target.checked }) })),
      h('td', null, h('input', { type: 'text', value: d.companion, 'aria-label': 'Trực cùng', onChange: (e) => set(i, { companion: e.target.value.trim() }) })),
      h('td', null, h('input', { type: 'text', value: d.consultant, 'aria-label': 'Tham vấn', onChange: (e) => set(i, { consultant: e.target.value.trim() }) })),
      h('td', null, h('button', { class: 'link', onClick: () => {
        if (!confirm(`Bỏ ${d.name} khỏi danh sách và các vòng tua? Lịch đã xếp giữ nguyên.`)) return;
        app.update((state) => {
          state.doctors.splice(i, 1);
          for (const q of QUEUES) state.queues[q] = state.queues[q].filter((n) => n !== d.name);
        });
      } }, 'Xoá')))))));
}

function addDoctor(app) {
  const name = h('input', { type: 'text', required: true, placeholder: 'BS …' });
  return h('form', { class: 'row-form', onSubmit: (e) => {
    e.preventDefault();
    const value = name.value.trim();
    if (!value || app.state.doctors.some((d) => d.name === value)) return app.toast('Tên trống hoặc đã có', true);
    app.update((state) => state.doctors.push({ name: value, rate: 1, group: '', companion: '', consultant: '', bv: false }));
  } }, field('Thêm bác sỹ', name), h('button', { type: 'submit' }, 'Thêm'));
}

function queue(app, q) {
  const list = app.state.queues[q];
  const move = (i, n) => app.update((state) => {
    const arr = state.queues[q];
    [arr[i], arr[i + n]] = [arr[i + n], arr[i]];
  });
  const rest = app.state.doctors.map((d) => d.name).filter((n) => !list.includes(n));
  return h('section', { class: 'queue' },
    h('h3', null, `${COL_LABEL[q]} (${list.length})`),
    h('ol', null, list.map((name, i) => h('li', null, h('span', null, name),
      h('button', { 'aria-label': `Đưa ${name} lên`, disabled: i === 0, onClick: () => move(i, -1) }, '↑'),
      h('button', { 'aria-label': `Đưa ${name} xuống`, disabled: i === list.length - 1, onClick: () => move(i, 1) }, '↓'),
      h('button', { 'aria-label': `Bỏ ${name} khỏi vòng`, onClick: () => app.update((s) => s.queues[q].splice(i, 1)) }, '×')))),
    select([['', '+ Thêm vào vòng'], ...rest.map((n) => [n, n])], '', (v) => v && app.update((s) => s.queues[q].push(v)),
      { 'aria-label': `Thêm vào ${COL_LABEL[q]}` }));
}

function settings(app) {
  const s = app.state.settings;
  const number = (key, label, min, max) => field(label, h('input', { type: 'number', min, max, value: s[key],
    onChange: (e) => app.update((state) => { state.settings[key] = Number(e.target.value); }) }));
  const holidays = h('textarea', { rows: 3, value: s.holidays.join(', '), onChange: (e) => app.update((state) => {
    state.settings.holidays = e.target.value.split(/[\s,;]+/).filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x)).sort();
  }) });
  holidays.value = s.holidays.join(', ');
  return h('section', null, h('h2', null, 'Quy tắc'),
    h('div', { class: 'row-form' },
      number('minGapDays', 'Hai buổi cách ít nhất (ngày)', 1, 7),
      number('maxConsecWeekends', 'Số cuối tuần liên tiếp tối đa', 1, 5),
      number('weekendSpread', 'Chênh lệch T7–CN tối đa', 0, 3),
      number('leaveDeadlineDay', 'Hạn nộp công văn (ngày)', 1, 28)),
    field('Ngày lễ (năm-tháng-ngày, cách nhau bằng dấu phẩy)', holidays));
}

export function doctorsView(app) {
  return [
    h('section', null, h('h2', null, `Bác sỹ (${app.state.doctors.length})`), addDoctor(app), doctorTable(app)),
    h('section', null, h('h2', null, 'Thứ tự xoay tua'),
      h('div', { class: 'queues' }, QUEUES.map((q) => queue(app, q)))),
    settings(app),
  ];
}
