// Ghi chú của bác sỹ phụ trách: việc đột xuất cần xếp lại lịch.
import { h, short, field, select, doctorOptions } from './dom.js';

export const commentsOf = (state) => state.comments ?? [];
export const pendingComments = (state) => commentsOf(state).filter((c) => c.status !== 'daxep');
export const commentsOn = (state, date) => pendingComments(state).filter((c) => c.from && c.from <= date && date <= (c.to || c.from));
const range = (c) => (!c.from ? '' : c.to && c.to !== c.from ? `${short(c.from)}–${short(c.to)}` : short(c.from));
export const commentText = (c) => [c.name, range(c), c.text].filter(Boolean).join(', ');

// Google Sheet: lớp dữ liệu ghi qua store.addComment. Chế độ thử: ghi vào dữ liệu trong trình duyệt.
export const canComment = (app) => !!app.store.addComment || !app.store.readonly;

async function send(app, comment) {
  const draft = app.ui.draft;
  app.ui.draft = null; // làm trống ô nhập trước khi vẽ lại
  try {
    if (app.store.addComment) {
      const saved = await app.store.addComment(comment);
      (app.state.comments ??= []).push(saved);
      app.render();
    } else {
      await app.update((state) => (state.comments ??= []).push({
        ...comment, id: 'c' + Date.now(), at: new Date().toISOString(), status: 'moi', reply: '' }));
    }
    app.toast('Đã ghi');
  } catch (e) {
    app.ui.draft = draft;
    app.render();
    app.toast('Chưa ghi được: ' + e.message, true);
  }
}

function commentForm(app) {
  // Giữ chữ đang gõ khi màn hình vẽ lại.
  const draft = (app.ui.draft ??= { author: app.ui.author ?? '', name: '', from: '', to: '', text: '' });
  const bind = (el, key) => { el.value = draft[key]; el.addEventListener('input', () => { draft[key] = el.value; }); return el; };
  const author = bind(h('input', { type: 'text', required: true, placeholder: 'Tên người ghi' }), 'author');
  const who = bind(select(doctorOptions(app.state, '(không riêng ai)'), draft.name), 'name');
  const from = bind(h('input', { type: 'date' }), 'from');
  const to = bind(h('input', { type: 'date' }), 'to');
  const text = bind(h('textarea', { rows: 3, required: true, placeholder: 'VD: xin nghỉ gấp vì việc gia đình, bị điều công tác gấp' }), 'text');
  return h('form', { class: 'comment-form', onSubmit: (e) => {
    e.preventDefault();
    if (to.value && !from.value) return app.toast('Chọn ngày bắt đầu', true);
    if (to.value && to.value < from.value) return app.toast('Ngày kết thúc đang trước ngày bắt đầu', true);
    app.ui.author = author.value.trim();
    send(app, { author: author.value.trim(), name: who.value, from: from.value, to: to.value, text: text.value.trim() });
  } },
  h('div', { class: 'row-form' }, field('Người ghi', author), field('Bác sỹ liên quan', who), field('Từ ngày', from), field('Đến ngày', to)),
  field('Nội dung', text),
  h('button', { type: 'submit', class: 'primary' }, 'Gửi ghi chú'));
}

function item(c) {
  const done = c.status === 'daxep';
  return h('li', { class: 'comment' + (done ? ' done' : '') },
    h('p', null, h('span', { class: 'badge ' + (done ? 'final' : 'review') }, done ? 'Đã xếp lại' : 'Chờ xử lý'), ' ',
      h('strong', null, [c.name, range(c)].filter(Boolean).join(', '))),
    h('p', null, c.text),
    c.reply && h('p', { class: 'reply' }, 'Trả lời: ' + c.reply),
    h('p', { class: 'muted' }, [c.author, c.at && new Date(c.at).toLocaleString('vi-VN')].filter(Boolean).join(', ')));
}

export function notesView(app) {
  const list = [...commentsOf(app.state)].sort((a, b) => String(b.at).localeCompare(String(a.at)));
  return [
    h('section', null, h('h2', null, 'Ghi việc đột xuất'),
      h('p', { class: 'muted' }, 'Lịch không tự đổi. Ghi chú được đọc khi xếp lại, rồi lịch mới hiện ở đây.'),
      canComment(app) ? commentForm(app) : h('p', null, 'Chưa mở ghi chú cho nguồn dữ liệu này.')),
    h('section', null, h('h2', null, `Ghi chú đã gửi (${list.length})`),
      list.length ? h('ul', { class: 'comments' }, list.map(item)) : h('p', { class: 'muted' }, 'Chưa có ghi chú nào.')),
  ];
}
