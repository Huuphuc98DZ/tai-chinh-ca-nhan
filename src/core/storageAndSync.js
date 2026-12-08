import { decryptPayload, encryptPayload } from './cryptoVault.js';
import { computeFinancialOverview, computeSideProjectMetrics } from './financeEngine.js';

const VAULT_STORAGE_KEY = 'tdt_finance_encrypted_vault_v1';
const SYNC_META_STORAGE_KEY = 'tdt_finance_encrypted_sync_cfg_v1';
const THEME_PREF_KEY = 'tdt_finance_ui_theme';
const CUSTOM_THEME_PREF_KEY = 'tdt_finance_custom_theme_v3';
const VAULT_META_HINT_KEY = 'tdt_finance_vault_meta_v3';

const IDB_NAME = 'tdt_personal_finance_db';
const IDB_STORE = 'kv_vault';

function openVaultDb() {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGet(key) {
  const db = await openVaultDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbSet(key, value) {
  const db = await openVaultDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function idbDelete(key) {
  const db = await openVaultDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function hasExistingLocalVault() {
  const idbEnvelope = await idbGet(VAULT_STORAGE_KEY);
  if (idbEnvelope && idbEnvelope.v === 1) return true;
  if (typeof localStorage !== 'undefined') {
    const raw = localStorage.getItem(VAULT_STORAGE_KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        return parsed?.v === 1;
      } catch {
        return false;
      }
    }
  }
  return false;
}

export async function saveEncryptedState(state, passphrase) {
  const envelope = await encryptPayload(state, passphrase);
  await idbSet(VAULT_STORAGE_KEY, envelope);
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(envelope));
    } catch {
      // Ignore quota limits if IndexedDB succeeded
    }
  }
  return envelope;
}

export async function loadEncryptedState(passphrase) {
  let envelope = await idbGet(VAULT_STORAGE_KEY);
  if (!envelope && typeof localStorage !== 'undefined') {
    const raw = localStorage.getItem(VAULT_STORAGE_KEY);
    if (raw) {
      envelope = JSON.parse(raw);
    }
  }
  if (!envelope) {
    throw new Error('NO_LOCAL_VAULT');
  }
  return decryptPayload(envelope, passphrase);
}

export async function saveEncryptedSyncConfig(syncConfig, passphrase) {
  const envelope = await encryptPayload(syncConfig, passphrase);
  await idbSet(SYNC_META_STORAGE_KEY, envelope);
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(SYNC_META_STORAGE_KEY, JSON.stringify(envelope));
  }
}

export async function loadEncryptedSyncConfig(passphrase) {
  let envelope = await idbGet(SYNC_META_STORAGE_KEY);
  if (!envelope && typeof localStorage !== 'undefined') {
    const raw = localStorage.getItem(SYNC_META_STORAGE_KEY);
    if (raw) {
      try {
        envelope = JSON.parse(raw);
      } catch {
        envelope = null;
      }
    }
  }
  if (!envelope) {
    return { scriptUrl: '', syncSecret: '', exportReadableSheets: false };
  }
  try {
    return await decryptPayload(envelope, passphrase);
  } catch {
    return { scriptUrl: '', syncSecret: '', exportReadableSheets: false };
  }
}

export async function wipeLocalDeviceVault() {
  await idbDelete(VAULT_STORAGE_KEY);
  await idbDelete(SYNC_META_STORAGE_KEY);
  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem(VAULT_STORAGE_KEY);
    localStorage.removeItem(SYNC_META_STORAGE_KEY);
    localStorage.removeItem(VAULT_META_HINT_KEY);
  }
}

export function getSavedThemePreference() {
  if (typeof localStorage === 'undefined') return 'light';
  return localStorage.getItem(THEME_PREF_KEY) || 'light';
}

export function saveThemePreference(theme) {
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(THEME_PREF_KEY, theme);
  }
}

export function getSavedCustomTheme() {
  const fallbackMode = getSavedThemePreference();
  const fallback = {
    presetId: 'terracotta',
    surfaceMode: ['light', 'dark', 'oled'].includes(fallbackMode) ? fallbackMode : 'light',
    accentRgb: [200, 70, 40],
    bullRgb: [38, 142, 108],
    bearRgb: [204, 52, 62],
  };
  if (typeof localStorage === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(CUSTOM_THEME_PREF_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return { ...fallback, ...parsed };
  } catch {
    return fallback;
  }
}

export function saveCustomTheme(customTheme) {
  if (typeof localStorage === 'undefined' || !customTheme) return;
  try {
    localStorage.setItem(CUSTOM_THEME_PREF_KEY, JSON.stringify(customTheme));
    if (customTheme.surfaceMode) {
      localStorage.setItem(THEME_PREF_KEY, customTheme.surfaceMode);
    }
  } catch {
    // ignore
  }
}

export function getSavedVaultMeta() {
  if (typeof localStorage === 'undefined') return { cloudVaultId: '' };
  try {
    const raw = localStorage.getItem(VAULT_META_HINT_KEY);
    if (!raw) return { cloudVaultId: '' };
    const parsed = JSON.parse(raw);
    return { cloudVaultId: String(parsed?.cloudVaultId || '') };
  } catch {
    return { cloudVaultId: '' };
  }
}

export function saveVaultMeta(meta) {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(
      VAULT_META_HINT_KEY,
      JSON.stringify({ cloudVaultId: String(meta?.cloudVaultId || '') })
    );
  } catch {
    // ignore
  }
}

export async function safeCopyText(text) {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below for restricted WebViews / Mi Browser / corporate policy
    }
  }
  if (typeof document !== 'undefined') {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, text.length);
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  }
  return false;
}

function buildReadableSheetsSnapshot(state) {
  const overview = computeFinancialOverview(state);
  const walletMap = new Map((state.wallets || []).map((w) => [w.id, w.name]));
  const catMap = new Map((state.categories || []).map((c) => [c.id, c.name]));

  return {
    summary: [
      ['Chỉ tiêu', 'Giá trị (VND)', 'Ghi chú'],
      ['Tổng Tài Sản Ròng (Net Worth)', overview.netWorth, `Cập nhật: ${state.updatedAt}`],
      ['Thanh khoản Ví & Ngân hàng', overview.liquidCash, 'Ngân hàng + Ví điện tử + Tiền mặt'],
      ['Giá trị Đầu tư & Tiết kiệm', overview.investmentTotalValue, `Lãi/Lỗ: ${overview.investmentTotalPnL}`],
      ['Phải thu Công nợ (Cho vay)', overview.receivableRemaining, ''],
      ['Dư nợ Thẻ tín dụng', overview.creditCardDebt, ''],
      ['Phải trả Công nợ (Đi vay)', overview.payableRemaining, ''],
      [`Tổng Thu (${overview.window.label})`, overview.cycleIncome, overview.window.subLabel],
      [`Tổng Chi (${overview.window.label})`, overview.cycleExpense, overview.window.subLabel],
      [`Tỷ lệ Tích lũy (${overview.window.label})`, `${overview.savingsRate}%`, ''],
    ],
    transactions: [
      ['Ngày', 'Loại giao dịch', 'Số tiền (VND)', 'Ví / Tài khoản', 'Ví đích', 'Danh mục', 'Ghi chú'],
      ...(state.transactions || []).map((tx) => [
        tx.date,
        tx.kind,
        tx.amount,
        walletMap.get(tx.walletId) || tx.walletId,
        walletMap.get(tx.toWalletId) || tx.toWalletId || '',
        catMap.get(tx.categoryId) || tx.categoryId || '',
        tx.note || '',
      ]),
    ],
    wallets: [
      ['Tên Ví / Thẻ', 'Phân loại', 'Số dư (VND)', 'Dư nợ Thẻ (VND)', 'Hạn mức Thẻ (VND)', 'Ngày sao kê / Hạn TT'],
      ...(state.wallets || []).map((w) => [
        w.name,
        w.type,
        w.type === 'credit' ? 0 : w.balance,
        w.type === 'credit' ? w.currentDebt : 0,
        w.type === 'credit' ? w.creditLimit : 0,
        w.type === 'credit' ? `Sao kê ${w.statementDay} / Hạn ${w.dueDay}` : '',
      ]),
    ],
    investments: [
      ['Kênh Đầu tư / Tiết kiệm', 'Tổng Nạp (VND)', 'Tổng Rút (VND)', 'Vốn ròng (VND)', 'Giá trị hiện tại (VND)', 'Lãi / Lỗ (VND)'],
      ...(state.investments || []).map((inv) => [
        inv.name,
        inv.totalDeposited || 0,
        inv.totalWithdrawn || 0,
        inv.netPrincipal || 0,
        inv.currentValue || 0,
        (inv.currentValue || 0) - (inv.netPrincipal || 0),
      ]),
    ],
    sideProjects: [
      ['Dự án', 'Khách hàng', 'Trạng thái', 'Giá dự kiến (VND)', 'Chế độ Thuế', 'Thực nhận Net (VND)', 'Đã nhận (VND)', 'Tiến độ (%)', 'Còn phải thu (VND)'],
      ...(state.sideProjects || []).map((p) => {
        const m = computeSideProjectMetrics(p);
        return [
          p.name,
          p.client || '',
          p.status,
          m.expectedValue,
          m.isCorpTax ? `Thuế DN ${m.taxRate}%` : 'Cá nhân Net 0%',
          m.netReceivableTarget,
          m.receivedAmount,
          `${m.receivedPercent}%`,
          m.remainingAmount,
        ];
      }),
    ],
    debts: [
      ['Phân loại', 'Đối tác / Người liên quan', 'Nội dung', 'Gốc (VND)', 'Đã thanh toán (VND)', 'Còn lại (VND)', 'Hạn dự kiến'],
      ...(state.debts || []).map((d) => [
        d.type === 'receivable' ? 'Cho vay (Phải thu)' : 'Đi vay (Phải trả)',
        d.person,
        d.title || '',
        d.principal,
        d.settledAmount || 0,
        Math.max(0, (d.principal || 0) - (d.settledAmount || 0)),
        d.dueDate || '',
      ]),
    ],
  };
}

/**
 * Push encrypted state to user's private Google Apps Script Web App inside TÀI CHÍNH CÁ NHÂN.
 * Uses Content-Type: text/plain;charset=utf-8 to avoid CORS preflight failures on script.google.com.
 */
export async function pushToGoogleDriveSync(state, passphrase, syncConfig) {
  const scriptUrl = String(syncConfig?.scriptUrl || '').trim();
  const syncSecret = String(syncConfig?.syncSecret || '').trim();
  if (!scriptUrl || !syncSecret) {
    throw new Error('CHƯA_CẤU_HÌNH_SYNC');
  }
  const encryptedEnvelope = await encryptPayload(state, passphrase);
  const bodyPayload = {
    action: 'push',
    syncSecret,
    revision: state.revision || 1,
    updatedAt: state.updatedAt || new Date().toISOString(),
    envelope: encryptedEnvelope,
    readableSheets: syncConfig.exportReadableSheets ? buildReadableSheetsSnapshot(state) : null,
  };

  const res = await fetch(scriptUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body: JSON.stringify(bodyPayload),
  });

  if (!res.ok) {
    throw new Error(`HTTP_${res.status}`);
  }
  const json = await res.json();
  if (!json.ok) {
    throw new Error(json.error || 'SYNC_PUSH_FAILED');
  }
  return json;
}

export async function pullFromGoogleDriveSync(passphrase, syncConfig) {
  const scriptUrl = String(syncConfig?.scriptUrl || '').trim();
  const syncSecret = String(syncConfig?.syncSecret || '').trim();
  if (!scriptUrl || !syncSecret) {
    throw new Error('CHƯA_CẤU_HÌNH_SYNC');
  }

  const res = await fetch(scriptUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body: JSON.stringify({
      action: 'pull',
      syncSecret,
    }),
  });

  if (!res.ok) {
    throw new Error(`HTTP_${res.status}`);
  }
  const json = await res.json();
  if (!json.ok) {
    throw new Error(json.error || 'SYNC_PULL_FAILED');
  }
  if (!json.envelope) {
    return { empty: true, state: null };
  }
  const decryptedState = await decryptPayload(json.envelope, passphrase);
  return {
    empty: false,
    state: decryptedState,
    remoteRevision: json.revision,
    remoteUpdatedAt: json.updatedAt,
  };
}

export function exportTransactionsCSV(state, transactionsList) {
  const walletMap = new Map((state.wallets || []).map((w) => [w.id, w.name]));
  const catMap = new Map((state.categories || []).map((c) => [c.id, c.name]));
  const kindLabels = {
    expense: 'Chi tiêu',
    income: 'Thu nhập',
    transfer: 'Chuyển khoản nội bộ',
    card_payment: 'Thanh toán sao kê thẻ',
    investment_in: 'Nạp Đầu tư / Tiết kiệm',
    investment_out: 'Rút Đầu tư / Tiết kiệm',
    debt_out: 'Cho vay / Trả nợ',
    debt_in: 'Thu nợ / Đi vay',
  };

  const escapeCsv = (val) => {
    const str = String(val ?? '');
    if (/[",\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const header = ['Ngày', 'Phân loại', 'Số tiền (VND)', 'Nguồn tiền / Ví', 'Ví đích', 'Danh mục', 'Ghi chú'];
  const rows = (transactionsList || state.transactions || []).map((tx) => [
    tx.date,
    kindLabels[tx.kind] || tx.kind,
    tx.amount,
    walletMap.get(tx.walletId) || '',
    walletMap.get(tx.toWalletId) || '',
    catMap.get(tx.categoryId) || '',
    tx.note || '',
  ]);

  // Add UTF-8 BOM so Microsoft Excel on Windows/macOS opens Vietnamese diacritics properly
  return '\uFEFF' + [header, ...rows].map((r) => r.map(escapeCsv).join(',')).join('\r\n');
}

export function buildGoogleAppsScriptCode(syncSecret) {
  const safeSecret = String(syncSecret || 'THAY_BANG_KHOA_BI_MAT_CUA_BAN').replace(/[^a-zA-Z0-9_-]/g, '');
  return `/**
 * CỔNG ĐỒNG BỘ RIÊNG TƯ - SỔ TÀI CHÍNH CÁ NHÂN (AES-256-GCM)
 * Cách cài đặt (1 lần duy nhất - 2 phút):
 * 1. Tạo 1 file Google Sheets mới trong thư mục Google Drive "TÀI CHÍNH CÁ NHÂN" của bạn.
 * 2. Vào menu Tiện ích mở rộng (Extensions) -> Apps Script.
 * 3. Xóa mã mặc định, dán toàn bộ mã này vào và bấm Lưu (Ctrl+S).
 * 4. Bấm Triển khai (Deploy) -> Triển khai mới (New deployment) -> Chọn loại: Ứng dụng web (Web app).
 *    - Thực thi dưới dạng (Execute as): Tôi (Me)
 *    - Ai có quyền truy cập (Who has access): Bất kỳ ai (Anyone) [Đã có khóa SYNC_SECRET + Mã hóa AES-256 bảo vệ 2 lớp]
 * 5. Sao chép URL Web App (/exec) dán vào mục Đồng bộ Cloud trong ứng dụng.
 */

const SYNC_SECRET = '${safeSecret}';
const VAULT_SHEET_NAME = '_EncryptedVault';
const MAX_SNAPSHOTS = 25;

function constantTimeEquals(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function getOrCreateSheet(ss, name) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
  }
  return sheet;
}

function writeTableSheet(ss, name, rows) {
  if (!rows || !rows.length) return;
  const sheet = getOrCreateSheet(ss, name);
  sheet.clearContents();
  sheet.getRange(1, 1, rows.length, rows[0].length).setValues(rows);
  sheet.getRange(1, 1, 1, rows[0].length).setFontWeight('bold');
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.tryLock(10000);
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse({ ok: false, error: 'EMPTY_REQUEST' });
    }
    const payload = JSON.parse(e.postData.contents);
    if (!constantTimeEquals(String(payload.syncSecret || ''), SYNC_SECRET)) {
      return jsonResponse({ ok: false, error: 'UNAUTHORIZED_SECRET' });
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const vaultSheet = getOrCreateSheet(ss, VAULT_SHEET_NAME);
    if (vaultSheet.getLastRow() === 0) {
      vaultSheet.appendRow(['Revision', 'UpdatedAt', 'SavedAtServer', 'EncryptedEnvelopeJSON']);
      vaultSheet.hideSheet();
    }

    if (payload.action === 'pull') {
      const lastRow = vaultSheet.getLastRow();
      if (lastRow <= 1) {
        return jsonResponse({ ok: true, envelope: null, revision: 0 });
      }
      const rowValues = vaultSheet.getRange(lastRow, 1, 1, 4).getValues()[0];
      return jsonResponse({
        ok: true,
        revision: Number(rowValues[0]) || 1,
        updatedAt: String(rowValues[1] || ''),
        envelope: JSON.parse(String(rowValues[3])),
      });
    }

    if (payload.action === 'push') {
      if (!payload.envelope || payload.envelope.v !== 1) {
        return jsonResponse({ ok: false, error: 'INVALID_ENVELOPE' });
      }
      const revision = Number(payload.revision) || 1;
      const updatedAt = String(payload.updatedAt || new Date().toISOString());
      vaultSheet.appendRow([
        revision,
        updatedAt,
        new Date().toISOString(),
        JSON.stringify(payload.envelope),
      ]);

      // Giữ tối đa MAX_SNAPSHOTS bản ghi gần nhất
      const totalRows = vaultSheet.getLastRow();
      if (totalRows > MAX_SNAPSHOTS + 1) {
        vaultSheet.deleteRows(2, totalRows - (MAX_SNAPSHOTS + 1));
      }

      // Nếu người dùng bật xuất bảng đọc trực tiếp trên Google Sheets riêng tư
      if (payload.readableSheets) {
        const rs = payload.readableSheets;
        writeTableSheet(ss, '01_Tong_Quan', rs.summary);
        writeTableSheet(ss, '02_So_Thu_Chi', rs.transactions);
        writeTableSheet(ss, '03_Vi_&_The_Tin_Dung', rs.wallets);
        writeTableSheet(ss, '04_Dau_Tu_&_Tiet_Kiem', rs.investments);
        writeTableSheet(ss, '05_Du_An_Ngoai', rs.sideProjects);
        writeTableSheet(ss, '06_So_Cong_No', rs.debts);
      }

      return jsonResponse({
        ok: true,
        revision,
        savedAt: new Date().toISOString(),
      });
    }

    return jsonResponse({ ok: false, error: 'UNKNOWN_ACTION' });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err && err.message ? err.message : err) });
  } finally {
    lock.releaseLock();
  }
}

function doGet() {
  return jsonResponse({
    ok: true,
    service: 'Personal Finance Encrypted Vault Connector',
    status: 'READY',
  });
}
`;
}
