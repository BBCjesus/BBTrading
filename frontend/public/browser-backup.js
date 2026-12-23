/* Application-level export: never reads a browser profile or credential keys. */
(() => {
  'use strict';
  const tag = document.currentScript;
  const app = tag.dataset.app;
  const account = tag.dataset.account || '';
  const endpoint = tag.dataset.endpoint;
  if (!['bblife', 'bbtrading'].includes(app) || !endpoint) return;
  const limit = 64 * 1024 * 1024;
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  let panel, status, busy = false, timer, profile, tabId, restoring = false;
  function allowed(key, session = false) {
    if (app === 'bblife') {
      if (session) return key === `bb-life.notes-draft.${account}`;
      return key === `bblife:blackboard-draft:${account}` ||
        key === `bb-smoking.v1.user.${account}` ||
        ['.pending', '.browser-backup', '.conflict-backup'].some(s => key === `bb-smoking.v1.user.${account}${s}`) ||
        /^(bblife:blackboard-size:v[12]|bblife:review-height:.*|xiaobei-history)$/.test(key);
    }
    return !session && /^(bb-investment-workspace:reflection-discipline:v1|vr-ai-threads|vr-ai-chat:.+|vr-ai-epoch:.+|vr-ai-console-h|bb-news-ai-search-tabs:v1|bb-news-ai-search-active|vr\.portfolio\.cost_method|vr-holdings-order|vr-privacy|vr\.portfolio\.xray\.thresholds|bb-global-market-config:v1|bb-news-saved-v1|bb-market-enhancement:v1|bb-watch-color-mode|bbtrading-account-(?:flow-)?columns-v1:(?:binance|a-shares)|bb-chart-ma|bb-investment-workspace:active-decision|vr-theme|vra-theme|bb-market-collapsed-(?:A股|亚太|美股|商品宏观|币安合约|其他|A股\/港股|海外)|vr-radar-title-translations-v1)$/.test(key);
  }
  function message(text) { if (status) status.textContent = text; }
  function identity(storage, key) {
    let value = storage.getItem(key);
    if (!uuid.test(value || '')) { value = crypto.randomUUID(); storage.setItem(key, value); }
    return value;
  }
  function readStorage(storage, session) {
    const entries = Object.keys(storage).filter(key => allowed(key, session));
    return Object.fromEntries(entries.map(key => [key, storage.getItem(key)]));
  }
  function decisions() {
    if (app !== 'bbtrading') return Promise.resolve(null);
    return new Promise((resolve, reject) => {
      const request = indexedDB.open('bb-investment-workspace');
      let absent = false;
      request.onupgradeneeded = () => { absent = true; request.transaction.abort(); };
      request.onerror = () => absent ? resolve({ present: false, decisions: [] }) : reject(request.error);
      request.onblocked = () => reject(new Error('IndexedDB 被其他页面阻塞'));
      request.onsuccess = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains('decisions')) { db.close(); reject(new Error('决策卡数据库结构不符')); return; }
        const transaction = db.transaction('decisions', 'readonly');
        const read = transaction.objectStore('decisions').getAll();
        transaction.oncomplete = () => { db.close(); resolve({ present: true, decisions: read.result }); };
        transaction.onabort = () => { db.close(); reject(transaction.error); };
      };
    });
  }
  async function capture() {
    profile ||= identity(localStorage, 'legion-backup.profile.v1');
    tabId ||= identity(sessionStorage, 'legion-backup.tab.v1');
    return {
      format: 'legion-browser-backup', version: 1, app, account, preferencesVersion: 1, bbPreferencesVersion: 1,
      profile, tab: tabId, origin: location.origin, capturedAt: new Date().toISOString(),
      localStorage: readStorage(localStorage, false),
      sessionStorage: readStorage(sessionStorage, true), indexedDB: await decisions(),
    };
  }
  async function send(snapshot, reason = 'automatic') {
    const body = JSON.stringify({ snapshot, reason });
    if (new Blob([body]).size > limit) throw new Error('浏览器备份超过 64 MiB，未写入');
    const csrf = document.querySelector('[name=csrfmiddlewaretoken]')?.value || document.querySelector('meta[name="csrf-token"]')?.content;
    const headers = { 'Content-Type': 'application/json' };
    if (csrf) headers['X-CSRFToken'] = csrf;
    const response = await fetch(endpoint, { method: 'POST', credentials: 'same-origin', headers, body });
    if (!response.ok || response.redirected) throw new Error(`本机备份写入失败（${response.status}），请确认登录及后台版本`);
    const result = await response.json();
    if (!result.ok) throw new Error('本机未确认浏览器备份成功');
    return result;
  }
  async function flush() {
    if (busy || restoring) return;
    busy = true;
    try {
      await send(await capture());
      message(`浏览器数据已导出到本机：${new Date().toLocaleString()}。完整应用备份请前往设置中的“数据备份与恢复”。`);
    } catch (_) {
      message('浏览器数据导出失败。请检查登录和应用后台；本次不能算作成功备份。');
    } finally { busy = false; }
  }
  function queue() { clearTimeout(timer); timer = setTimeout(flush, 3000); }
  function download(snapshot) {
    const url = URL.createObjectURL(new Blob([JSON.stringify(snapshot)], { type: 'application/json' }));
    const link = document.createElement('a'); link.href = url;
    link.download = `${app}-browser-${new Date().toISOString().slice(0, 10)}.json`;
    link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function validate(snapshot) {
    if (!snapshot || snapshot.format !== 'legion-browser-backup' || snapshot.version !== 1 ||
        snapshot.app !== app || snapshot.account !== account || !uuid.test(snapshot.profile) || !uuid.test(snapshot.tab)) {
      throw new Error('备份格式、应用或账户不匹配');
    }
    for (const [name, session] of [['localStorage', false], ['sessionStorage', true]]) {
      const entries = snapshot[name];
      if (!entries || typeof entries !== 'object' || Array.isArray(entries) ||
          Object.entries(entries).some(([key, value]) => !allowed(key, session) || typeof value !== 'string')) {
        throw new Error('备份含不支持的浏览器键或凭据键');
      }
    }
    if (app === 'bbtrading' && (!snapshot.indexedDB || typeof snapshot.indexedDB.present !== 'boolean' || !Array.isArray(snapshot.indexedDB.decisions) ||
        snapshot.indexedDB.decisions.some(d => !d || typeof d !== 'object' || typeof d.id !== 'string' || !d.id ||
          typeof d.title !== 'string' || !Number.isFinite(d.createdAt) || !d.notes || typeof d.notes !== 'object' || Array.isArray(d.notes) ||
          !d.images || typeof d.images !== 'object' || Array.isArray(d.images) || Object.values(d.images).some(value => typeof value !== 'string')))) {
      throw new Error('决策卡备份结构不正确');
    }
    if (app === 'bbtrading' && (new Set(snapshot.indexedDB.decisions.map(d => d.id)).size !== snapshot.indexedDB.decisions.length ||
        (!snapshot.indexedDB.present && snapshot.indexedDB.decisions.length))) throw new Error('决策卡 ID 重复或数据库状态不一致');
    if (app === 'bblife' && snapshot.indexedDB !== null) throw new Error('备份包含不支持的数据库');
  }
  function restoreDecisions(data) {
    if (app !== 'bbtrading') return Promise.resolve();
    return new Promise((resolve, reject) => {
      const request = indexedDB.open('bb-investment-workspace', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('decisions', { keyPath: 'id' });
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('请关闭其他 BBTrading 标签页再恢复'));
      request.onsuccess = () => {
        const db = request.result;
        const transaction = db.transaction('decisions', 'readwrite');
        const store = transaction.objectStore('decisions'); store.clear();
        for (const decision of data.decisions) store.put(decision);
        transaction.oncomplete = () => { db.close(); resolve(); };
        transaction.onabort = () => { db.close(); reject(transaction.error); };
      };
    });
  }
  function replaceStorage(storage, entries, session, preserveLegacy = false, preserveNewPreferences = false, preserveBbPreferences = false) {
    for (const key of Object.keys(storage)) if (allowed(key, session) && !(preserveBbPreferences && /^(?:bbtrading-account-(?:flow-)?columns-v1:|bb-market-collapsed-其他$)/.test(key) && !Object.hasOwn(entries, key)) && !(preserveNewPreferences && /^(?:bb-news-saved-v1|bb-market-enhancement:v1|bb-watch-color-mode|bbtrading-account-(?:flow-)?columns-v1:(?:binance|a-shares)|bb-chart-ma|bb-investment-workspace:active-decision|vr-theme|vra-theme|bb-market-collapsed-)/.test(key) && !Object.hasOwn(entries, key)) && !(preserveLegacy && key === 'bb-investment-workspace:reflection-discipline:v1' && !Object.hasOwn(entries, key))) storage.removeItem(key);
    for (const [key, value] of Object.entries(entries)) storage.setItem(key, value);
  }
  async function importFile(file) {
    if (busy || restoring) throw new Error('正在备份或恢复，请稍后再试');
    if (file.size > limit) throw new Error('备份文件超过 64 MiB');
    const parsed = JSON.parse(await file.text());
    const snapshot = parsed.snapshot ?? parsed;
    validate(snapshot);
    if (!confirm('请先关闭此应用的其他标签页。恢复将替换当前浏览器的业务数据；不会恢复登录信息或 API 密钥。继续？')) return;
    busy = true;
    try {
      const previous = await capture();
      await send(previous, 'pre-restore');
      // Storage quota errors must happen before the IndexedDB transaction.
      try {
        replaceStorage(localStorage, snapshot.localStorage, false, true, snapshot.preferencesVersion !== 1, snapshot.bbPreferencesVersion !== 1);
        replaceStorage(sessionStorage, snapshot.sessionStorage, true);
        await restoreDecisions(snapshot.indexedDB);
      } catch (error) {
        replaceStorage(localStorage, previous.localStorage, false);
        replaceStorage(sessionStorage, previous.sessionStorage, true);
        throw error;
      }
      try { await send(await capture(), 'manual'); }
      catch (_) { alert('浏览器数据已恢复，但恢复后的本机导出失败。恢复前副本已保留，请检查后台后重新导出。'); }
      location.reload();
    } finally { busy = false; }
  }
  function openPanel() {
    if (!panel) {
      panel = document.createElement('dialog');
      panel.style.cssText = 'max-width:640px;padding:24px;border-radius:12px;line-height:1.7';
      const title = document.createElement('h2'); title.textContent = '浏览器数据备份'; panel.append(title);
      const info = document.createElement('p');
      info.textContent = '页面打开时自动导出到本机。包含支持的业务记录、草稿和偏好，不含登录凭据及 API 密钥。多个浏览器资料和标签页分别保存；关闭页面后保留最后成功导出的版本。恢复前请关闭其他标签页。';
      panel.append(info); status = document.createElement('p'); status.setAttribute('role', 'status'); panel.append(status);
      function button(text, handler) { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.style.margin = '4px'; b.onclick = handler; panel.append(b); }
      button('立即导出到本机', flush);
      button('下载浏览器备份', async () => { try { download(await capture()); } catch (_) { message('读取浏览器数据失败，未生成备份'); } });
      const input = document.createElement('input'); input.type = 'file'; input.accept = '.json,application/json'; input.hidden = true;
      input.onchange = async () => { const file = input.files[0]; input.value = ''; if (file) try { await importFile(file); } catch (_) { message('恢复失败；请检查文件、存储空间和后台，恢复前副本已在写入成功时保留。'); } };
      panel.append(input); button('从文件恢复', () => input.click()); button('关闭', () => panel.close()); document.body.append(panel);
    }
    panel.showModal(); flush();
  }
  if (app === 'bbtrading') window.bbTradingBackup = {
    capture, validate,
    pause: value => { restoring = Boolean(value); if (restoring) clearTimeout(timer); },
    restore: async snapshot => {
      validate(snapshot);
      const previous = await capture();
      try {
        replaceStorage(localStorage, snapshot.localStorage, false, true, snapshot.preferencesVersion !== 1, snapshot.bbPreferencesVersion !== 1);
        replaceStorage(sessionStorage, snapshot.sessionStorage, true);
        await restoreDecisions(snapshot.indexedDB);
      } catch (error) {
        replaceStorage(localStorage, previous.localStorage, false);
        replaceStorage(sessionStorage, previous.sessionStorage, true);
        throw error;
      }
    },
  };
  document.addEventListener('click', event => { if (event.target.closest('[data-browser-backup-open]')) openPanel(); });
  window.addEventListener('legion-browser-backup-open', openPanel);
  document.addEventListener('input', queue, true);
  document.addEventListener('change', queue, true);
  window.addEventListener('storage', queue);
  window.addEventListener('focus', queue);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
  setInterval(flush, 60000);
  flush();
})();
