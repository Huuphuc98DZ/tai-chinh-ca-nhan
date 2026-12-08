import { useState } from 'react';
import {
  createPairingToken,
  encryptPayload,
  generateRandomSecret,
} from '../core/cryptoVault.js';
import { buildGoogleAppsScriptCode, safeCopyText } from '../core/storageAndSync.js';

export default function SettingsSyncModal({
  state,
  syncConfig,
  passphrase,
  isEphemeral = false,
  onClose,
  onUpdateSettings,
  onSaveSyncConfig,
  onTriggerPush,
  onTriggerPull,
  onChangePassphrase,
  onWipeDevice,
}) {
  const [tab, setTab] = useState('sync'); // 'sync' | 'cycle' | 'security'

  // Sync config state
  const [scriptUrl, setScriptUrl] = useState(syncConfig?.scriptUrl || '');
  const [syncSecret, setSyncSecret] = useState(
    syncConfig?.syncSecret || generateRandomSecret(20)
  );
  const [exportReadableSheets, setExportReadableSheets] = useState(
    Boolean(syncConfig?.exportReadableSheets)
  );
  const [pairingStr, setPairingStr] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmWipe, setConfirmWipe] = useState(false);

  // Cycle & Budget pillar targets
  const [cycleDay, setCycleDay] = useState(String(state.settings?.cycleStartDay || 1));
  const [autoLock, setAutoLock] = useState(String(state.settings?.autoLockMinutes ?? 5));
  const [targetEss, setTargetEss] = useState(String(state.settings?.pillarTargets?.essential ?? 50));
  const [targetFlex, setTargetFlex] = useState(String(state.settings?.pillarTargets?.flexible ?? 30));
  const [targetSav, setTargetSav] = useState(String(state.settings?.pillarTargets?.savings ?? 20));

  // Security passphrase update
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');

  async function handleCopyAppsScript() {
    const code = buildGoogleAppsScriptCode(syncSecret);
    const copied = await safeCopyText(code);
    setStatusMsg(
      copied
        ? 'Đã sao chép mã Google Apps Script (đã nhúng sẵn khóa bí mật riêng của bạn)!'
        : 'Trình duyệt chặn chép tự động — hãy mở tệp google-apps-script/Code.gs để sao chép.'
    );
  }

  async function handleSaveSync(e) {
    e.preventDefault();
    const cfg = {
      scriptUrl: scriptUrl.trim(),
      syncSecret: syncSecret.trim(),
      exportReadableSheets,
    };
    await onSaveSyncConfig(cfg);
    setStatusMsg('Đã lưu cấu hình đồng bộ Google Drive mã hóa trên máy.');
  }

  async function handlePushNow() {
    setBusy(true);
    setStatusMsg('');
    try {
      const cfg = {
        scriptUrl: scriptUrl.trim(),
        syncSecret: syncSecret.trim(),
        exportReadableSheets,
      };
      await onSaveSyncConfig(cfg);
      await onTriggerPush(cfg);
      setStatusMsg('Đã đẩy bản ghi mã hóa AES-256 lên Google Drive thành công!');
    } catch (err) {
      setStatusMsg(`Lỗi đồng bộ đẩy lên: ${err?.message || 'Kiểm tra lại URL Web App'}`);
    } finally {
      setBusy(false);
    }
  }

  async function handlePullNow() {
    setBusy(true);
    setStatusMsg('');
    try {
      const cfg = {
        scriptUrl: scriptUrl.trim(),
        syncSecret: syncSecret.trim(),
        exportReadableSheets,
      };
      await onSaveSyncConfig(cfg);
      await onTriggerPull(cfg);
      setStatusMsg('Đã kéo & giải mã dữ liệu mới nhất từ Google Drive!');
    } catch (err) {
      setStatusMsg(`Lỗi kéo dữ liệu: ${err?.message || 'Kiểm tra lại kết nối'}`);
    } finally {
      setBusy(false);
    }
  }

  async function handleGeneratePairing() {
    setStatusMsg('');
    if (!scriptUrl.trim() || !syncSecret.trim()) {
      setStatusMsg('Hãy lưu URL Google Apps Script và Khóa bí mật trước khi tạo Mã ghép đôi.');
      return;
    }
    const token = await createPairingToken(
      {
        scriptUrl: scriptUrl.trim(),
        syncSecret: syncSecret.trim(),
        exportReadableSheets,
      },
      passphrase
    );
    setPairingStr(token);
    const copied = await safeCopyText(token);
    setStatusMsg(
      copied
        ? 'Đã tạo & sao chép Mã ghép đôi (mã hóa bằng Mật khẩu chủ của bạn)!'
        : 'Đã tạo Mã ghép đôi bên dưới — hãy bôi đen và sao chép thủ công.'
    );
  }

  async function handleDownloadEncryptedBackup() {
    const env = await encryptPayload(state, passphrase);
    const blob = new Blob([JSON.stringify(env, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `so-tai-chinh-backup-${new Date().toISOString().slice(0, 10)}.enc.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusMsg('Đã tải xuống tệp sao lưu mã hóa AES-256 (.enc.json).');
  }

  function handleSaveCycleSettings(e) {
    e.preventDefault();
    onUpdateSettings({
      cycleStartDay: Math.max(1, Math.min(28, Number(cycleDay) || 1)),
      autoLockMinutes: Math.max(0, Number(autoLock) || 0),
      pillarTargets: {
        essential: Number(targetEss) || 50,
        flexible: Number(targetFlex) || 30,
        savings: Number(targetSav) || 20,
      },
    });
    setStatusMsg('Đã cập nhật cấu hình chu kỳ tháng và tỷ lệ ngân sách.');
  }

  async function handleUpdatePass(e) {
    e.preventDefault();
    if (!newPass || newPass.trim().length < 4) {
      setStatusMsg('Mật khẩu chủ mới cần ít nhất 4 ký tự.');
      return;
    }
    if (newPass !== confirmPass) {
      setStatusMsg('Xác nhận mật khẩu mới chưa khớp.');
      return;
    }
    await onChangePassphrase(newPass);
    setNewPass('');
    setConfirmPass('');
    setStatusMsg('Đã đổi Mật khẩu chủ và mã hóa lại kho dữ liệu thành công.');
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card wide" role="dialog" aria-label="Cài đặt và Đồng bộ riêng tư" onClick={(e) => e.stopPropagation()}>
        <div className="panel-header">
          <h2 className="panel-title">Cài Đặt, Bảo Mật &amp; Đồng Bộ Đa Thiết Bị</h2>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            Đóng
          </button>
        </div>

        <div className="segmented" style={{ marginBottom: '1rem', width: '100%', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)' }}>
          <button
            type="button"
            className={tab === 'sync' ? 'active' : ''}
            onClick={() => {
              setTab('sync');
              setStatusMsg('');
            }}
          >
            Đồng bộ Google Drive
          </button>
          <button
            type="button"
            className={tab === 'cycle' ? 'active' : ''}
            onClick={() => {
              setTab('cycle');
              setStatusMsg('');
            }}
          >
            Chu kỳ &amp; Ngân sách
          </button>
          <button
            type="button"
            className={tab === 'security' ? 'active' : ''}
            onClick={() => {
              setTab('security');
              setStatusMsg('');
            }}
          >
            Bảo mật &amp; Backup
          </button>
        </div>

        {statusMsg && (
          <div
            style={{
              padding: '0.6rem 0.85rem',
              borderRadius: '10px',
              background: 'var(--accent-primary-soft)',
              color: 'var(--accent-primary)',
              fontSize: '0.82rem',
              fontWeight: 600,
              marginBottom: '0.95rem',
            }}
          >
            {statusMsg}
          </div>
        )}

        {tab === 'sync' && (
          <form onSubmit={handleSaveSync} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            <div style={{ padding: '0.8rem', borderRadius: '10px', background: 'var(--bg-muted)', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              <strong>Kết nối riêng tư 100% về thư mục Google Drive &ldquo;TÀI CHÍNH CÁ NHÂN&rdquo;:</strong>
              <ol style={{ margin: '0.4rem 0 0', paddingLeft: '1.15rem' }}>
                <li>Tạo 1 Google Sheet mới trong thư mục <strong>TÀI CHÍNH CÁ NHÂN</strong>, mở <em>Extensions → Apps Script</em>.</li>
                <li>Bấm nút <strong>Sao chép mã Apps Script</strong> bên dưới, dán vào trình soạn thảo và bấm <em>Deploy → New deployment → Web app (Execute as: Me, Access: Anyone)</em>.</li>
                <li>Dán đường dẫn Web App (<code>https://script.google.com/.../exec</code>) vào ô dưới đây.</li>
              </ol>
            </div>

            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                id="copy-apps-script-btn"
                className="btn btn-secondary btn-sm"
                onClick={handleCopyAppsScript}
              >
                1. Sao chép mã Google Apps Script (kèm khóa bí mật)
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setSyncSecret(generateRandomSecret(20))}
              >
                Đổi khóa bí mật mới
              </button>
            </div>

            <div className="form-field">
              <label htmlFor="sync-secret-input">Khóa xác thực riêng (SYNC_SECRET)</label>
              <input
                id="sync-secret-input"
                type="text"
                className="input money-num"
                value={syncSecret}
                onChange={(e) => setSyncSecret(e.target.value)}
              />
            </div>

            <div className="form-field">
              <label htmlFor="sync-url-input">2. Đường dẫn Google Apps Script Web App (/exec)</label>
              <input
                id="sync-url-input"
                type="url"
                className="input"
                placeholder="https://script.google.com/macros/s/.../exec"
                value={scriptUrl}
                onChange={(e) => setScriptUrl(e.target.value)}
              />
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', fontSize: '0.82rem', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={exportReadableSheets}
                onChange={(e) => setExportReadableSheets(e.target.checked)}
              />
              <span>
                Đồng thời xuất các bảng đối soát VND đọc trực tiếp trên file Google Sheet riêng tư (bên cạnh bản mã hóa AES-256)
              </span>
            </label>

            <div style={{ display: 'flex', gap: '0.55rem', flexWrap: 'wrap' }}>
              <button type="submit" className="btn btn-secondary">
                Lưu cấu hình
              </button>
              <button
                type="button"
                id="sync-push-btn"
                className="btn btn-primary"
                disabled={busy || !scriptUrl.trim()}
                onClick={handlePushNow}
              >
                {busy ? 'Đang xử lý...' : 'Đẩy lên Google Drive (Push)'}
              </button>
              <button
                type="button"
                id="sync-pull-btn"
                className="btn btn-secondary"
                disabled={busy || !scriptUrl.trim()}
                onClick={handlePullNow}
              >
                Kéo từ Google Drive (Pull)
              </button>
            </div>

            <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '0.85rem', marginTop: '0.2rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <div>
                  <strong style={{ fontSize: '0.86rem' }}>Đăng nhập nhanh sang Điện thoại / Máy tính khác</strong>
                  <p style={{ fontSize: '0.76rem', color: 'var(--text-tertiary)' }}>
                    Tạo chuỗi ghép đôi đã mã hóa AES-256 bằng Mật khẩu chủ để mở trên thiết bị mới trong 5 giây
                  </p>
                </div>
                <button
                  type="button"
                  id="generate-pairing-btn"
                  className="btn btn-secondary btn-sm"
                  onClick={handleGeneratePairing}
                >
                  Tạo Mã ghép đôi
                </button>
              </div>
              {pairingStr && (
                <textarea
                  readOnly
                  rows={2}
                  className="input money-num"
                  style={{ width: '100%', marginTop: '0.55rem', fontSize: '0.76rem' }}
                  value={pairingStr}
                />
              )}
            </div>
          </form>
        )}

        {tab === 'cycle' && (
          <form onSubmit={handleSaveCycleSettings} className="form-grid">
            <div className="form-field">
              <label htmlFor="setting-cycleday">Ngày mở đầu chu kỳ tài chính tháng (1 - 28)</label>
              <input
                id="setting-cycleday"
                type="number"
                min={1}
                max={28}
                className="input"
                value={cycleDay}
                onChange={(e) => setCycleDay(e.target.value)}
              />
              <span style={{ fontSize: '0.74rem', color: 'var(--text-tertiary)' }}>
                Mặc định ngày 01; có thể đổi sang ngày nhận lương (vd: 5, 10, 15, 25).
              </span>
            </div>

            <div className="form-field">
              <label htmlFor="setting-autolock">Tự động khóa bảo mật khi không thao tác</label>
              <select
                id="setting-autolock"
                className="select"
                value={autoLock}
                onChange={(e) => setAutoLock(e.target.value)}
              >
                <option value="1">Sau 1 phút</option>
                <option value="5">Sau 5 phút (Khuyên dùng)</option>
                <option value="15">Sau 15 phút</option>
                <option value="30">Sau 30 phút</option>
                <option value="0">Chỉ khóa khi bấm nút Khóa</option>
              </select>
            </div>

            <div className="form-field">
              <label htmlFor="target-ess">Mục tiêu Chi thiết yếu (%)</label>
              <input
                id="target-ess"
                type="number"
                className="input"
                value={targetEss}
                onChange={(e) => setTargetEss(e.target.value)}
              />
            </div>

            <div className="form-field">
              <label htmlFor="target-flex">Mục tiêu Chi linh hoạt (%)</label>
              <input
                id="target-flex"
                type="number"
                className="input"
                value={targetFlex}
                onChange={(e) => setTargetFlex(e.target.value)}
              />
            </div>

            <div className="form-field full">
              <label htmlFor="target-sav">Mục tiêu Tích lũy Đầu tư &amp; Tiết kiệm (%)</label>
              <input
                id="target-sav"
                type="number"
                className="input"
                value={targetSav}
                onChange={(e) => setTargetSav(e.target.value)}
              />
            </div>

            <div className="form-field full">
              <button type="submit" className="btn btn-primary">
                Lưu thiết lập chu kỳ &amp; ngân sách
              </button>
            </div>
          </form>
        )}

        {tab === 'security' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
            <div style={{ padding: '0.9rem', borderRadius: '11px', background: 'var(--bg-muted)' }}>
              <strong style={{ fontSize: '0.88rem' }}>Tải Bản Sao Lưu Mã Hóa Ra Tệp (.enc.json)</strong>
              <p style={{ fontSize: '0.79rem', color: 'var(--text-secondary)', margin: '0.3rem 0 0.7rem' }}>
                Bạn có thể lưu tệp này trực tiếp vào thư mục Google Drive <strong>TÀI CHÍNH CÁ NHÂN</strong> để dự phòng ngoại tuyến. Tệp được mã hóa AES-256-GCM, chỉ mở được bằng Mật khẩu chủ của bạn.
              </p>
              <button
                type="button"
                id="download-encrypted-backup-btn"
                className="btn btn-secondary btn-sm"
                onClick={handleDownloadEncryptedBackup}
              >
                Tải tệp sao lưu mã hóa (.enc.json)
              </button>
            </div>

            <form onSubmit={handleUpdatePass} className="form-grid">
              <div className="form-field">
                <label htmlFor="new-pass-input">Đổi Mật khẩu chủ / Mã PIN mới</label>
                <input
                  id="new-pass-input"
                  type="password"
                  className="input"
                  placeholder="Tối thiểu 4 ký tự..."
                  value={newPass}
                  onChange={(e) => setNewPass(e.target.value)}
                />
              </div>
              <div className="form-field">
                <label htmlFor="confirm-new-pass-input">Xác nhận Mật khẩu chủ mới</label>
                <input
                  id="confirm-new-pass-input"
                  type="password"
                  className="input"
                  placeholder="Nhập lại mật khẩu mới..."
                  value={confirmPass}
                  onChange={(e) => setConfirmPass(e.target.value)}
                />
              </div>
              <div className="form-field full">
                <button type="submit" className="btn btn-primary">
                  Cập nhật Mật khẩu chủ
                </button>
              </div>
            </form>

            <div
              style={{
                padding: '0.9rem',
                borderRadius: '11px',
                border: '1px solid var(--border-subtle)',
                background: 'var(--bg-surface)',
              }}
            >
              <strong style={{ fontSize: '0.86rem' }}>
                Gỡ Sổ &amp; Xóa Sạch Dấu Vết Trên Thiết Bị Này (Máy Công Ty / Đổi Máy)
              </strong>
              <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', margin: '0.28rem 0 0.65rem' }}>
                {isEphemeral
                  ? 'Bạn đang ở Chế độ Máy công ty (chỉ lưu trên RAM) — bấm Khóa hoặc đóng tab là xóa trắng 100%.'
                  : 'Xóa toàn bộ kho mã hóa cục bộ khỏi trình duyệt máy tính/điện thoại này (dữ liệu đã đồng bộ trên Google Drive vẫn an toàn).'}
              </p>
              {!confirmWipe ? (
                <button
                  type="button"
                  id="wipe-device-init-btn"
                  className="btn btn-secondary btn-sm text-out"
                  onClick={() => setConfirmWipe(true)}
                >
                  Xóa sạch dữ liệu lưu trên máy này
                </button>
              ) : (
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    id="wipe-device-confirm-btn"
                    className="btn btn-primary btn-sm"
                    onClick={onWipeDevice}
                  >
                    Xác nhận xóa khỏi máy này &amp; Đăng xuất
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setConfirmWipe(false)}
                  >
                    Hủy
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
