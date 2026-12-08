/**
 * CỔNG ĐỒNG BỘ RIÊNG TƯ - SỔ TÀI CHÍNH CÁ NHÂN (AES-256-GCM)
 *
 * Lưu ý: Trong ứng dụng web (Cài đặt -> Đồng bộ Google Drive), hệ thống sẽ tự động sinh
 * một khóa SYNC_SECRET ngẫu nhiên 48 ký tự dành riêng cho bạn và điền sẵn vào mã này.
 * Bạn nên sao chép trực tiếp bản đã điền sẵn khóa bí mật từ trong giao diện ứng dụng!
 */

const SYNC_SECRET = 'REPLACE_WITH_YOUR_GENERATED_SYNC_SECRET';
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

      const totalRows = vaultSheet.getLastRow();
      if (totalRows > MAX_SNAPSHOTS + 1) {
        vaultSheet.deleteRows(2, totalRows - (MAX_SNAPSHOTS + 1));
      }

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
