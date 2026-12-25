// Lớp dữ liệu duy nhất mà giao diện được gọi.
import * as config from './config.js';
import { DEFAULT_SETTINGS } from '../core/common.js';
import { tablesToState, commentRow, TAB } from './sheet.js';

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

// Chế độ xem: đọc thẳng Google Sheet bằng Gmail của người mở trang; chỉ ghi thêm vào tab Ghi chú.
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
