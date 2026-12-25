// Lớp dữ liệu duy nhất mà giao diện được gọi.
import * as config from './config.js';
import { DEFAULT_SETTINGS } from '../core/common.js';
import { pseudonymize } from './names.js';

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
    scriptUrl: saved.scriptUrl || config.APPS_SCRIPT_URL,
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

const emailOf = (jwt) => JSON.parse(new TextDecoder().decode(
  Uint8Array.from(atob(jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)))).email;

function googleStore({ clientId, scriptUrl }) {
  let token = null, user = null, rev = 0;

  async function call(action, body = {}) {
    if (!token) throw new Error('Chưa đăng nhập');
    // text/plain để trình duyệt không gửi preflight (Apps Script không trả lời OPTIONS).
    const res = await fetch(scriptUrl, {
      method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action, idToken: token, ...body }),
    });
    const json = await res.json();
    if (!json.ok) throw new Error(json.error || 'Lỗi máy chủ');
    return json.data;
  }

  const store = {
    mode: 'google',
    async signIn(container) {
      await loadScript('https://accounts.google.com/gsi/client');
      return new Promise((resolve) => {
        google.accounts.id.initialize({
          client_id: clientId, auto_select: true,
          callback: ({ credential }) => {
            token = credential;
            user = { email: emailOf(credential) };
            resolve(user);
          },
        });
        if (container) google.accounts.id.renderButton(container, { theme: 'outline', size: 'large' });
        google.accounts.id.prompt();
      });
    },
    signOut() {
      token = null; user = null;
      globalThis.google?.accounts.id.disableAutoSelect();
    },
    user: () => user,
    async load() {
      const data = await call('load');
      rev = data.rev;
      if (data.ai) store.parseLeaves = parseLeaves; else delete store.parseLeaves;
      return data.state ? { ...emptyState(), ...data.state } : emptyState();
    },
    // Máy chủ từ chối nếu người kia đã lưu sau lần tải gần nhất.
    async save(state) { rev = (await call('save', { state, rev })).rev; },
    async importSeed(obj) {
      const state = checkSeed(obj);
      await store.save(state);
      return state;
    },
  };

  let names = [];
  const load = store.load;
  store.load = async () => {
    const state = await load();
    names = state.doctors.map((d) => d.name);
    return state;
  };
  async function parseLeaves(text, month) {
    const { text: safe, codes } = pseudonymize(text, names);
    const rows = await call('parseLeaves', { text: safe, month });
    return rows.map((r) => ({ ...r, name: codes.get(r.name) || r.name }));
  }
  return store;
}

export function createStore() {
  const c = readConfig();
  return c.clientId && c.scriptUrl ? googleStore(c) : localStore();
}
