// Lớp dữ liệu duy nhất mà giao diện được gọi.
import * as config from './config.js';
import { DEFAULT_SETTINGS } from '../core/common.js';
import { tablesToState } from './sheet.js';

const STATE_KEY = 'lichtruc.state';
const CONFIG_KEY = 'lichtruc.config';

export const emptyState = () => ({
  version: 1, doctors: [], queues: { c1: [], c2: [], hm: [], tee: [] },
  settings: { ...DEFAULT_SETTINGS }, months: {}, debts: [],
});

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

// Chế độ xem: đọc thẳng Google Sheet bằng tài khoản Gmail của người mở trang.
function googleStore({ clientId, sheetId }) {
  let token = null, user = null;
  const SCOPE = 'https://www.googleapis.com/auth/spreadsheets.readonly email';

  async function get(url) {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (res.status === 403 || res.status === 404) throw new Error('Gmail này chưa được chia sẻ Sheet lịch trực');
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
      const base = `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}`;
      const meta = await get(`${base}?fields=sheets.properties.title`);
      const titles = meta.sheets.map((s) => s.properties.title);
      const query = titles.map((t) => `ranges=${encodeURIComponent(`'${t}'`)}`).join('&');
      const data = await get(`${base}/values:batchGet?${query}&valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=FORMATTED_STRING`);
      return tablesToState(Object.fromEntries(titles.map((t, i) => [t, data.valueRanges[i].values || []])));
    },
  };
}

export function createStore() {
  const c = readConfig();
  return c.clientId && c.sheetId ? googleStore(c) : localStore();
}
