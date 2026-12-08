import { useState } from 'react';
import {
  MIN_CLOUD_PASSPHRASE_LENGTH,
  normalizeVaultId,
} from '../core/autoCloudSync.js';
import {
  createPairingToken,
  encryptPayload,
  generateRandomSecret,
} from '../core/cryptoVault.js';
import { buildGoogleAppsScriptCode, safeCopyText } from '../core/storageAndSync.js';
import {
  COLOR_PRESETS,
  clampByte,
  getDefaultCustomTheme,
  hexToRgb,
  normalizeRgb,
  rgbToHex,
} from '../core/themeEngine.js';

function RgbChannelEditor({ idPrefix, label, description, rgb, onChange }) {
  const safe = normalizeRgb(rgb);
  const hex = rgbToHex(safe);

  function updateChannel(index, val) {
    const next = [...safe];
    next[index] = clampByte(val);
    onChange(next);
  }

  return (
    <div className="rgb-editor-card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.6rem', marginBottom: '0.55rem', flexWrap: 'wrap' }}>
        <div>
          <strong style={{ fontSize: '0.84rem' }}>{label}</strong>
          <div style={{ fontSize: '0.73rem', color: 'var(--text-tertiary)' }}>{description}</div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
          <input
            id={`${idPrefix}-color-picker`}
            type="color"
            aria-label={`Chọn nhanh ${label}`}
            value={hex}
            onChange={(e) => onChange(hexToRgb(e.target.value))}
            style={{
              width: 34,
              height: 30,
              padding: 0,
              border: '1px solid var(--border-strong)',
              background: 'transparent',
              cursor: 'pointer',
            }}
          />
          <input
            id={`${idPrefix}-hex-input`}
            type="text"
            className="input money-num"
            aria-label={`Mã Hex ${label}`}
            style={{ width: 92, padding: '0.32rem 0.5rem', fontSize: '0.8rem' }}
            value={hex}
            onChange={(e) => {
              const v = e.target.value.trim();
              if (/^#?[0-9a-fA-F]{6}$/.test(v)) {
                onChange(hexToRgb(v));
              }
            }}
          />
        </div>
      </div>

      <div className="rgb-sliders-grid">
        {[
          { idx: 0, ch: 'R', color: '#D64545' },
          { idx: 1, ch: 'G', color: '#2F9E68' },
          { idx: 2, ch: 'B', color: '#3377CC' },
        ].map(({ idx, ch, color }) => (
          <div key={ch} className="rgb-slider-row">
            <span className="rgb-ch-badge money-num" style={{ color }}>
              {ch}
            </span>
            <input
              id={`${idPrefix}-${ch.toLowerCase()}-range`}
              type="range"
              min={0}
              max={255}
              value={safe[idx]}
              onChange={(e) => updateChannel(idx, e.target.value)}
              className="rgb-range"
              aria-label={`${label} kênh ${ch}`}
            />
            <input
              id={`${idPrefix}-${ch.toLowerCase()}-num`}
              type="number"
              min={0}
              max={255}
              value={safe[idx]}
              onChange={(e) => updateChannel(idx, e.target.value)}
              className="input money-num rgb-num-input"
              aria-label={`Giá trị ${ch} của ${label}`}
            />
          </div>
        ))}
      </div>
    </div>
  );
}

export default function SettingsSyncModal({
  state,
  syncConfig,
  customTheme,
  passphrase,
  isEphemeral = false,
  initialTab = 'sync',
  appVersion = '3.0.0',
  syncStatusText = '',
  onClose,
  onUpdateSettings,
  onUpdateCustomTheme,
  onEnableAutoCloudSync,
  onTriggerAutoSyncNow,
  onOpenOpeningModal,
  onSaveSyncConfig,
  onTriggerPush,
  onTriggerPull,
  onChangePassphrase,
  onWipeDevice,
}) {
  const [tab, setTab] = useState(initialTab); // 'sync' | 'theme' | 'cycle' | 'security'

  // Auto cloud sync setup (for users without cloudVaultId yet)
  const activeVaultId = state.settings?.cloudVaultId || '';
  const [newVaultId, setNewVaultId] = useState(activeVaultId);
  const [upgradePass, setUpgradePass] = useState('');

  // Legacy Google Drive Apps Script config state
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

  const themeDraft = customTheme || getDefaultCustomTheme('light');

  async function handleActivateAutoCloud(e) {
    e.preventDefault();
    setStatusMsg('');
    const cleanId = normalizeVaultId(newVaultId);
    if (!cleanId || cleanId.length < 3) {
      setStatusMsg('Tên sổ cần từ 3 ký tự trở lên (ví dụ: so-tai-chinh-01).');
      return;
    }
    const effectivePass = upgradePass.trim() || passphrase;
    if (effectivePass.trim().length < MIN_CLOUD_PASSPHRASE_LENGTH) {
      setStatusMsg(
        `Mật khẩu hiện tại ngắn hơn ${MIN_CLOUD_PASSPHRASE_LENGTH} ký tự. Hãy nhập Mật khẩu mới (>= ${MIN_CLOUD_PASSPHRASE_LENGTH} ký tự) ở ô bên dưới để kích hoạt Đồng bộ Tự động an toàn.`
      );
      return;
    }
    setBusy(true);
    try {
      await onEnableAutoCloudSync(cleanId, effectivePass);
      setUpgradePass('');
      setStatusMsg(
        `Đã kích hoạt Đồng bộ Tự động cho Sổ "${cleanId}"! Giờ bạn chỉ cần nhập Tên sổ + Mật khẩu này trên điện thoại khác hoặc máy tính.`
      );
    } catch (err) {
      setStatusMsg(`Không thể kích hoạt đồng bộ: ${err?.message || 'Kiểm tra kết nối mạng'}`);
    } finally {
      setBusy(false);
    }
  }

  async function handleAutoSyncClick() {
    setBusy(true);
    setStatusMsg('');
    try {
      const msg = await onTriggerAutoSyncNow();
      setStatusMsg(msg || 'Đã đồng bộ tự động thành công!');
    } catch (err) {
      setStatusMsg(`Lỗi đồng bộ tự động: ${err?.message || 'Kiểm tra kết nối mạng'}`);
    } finally {
      setBusy(false);
    }
  }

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
    setStatusMsg('Đã lưu cấu hình dự phòng Google Drive trên máy.');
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
        ? 'Đã tạo & sao chép Mã ghép đôi Google Drive!'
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
    const minLen = activeVaultId ? MIN_CLOUD_PASSPHRASE_LENGTH : 4;
    if (!newPass || newPass.trim().length < minLen) {
      setStatusMsg(`Mật khẩu chủ mới cần ít nhất ${minLen} ký tự.`);
      return;
    }
    if (newPass !== confirmPass) {
      setStatusMsg('Xác nhận mật khẩu mới chưa khớp.');
      return;
    }
    await onChangePassphrase(newPass);
    setNewPass('');
    setConfirmPass('');
    setStatusMsg(
      activeVaultId
        ? 'Đã đổi Mật khẩu chủ, mã hóa lại kho cục bộ và đẩy bản mới lên Cloud! Hãy dùng mật khẩu mới khi mở trên thiết bị khác.'
        : 'Đã đổi Mật khẩu chủ và mã hóa lại kho dữ liệu thành công.'
    );
  }

  async function handleForceCheckUpdate() {
    setStatusMsg('Đang kiểm tra bản cập nhật PWA mới nhất...');
    try {
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg) {
          await reg.update();
          if (reg.waiting) {
            reg.waiting.postMessage({ type: 'SKIP_WAITING' });
            window.location.reload();
            return;
          }
        }
      }
      setStatusMsg(`Bạn đang dùng phiên bản mới nhất v${appVersion}.`);
    } catch {
      setStatusMsg(`Phiên bản hiện tại: v${appVersion}.`);
    }
  }

  function applyThemePatch(patch) {
    const next = {
      ...themeDraft,
      ...patch,
    };
    onUpdateCustomTheme(next);
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card wide"
        role="dialog"
        aria-label="Cài đặt, Giao diện RGB và Đồng bộ tự động"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="panel-header">
          <div>
            <h2 className="panel-title">Cài Đặt, Bảng Màu RGB &amp; Đồng Bộ Tự Động</h2>
            <p className="panel-subtitle">
              Phiên bản v{appVersion} • Dữ liệu bản ghi #{state.revision || 1}
            </p>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            Đóng
          </button>
        </div>

        <div
          className="segmented"
          style={{
            marginBottom: '1rem',
            width: '100%',
            display: 'grid',
            gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
          }}
        >
          <button
            type="button"
            id="settings-tab-sync"
            className={tab === 'sync' ? 'active' : ''}
            onClick={() => {
              setTab('sync');
              setStatusMsg('');
            }}
          >
            Đồng bộ Tự động
          </button>
          <button
            type="button"
            id="settings-tab-theme"
            className={tab === 'theme' ? 'active' : ''}
            onClick={() => {
              setTab('theme');
              setStatusMsg('');
            }}
          >
            Màu RGB &amp; Nền
          </button>
          <button
            type="button"
            id="settings-tab-cycle"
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
            id="settings-tab-security"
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
          <div className="notice-box accent" style={{ marginBottom: '0.95rem' }}>
            {statusMsg}
          </div>
        )}

        {/* TAB 1: ZERO-CONFIG AUTO CLOUD SYNC */}
        {tab === 'sync' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.95rem' }}>
            {activeVaultId ? (
              <div className="sync-status-box">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <div>
                    <span className="badge badge-in">ĐANG BẬT ĐỒNG BỘ TỰ ĐỘNG E2EE</span>
                    <div style={{ fontSize: '0.88rem', fontWeight: 700, marginTop: '0.35rem' }}>
                      Tên sổ (Vault ID): <code className="money-num text-accent">{activeVaultId}</code>
                    </div>
                    {syncStatusText && (
                      <div style={{ fontSize: '0.76rem', color: 'var(--text-tertiary)', marginTop: 2 }}>
                        Trạng thái: {syncStatusText}
                      </div>
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={async () => {
                        const ok = await safeCopyText(activeVaultId);
                        setStatusMsg(ok ? `Đã sao chép Tên sổ "${activeVaultId}".` : activeVaultId);
                      }}
                    >
                      Chép Tên sổ
                    </button>
                    <button
                      type="button"
                      id="auto-sync-now-btn"
                      className="btn btn-primary btn-sm"
                      disabled={busy}
                      onClick={handleAutoSyncClick}
                    >
                      {busy ? 'Đang đồng bộ...' : 'Đồng bộ ngay'}
                    </button>
                  </div>
                </div>

                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '0.7rem', lineHeight: 1.55 }}>
                  <strong>Cách đồng bộ sang Điện thoại khác &amp; Máy tính (chỉ 10 giây):</strong>
                  <ol style={{ margin: '0.35rem 0 0', paddingLeft: '1.15rem' }}>
                    <li>Mở link ứng dụng trên thiết bị kia (hoặc cài PWA lên màn hình chính).</li>
                    <li>Chọn tab <strong>Đăng nhập đồng bộ</strong>.</li>
                    <li>Nhập đúng Tên sổ <strong className="money-num">{activeVaultId}</strong> và <strong>Mật khẩu chủ</strong> → xong! Mọi giao dịch sẽ tự đồng bộ 2 chiều theo thời gian thực.</li>
                  </ol>
                </div>
              </div>
            ) : (
              <form onSubmit={handleActivateAutoCloud} className="sync-status-box" style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                <div>
                  <span className="badge badge-amber">CHƯA KÍCH HOẠT ĐỒNG BỘ TỰ ĐỘNG</span>
                  <p style={{ fontSize: '0.81rem', color: 'var(--text-secondary)', marginTop: '0.35rem' }}>
                    Đặt một <strong>Tên sổ (Vault ID)</strong> duy nhất để bật đồng bộ tự động mã hóa AES-256 giữa tất cả điện thoại và máy tính mà không cần cài Google Apps Script.
                  </p>
                </div>
                <div className="form-grid">
                  <div className="form-field">
                    <label htmlFor="activate-vaultid-input">Đặt Tên sổ (Vault ID)</label>
                    <input
                      id="activate-vaultid-input"
                      type="text"
                      className="input money-num"
                      placeholder="Ví dụ: so-tai-chinh-rieng-01"
                      value={newVaultId}
                      onChange={(e) => setNewVaultId(e.target.value)}
                    />
                  </div>
                  {passphrase.trim().length < MIN_CLOUD_PASSPHRASE_LENGTH && (
                    <div className="form-field">
                      <label htmlFor="upgrade-cloud-pass-input">
                        Nâng cấp Mật khẩu chủ (&ge; 8 ký tự cho Cloud)
                      </label>
                      <input
                        id="upgrade-cloud-pass-input"
                        type="password"
                        className="input"
                        placeholder="Nhập mật khẩu mạnh từ 8 ký tự..."
                        value={upgradePass}
                        onChange={(e) => setUpgradePass(e.target.value)}
                      />
                    </div>
                  )}
                </div>
                <div>
                  <button
                    id="activate-auto-cloud-btn"
                    type="submit"
                    className="btn btn-primary"
                    disabled={busy}
                  >
                    {busy ? 'Đang mã hóa & đẩy lên Cloud...' : 'Kích Hoạt Đồng Bộ Tự Động Ngay'}
                  </button>
                </div>
              </form>
            )}

            <div className="notice-box" style={{ fontSize: '0.77rem' }}>
              <strong>Minh bạch bảo mật &amp; dự phòng:</strong> Dữ liệu của bạn được mã hóa AES-256-GCM (PBKDF2 310.000 vòng) ngay trên trình duyệt trước khi truyền qua kênh trung chuyển (ntfy.sh + JSON anchor). Kênh công cộng này miễn phí nên không có cam kết lưu trữ vĩnh viễn như ổ cứng cá nhân; bản gốc luôn nằm trong bộ nhớ thiết bị của bạn và bạn nên thỉnh thoảng bấm <strong>Tải tệp sao lưu (.enc.json)</strong> ở tab Bảo mật để lưu giữ lâu dài.
            </div>

            <div style={{ display: 'flex', gap: '0.55rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleForceCheckUpdate}
              >
                Kiểm tra &amp; Cập nhật phiên bản PWA (v{appVersion})
              </button>
            </div>

            {/* Collapsible Advanced Optional Google Drive Apps Script */}
            <details className="advanced-details">
              <summary>Nâng cao: Kết nối Google Drive Apps Script riêng (Tùy chọn lưu trữ lâu dài)</summary>
              <form onSubmit={handleSaveSync} style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem', marginTop: '0.8rem' }}>
                <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                  Nếu bạn muốn đồng thời đẩy bảng đối soát vào Google Sheet riêng trong Drive, dán mã Apps Script và URL Web App tại đây (không bắt buộc nếu đã dùng Đồng bộ Tự động ở trên).
                </p>

                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    id="copy-apps-script-btn"
                    className="btn btn-secondary btn-sm"
                    onClick={handleCopyAppsScript}
                  >
                    1. Sao chép mã Apps Script
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setSyncSecret(generateRandomSecret(20))}
                  >
                    Đổi khóa bí mật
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

                <label style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', fontSize: '0.8rem', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={exportReadableSheets}
                    onChange={(e) => setExportReadableSheets(e.target.checked)}
                  />
                  <span>Xuất thêm các bảng đối soát VND đọc trực tiếp trên Google Sheet</span>
                </label>

                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <button type="submit" className="btn btn-secondary btn-sm">
                    Lưu cấu hình Drive
                  </button>
                  <button
                    type="button"
                    id="sync-push-btn"
                    className="btn btn-primary btn-sm"
                    disabled={busy || !scriptUrl.trim()}
                    onClick={handlePushNow}
                  >
                    Đẩy lên Drive
                  </button>
                  <button
                    type="button"
                    id="sync-pull-btn"
                    className="btn btn-secondary btn-sm"
                    disabled={busy || !scriptUrl.trim()}
                    onClick={handlePullNow}
                  >
                    Kéo từ Drive
                  </button>
                  <button
                    type="button"
                    id="generate-pairing-btn"
                    className="btn btn-ghost btn-sm"
                    onClick={handleGeneratePairing}
                  >
                    Tạo Mã ghép đôi TDT1
                  </button>
                </div>

                {pairingStr && (
                  <textarea
                    readOnly
                    rows={2}
                    className="input money-num"
                    style={{ width: '100%', fontSize: '0.74rem' }}
                    value={pairingStr}
                  />
                )}
              </form>
            </details>
          </div>
        )}

        {/* TAB 2: RGB COLOR STUDIO & SURFACE MODE */}
        {tab === 'theme' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {/* Surface Mode */}
            <div>
              <div className="section-kicker">1. Chế Độ Nền Giao Diện Vuông Vức</div>
              <div
                className="segmented"
                style={{ width: '100%', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', marginTop: '0.45rem' }}
              >
                {[
                  { id: 'light', label: 'Sáng (Giấy ấm)' },
                  { id: 'dark', label: 'Tối (Đất nung)' },
                  { id: 'oled', label: 'OLED Đen tuyền' },
                ].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    id={`surface-mode-${m.id}`}
                    className={themeDraft.surfaceMode === m.id ? 'active' : ''}
                    onClick={() => applyThemePatch({ surfaceMode: m.id })}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Preset Grid */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.45rem' }}>
                <div className="section-kicker">2. Bảng Màu Cài Sẵn (Hợp Mệnh Thổ &amp; Trading)</div>
                <button
                  type="button"
                  id="reset-theme-default-btn"
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    onUpdateCustomTheme(getDefaultCustomTheme(themeDraft.surfaceMode));
                    setStatusMsg('Đã khôi phục bảng màu mặc định Thành Đầu Thổ.');
                  }}
                >
                  Mặc định Thành Đầu Thổ
                </button>
              </div>
              <div className="preset-grid">
                {COLOR_PRESETS.map((p) => {
                  const isActive = themeDraft.presetId === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      id={`preset-${p.id}`}
                      className={`preset-swatch-card ${isActive ? 'active' : ''}`}
                      onClick={() =>
                        applyThemePatch({
                          presetId: p.id,
                          accentRgb: [...p.accentRgb],
                          bullRgb: [...p.bullRgb],
                          bearRgb: [...p.bearRgb],
                        })
                      }
                    >
                      <div style={{ display: 'flex', gap: 3 }}>
                        <span
                          className="swatch-chip"
                          style={{ background: rgbToHex(p.accentRgb) }}
                        />
                        <span
                          className="swatch-chip"
                          style={{ background: rgbToHex(p.bullRgb) }}
                        />
                        <span
                          className="swatch-chip"
                          style={{ background: rgbToHex(p.bearRgb) }}
                        />
                      </div>
                      <span className="preset-swatch-name">{p.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Live Mini Preview */}
            <div className="theme-live-preview">
              <div className="theme-preview-hero">
                <div style={{ fontSize: '0.7rem', opacity: 0.85, textTransform: 'uppercase' }}>Xem trước trực tiếp</div>
                <div className="money-num" style={{ fontSize: '1.05rem', fontWeight: 700 }}>
                  128.500.000 ₫
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                <span className="btn btn-primary btn-sm" style={{ pointerEvents: 'none' }}>
                  Nút chủ đạo
                </span>
                <span className="badge badge-in money-num">+4,85% Nến Tăng</span>
                <span className="badge badge-out money-num">-1,20% Nến Giảm</span>
              </div>
            </div>

            {/* Full RGB Sliders */}
            <div>
              <div className="section-kicker" style={{ marginBottom: '0.5rem' }}>
                3. Tùy Chỉnh Chính Xác Theo Bộ Màu RGB (0 – 255)
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                <RgbChannelEditor
                  idPrefix="rgb-accent"
                  label="Màu Chủ Đạo (Accent)"
                  description="Áp dụng cho khung Hero, nút chính, đường biểu đồ & viền nhấn"
                  rgb={themeDraft.accentRgb}
                  onChange={(rgb) => applyThemePatch({ presetId: 'custom', accentRgb: rgb })}
                />
                <RgbChannelEditor
                  idPrefix="rgb-bull"
                  label="Màu Tăng / Thu / Nến Xanh (Bull)"
                  description="Áp dụng cho dòng tiền vào, lãi đầu tư & nến tăng TradingView"
                  rgb={themeDraft.bullRgb}
                  onChange={(rgb) => applyThemePatch({ presetId: 'custom', bullRgb: rgb })}
                />
                <RgbChannelEditor
                  idPrefix="rgb-bear"
                  label="Màu Giảm / Chi / Nến Đỏ (Bear)"
                  description="Áp dụng cho chi tiêu, dư nợ & nến giảm TradingView"
                  rgb={themeDraft.bearRgb}
                  onChange={(rgb) => applyThemePatch({ presetId: 'custom', bearRgb: rgb })}
                />
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: CYCLE & BUDGET */}
        {tab === 'cycle' && (
          <form onSubmit={handleSaveCycleSettings} className="form-grid">
            <div className="form-field full">
              <div className="notice-box" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                <span>Cần điều chỉnh hoặc khai báo số dư tiết kiệm / ngân hàng có sẵn từ trước?</span>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    onClose();
                    onOpenOpeningModal?.();
                  }}
                >
                  Mở Khai Báo Số Dư Có Sẵn
                </button>
              </div>
            </div>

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

        {/* TAB 4: SECURITY & BACKUP */}
        {tab === 'security' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div style={{ padding: '0.85rem', border: '1px solid var(--border-subtle)', background: 'var(--bg-muted)' }}>
              <strong style={{ fontSize: '0.88rem' }}>Tải Bản Sao Lưu Mã Hóa Ra Tệp (.enc.json)</strong>
              <p style={{ fontSize: '0.79rem', color: 'var(--text-secondary)', margin: '0.3rem 0 0.7rem' }}>
                Lưu tệp này vào Google Drive cá nhân hoặc máy tính để dự phòng vĩnh viễn. Tệp được mã hóa AES-256-GCM, chỉ mở được bằng Mật khẩu chủ của bạn.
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
                <label htmlFor="new-pass-input">
                  Đổi Mật khẩu chủ mới ({activeVaultId ? `tối thiểu ${MIN_CLOUD_PASSPHRASE_LENGTH} ký tự` : 'tối thiểu 4 ký tự'})
                </label>
                <input
                  id="new-pass-input"
                  type="password"
                  className="input"
                  placeholder="Nhập mật khẩu mới..."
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
                padding: '0.85rem',
                border: '1px solid var(--border-subtle)',
                background: 'var(--bg-surface)',
              }}
            >
              <strong style={{ fontSize: '0.86rem' }}>
                Gỡ Sổ &amp; Xóa Sạch Dấu Vết Trên Thiết Bị Này (Máy Công Ty / Cài Lại)
              </strong>
              <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', margin: '0.28rem 0 0.65rem' }}>
                {isEphemeral
                  ? 'Bạn đang ở Chế độ Máy công ty (chỉ lưu trên RAM) — bấm Khóa hoặc đóng tab là xóa trắng 100%.'
                  : 'Xóa toàn bộ kho mã hóa cục bộ khỏi trình duyệt thiết bị này (bản đã đồng bộ trên Cloud vẫn giữ nguyên).'}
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
