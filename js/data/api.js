// Lớp dữ liệu duy nhất mà giao diện được gọi.
import * as config from './config.js';
import { DEFAULT_SETTINGS } from '../core/common.js';
import { tablesToState, commentRow, editRow, noteText, cellColumn, NOTE_COLUMN, isoDate, TAB } from './sheet.js';
import { applyChange, checkChange } from '../core/edit.js';

const STATE_KEY = 'lichtruc.state';
const CONFIG_KEY = 'lichtruc.config';

export const emptyState = () => ({
  version: 1, doctors: [], queues: { c1: [], c2: [], hm: [], tee: [] },
  settings: { ...DEFAULT_SETTINGS }, months: {}, debts: [], comments: [],
});

function makeComment({ author = '', name = '', from = '', to = '', text }) {
  const body = String(text || '').trim().slice(0, 2000);
  if (!body) throw new Error('Ghi chú đang trống');
  const at = new Date().toISOString();
  return {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    at, author, name, from, to: to || from, text: body, status: 'moi', reply: '',
  };
}

const withWarnings = (state, c) => ({
  ...c, warnings: checkChange(state, state.months[c.month], c.slotId, c.col, c.name),
});

// Ô đã bị người khác đổi sau khi mở trang thì không ghi đè.
function findCell(state, { month, slotId, col, prev }) {
  const slot = state.months[month]?.slots.find((s) => s.id === slotId);
  if (!slot) throw new Error('Không tìm thấy buổi trực cần đổi');
  if ((slot[col] || '') !== (prev || '')) {
    throw Object.assign(new Error(`Ô này vừa được đổi thành ${slot[col] || 'trống'}. Đã giữ nguyên, hãy xem lại rồi chọn`),
      { code: 'conflict', state });
  }
  return slot;
}

export function readConfig() {
  const saved = JSON.parse(globalThis.localStorage?.getItem(CONFIG_KEY) || '{}');
  return {
    clientId: saved.clientId || config.GOOGLE_CLIENT_ID,
    sheetId: saved.sheetId || config.SPREADSHEET_ID,
  };
}

export function writeConfig(value) {
  localStorage.setItem(CONFIG_KEY, JSON.stringify(value));
}

function checkSeed(obj) {
  if (!obj || !Array.isArray(obj.doctors) || !obj.queues) throw new Error('File dữ liệu không đúng định dạng');
  return { ...emptyState(), ...obj };
}

function localStore() {
  return {
    mode: 'local',
    readonly: false,
    async load() {
      const raw = localStorage.getItem(STATE_KEY);
      return raw ? JSON.parse(raw) : emptyState();
    },
    async save(state) { localStorage.setItem(STATE_KEY, JSON.stringify(state)); },
    // Chỉ tạo bản ghi; giao diện tự đưa vào state.comments rồi gọi save.
    async addComment(input) { return makeComment(input); },
    // Đổi một ô lịch: { month, slotId, col, name, prev, note } -> state mới.
    async saveCell(change) {
      const state = await this.load();
      findCell(state, change);
      state.months[change.month] = applyChange(state.months[change.month], withWarnings(state, change)).month;
      await this.save(state);
      return state;
    },
    async importSeed(obj) {
      const state = checkSeed(obj);
      await this.save(state);
      return state;
    },
    async signIn() { return { email: '' }; },
    signOut() {},
    user() { return null; },
  };
}

const loadScript = (src) => new Promise((resolve, reject) => {
  if (document.querySelector(`script[src="${src}"]`)) return resolve();
  const el = document.createElement('script');
  el.src = src; el.onload = resolve;
  el.onerror = () => reject(new Error('Không tải được thư viện đăng nhập Google'));
  document.head.append(el);
});

// Đọc thẳng Google Sheet bằng Gmail của người mở trang. Chỉ ghi: ô lịch được đổi (kèm dấu vết) và tab Ghi chú.
function googleStore({ clientId, sheetId }) {
  let token = null, user = null;
  const SCOPE = 'https://www.googleapis.com/auth/spreadsheets email';

  const base = `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}`;

  async function get(url, options = {}) {
    const res = await fetch(url, {
      ...options,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    });
    if (res.status === 403 || res.status === 404) {
      throw Object.assign(new Error('Gmail này chưa được chia sẻ Sheet lịch trực'), { status: res.status });
    }
    if (res.status === 401) throw new Error('Phiên đăng nhập hết hạn, hãy tải lại trang và đăng nhập');
    if (!res.ok) throw new Error(`Không đọc được Google Sheet (lỗi ${res.status})`);
    return res.json();
  }

  return {
    mode: 'google',
    readonly: true,
    // Vẽ nút đăng nhập vào container; Google mở cửa sổ xin quyền khi bấm.
    async signIn(container) {
      await loadScript('https://accounts.google.com/gsi/client');
      return new Promise((resolve, reject) => {
        const client = google.accounts.oauth2.initTokenClient({
          client_id: clientId,
          scope: SCOPE,
          callback: async (res) => {
            if (res.error) return reject(new Error('Đăng nhập không thành công'));
            token = res.access_token;
            const info = await get('https://www.googleapis.com/oauth2/v3/userinfo').catch(() => ({}));
            user = { email: info.email || '' };
            resolve(user);
          },
        });
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = 'Đăng nhập bằng Gmail';
        button.onclick = () => client.requestAccessToken();
        if (container) container.append(button); else client.requestAccessToken();
      });
    },
    signOut() {
      if (token) globalThis.google?.accounts.oauth2.revoke(token);
      token = null; user = null;
    },
    user: () => user,
    async load() {
      if (!token) throw new Error('Chưa đăng nhập');
      const meta = await get(`${base}?fields=sheets.properties.title`);
      const titles = meta.sheets.map((s) => s.properties.title);
      const query = titles.map((t) => `ranges=${encodeURIComponent(`'${t}'`)}`).join('&');
      const data = await get(`${base}/values:batchGet?${query}&valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=FORMATTED_STRING`);
      return tablesToState(Object.fromEntries(titles.map((t, i) => [t, data.valueRanges[i].values || []])));
    },
    // Đổi một ô: đọc lại Sheet, chỉ ghi nếu ô chưa bị ai đổi; ô, ghi chú và dấu vết ghi trong một lệnh.
    async saveCell(change) {
      const state = await this.load();
      const slot = findCell(state, change);
      const { month, record } = applyChange(state.months[change.month],
        withWarnings(state, { ...change, by: user?.email || '' }));
      const tab = TAB.month(change.month);
      const meta = await get(`${base}?fields=sheets.properties(sheetId,title)`);
      const sheetId_ = (title) => {
        const found = meta.sheets.find((s) => s.properties.title === title);
        if (!found) throw new Error(`Google Sheet thiếu tab "${title}"`);
        return found.properties.sheetId;
      };
      const values = await get(`${base}/values/${encodeURIComponent(`'${tab}'!A:B`)}?valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=FORMATTED_STRING`);
      const shift = { D: 'ngày', N: 'đêm' }[slot.shift] || '';
      const rowIndex = values.values.findIndex((r, i) => i > 0 && isoDate(r[0]) === slot.date && String(r[1] || '') === shift);
      if (rowIndex < 0) throw new Error('Không tìm thấy dòng của buổi trực trong Sheet');
      // stringValue: nội dung người dùng gõ không bao giờ bị hiểu thành công thức.
      const cells = (list) => ({ values: list.map((v) => ({ userEnteredValue: { stringValue: String(v ?? '') } })) });
      const write = (columnIndex, value) => ({ updateCells: {
        start: { sheetId: sheetId_(tab), rowIndex, columnIndex }, rows: [cells([value])], fields: 'userEnteredValue',
      } });
      const after = month.slots.find((s) => s.id === slot.id);
      try {
        await get(`${base}:batchUpdate`, { method: 'POST', body: JSON.stringify({ requests: [
          write(cellColumn(change.col), record.to),
          write(NOTE_COLUMN, noteText(after.notes)),
          { appendCells: { sheetId: sheetId_(TAB.edits), rows: [cells(editRow(change.month, record))], fields: 'userEnteredValue' } },
        ] }) });
      } catch (e) {
        if (e.status === 403) throw new Error('Gmail này chỉ được xem. Cần quyền chỉnh sửa Sheet để đổi lịch');
        throw e;
      }
      state.months[change.month] = month;
      return state;
    },
    // Cần quyền chỉnh sửa Sheet. RAW để nội dung không bị hiểu thành công thức.
    async addComment(input) {
      if (!token) throw new Error('Chưa đăng nhập');
      const comment = makeComment({ ...input, author: user?.email || input.author });
      const range = encodeURIComponent(`'${TAB.comments}'`);
      try {
        await get(`${base}/values/${range}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
          { method: 'POST', body: JSON.stringify({ values: [commentRow(comment)] }) });
      } catch (e) {
        if (e.status === 403) throw new Error('Gmail này chỉ được xem. Cần quyền chỉnh sửa Sheet để ghi chú');
        throw e;
      }
      return comment;
    },
  };
}

export function createStore() {
  const c = readConfig();
  return c.clientId && c.sheetId ? googleStore(c) : localStore();
}
