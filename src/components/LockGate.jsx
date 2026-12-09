import { useState } from 'react';
import { MIN_CLOUD_PASSPHRASE_LENGTH, normalizeVaultId } from '../core/autoCloudSync.js';
import { IconLock, IconTheme } from './Icons.jsx';

export default function LockGate({
  hasVault,
  savedVaultId = '',
  surfaceMode = 'light',
  onToggleTheme,
  onUnlock,
  onCreateNewVault,
  onCloudLogin,
  onPairRemoteDevice,
  onRestoreBackupFile,
  onResetLocalVault,
}) {
  const [setupTab, setSetupTab] = useState('cloud'); // 'cloud' | 'new' | 'backup'
  const [vaultId, setVaultId] = useState('');
  const [enableCloudSync, setEnableCloudSync] = useState(true);
  const [passphrase, setPassphrase] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [showLegacyPair, setShowLegacyPair] = useState(false);
  const [pairingToken, setPairingToken] = useState('');
  const [ephemeralMode, setEphemeralMode] = useState(false);
  const [showSwitchConfirm, setShowSwitchConfirm] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleUnlockSubmit(e) {
    e.preventDefault();
    setErrorMsg('');
    if (!passphrase || passphrase.trim().length < 4) {
      setErrorMsg('Vui lòng nhập Mật khẩu chủ (tối thiểu 4 ký tự).');
      return;
    }
    setBusy(true);
    try {
      await onUnlock(passphrase);
    } catch {
      setErrorMsg('Mật khẩu chủ chưa chính xác.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSetupSubmit(e) {
    e.preventDefault();
    setErrorMsg('');

    if (setupTab === 'new') {
      const cleanId = normalizeVaultId(vaultId);
      if (enableCloudSync) {
        if (!cleanId || cleanId.length < 3) {
          setErrorMsg('Hãy đặt Tên sổ (ít nhất 3 ký tự, ví dụ: so-tai-chinh-2026) để tự động đồng bộ đa thiết bị.');
          return;
        }
        if (!passphrase || passphrase.trim().length < MIN_CLOUD_PASSPHRASE_LENGTH) {
          setErrorMsg(
            `Để bảo mật khi đồng bộ tự động qua Cloud, Mật khẩu chủ cần từ ${MIN_CLOUD_PASSPHRASE_LENGTH} ký tự trở lên (nên gồm chữ + số).`
          );
          return;
        }
      } else if (!passphrase || passphrase.trim().length < 4) {
        setErrorMsg('Mật khẩu chủ cần tối thiểu 4 ký tự.');
        return;
      }

      if (passphrase !== confirmPass) {
        setErrorMsg('Xác nhận mật khẩu chưa khớp.');
        return;
      }

      setBusy(true);
      try {
        await onCreateNewVault(passphrase, ephemeralMode, enableCloudSync ? cleanId : '');
      } catch (err) {
        setErrorMsg(err?.message || 'Không thể khởi tạo kho mã hóa.');
      } finally {
        setBusy(false);
      }
      return;
    }

    if (setupTab === 'cloud') {
      if (showLegacyPair) {
        if (!pairingToken.trim().startsWith('TDT1.')) {
          setErrorMsg('Mã ghép đôi không hợp lệ (cần bắt đầu bằng TDT1.).');
          return;
        }
        if (!passphrase || passphrase.trim().length < 4) {
          setErrorMsg('Vui lòng nhập Mật khẩu chủ.');
          return;
        }
        setBusy(true);
        try {
          await onPairRemoteDevice(pairingToken.trim(), passphrase, ephemeralMode);
        } catch (err) {
          setErrorMsg(
            err?.message === 'INVALID_PASSPHRASE'
              ? 'Sai Mật khẩu chủ nên không thể giải mã Mã ghép đôi.'
              : `Lỗi kết nối đồng bộ: ${err?.message || 'Kiểm tra lại mã ghép đôi'}`
          );
        } finally {
          setBusy(false);
        }
        return;
      }

      const cleanId = normalizeVaultId(vaultId);
      if (!cleanId || cleanId.length < 3) {
        setErrorMsg('Nhập Tên sổ (Vault ID) mà bạn đã tạo trên thiết bị chính.');
        return;
      }
      if (!passphrase || passphrase.trim().length < MIN_CLOUD_PASSPHRASE_LENGTH) {
        setErrorMsg(
          `Mật khẩu đồng bộ cần tối thiểu ${MIN_CLOUD_PASSPHRASE_LENGTH} ký tự.`
        );
        return;
      }

      setBusy(true);
      try {
        await onCloudLogin(cleanId, passphrase, ephemeralMode);
      } catch (err) {
        if (err?.message === 'CLOUD_VAULT_NOT_FOUND') {
          setErrorMsg(
            'Chưa tìm thấy dữ liệu khớp với Tên sổ & Mật khẩu này trên Cloud. Hãy kiểm tra lại chính tả (phân biệt mật khẩu hoa/thường), đảm bảo máy chính đã lưu bản đồng bộ, hoặc sang tab "Tạo sổ mới".'
          );
        } else {
          setErrorMsg(`Không thể kéo dữ liệu đồng bộ: ${err?.message || 'Kiểm tra kết nối mạng'}`);
        }
      } finally {
        setBusy(false);
      }
    }
  }

  async function handleBackupUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    if (!passphrase || passphrase.trim().length < 4) {
      setErrorMsg('Hãy nhập Mật khẩu chủ của bản sao lưu trước khi chọn tệp.');
      e.target.value = '';
      return;
    }
    setBusy(true);
    try {
      const content = await file.text();
      const envelope = JSON.parse(content);
      await onRestoreBackupFile(envelope, passphrase, ephemeralMode);
    } catch {
      setErrorMsg('Không thể giải mã tệp sao lưu. Kiểm tra lại Mật khẩu chủ hoặc định dạng tệp.');
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  }

  return (
    <div className="lock-screen">
      <div className="lock-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.7rem' }}>
            <div className="brand-mark">
              <IconLock size={18} />
            </div>
            <div>
              <h1 style={{ fontSize: '1.12rem', fontWeight: 700 }}>Sổ Tài Chính Cá Nhân</h1>
              <p style={{ fontSize: '0.74rem', color: 'var(--text-tertiary)' }}>
                Bản v6.0 • AI Chatbot • Crypto 5-CEX • Công Nợ &amp; Dự Án • Auto Sync
              </p>
            </div>
          </div>
          <button
            type="button"
            id="lock-theme-toggle-btn"
            className="icon-btn"
            onClick={onToggleTheme}
            title="Chuyển chế độ Sáng / Tối / OLED"
          >
            <IconTheme dark={surfaceMode !== 'light'} />
          </button>
        </div>

        {hasVault ? (
          <form onSubmit={handleUnlockSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
            <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
              Dữ liệu trên thiết bị này đang được khóa mã hóa. Nhập Mật khẩu chủ để mở khóa &amp; tự đồng bộ bản mới nhất.
            </p>
            {savedVaultId && (
              <div className="notice-box" style={{ padding: '0.5rem 0.7rem', fontSize: '0.78rem' }}>
                Đang liên kết Sổ Cloud: <strong className="money-num">{savedVaultId}</strong>
              </div>
            )}
            <div className="form-field">
              <label htmlFor="unlock-passphrase-input">Mật khẩu chủ</label>
              <input
                id="unlock-passphrase-input"
                type="password"
                className="input"
                autoFocus
                placeholder="Nhập mật khẩu mở khóa..."
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
              />
            </div>
            {errorMsg && (
              <p className="text-out" style={{ fontSize: '0.81rem', fontWeight: 500 }}>
                {errorMsg}
              </p>
            )}
            <button
              id="unlock-submit-btn"
              type="submit"
              className="btn btn-primary"
              disabled={busy}
              style={{ width: '100%', padding: '0.72rem' }}
            >
              {busy ? 'Đang giải mã...' : 'Mở Khóa Sổ Tài Chính'}
            </button>

            <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '0.75rem', textAlign: 'center' }}>
              {!showSwitchConfirm ? (
                <button
                  type="button"
                  id="switch-vault-trigger-btn"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setShowSwitchConfirm(true)}
                >
                  Đăng nhập Sổ khác / Chuyển sang Đồng bộ Tự động v3
                </button>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  <p style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                    Thao tác này sẽ gỡ bản lưu cũ trên trình duyệt này để bạn đăng nhập bằng <strong>Tên sổ + Mật khẩu</strong> hoặc tạo sổ mới.
                  </p>
                  <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'center' }}>
                    <button
                      type="button"
                      id="switch-vault-confirm-btn"
                      className="btn btn-secondary btn-sm text-out"
                      onClick={async () => {
                        await onResetLocalVault?.();
                        setShowSwitchConfirm(false);
                        setPassphrase('');
                      }}
                    >
                      Gỡ bản cũ trên máy này
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setShowSwitchConfirm(false)}
                    >
                      Hủy
                    </button>
                  </div>
                </div>
              )}
            </div>
          </form>
        ) : (
          <div>
            <div
              className="segmented"
              style={{ width: '100%', marginBottom: '0.95rem', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)' }}
            >
              <button
                type="button"
                id="tab-setup-new"
                className={setupTab === 'new' ? 'active' : ''}
                onClick={() => {
                  setSetupTab('new');
                  setErrorMsg('');
                }}
              >
                Tạo sổ mới
              </button>
              <button
                type="button"
                id="tab-setup-cloud"
                className={setupTab === 'cloud' ? 'active' : ''}
                onClick={() => {
                  setSetupTab('cloud');
                  setErrorMsg('');
                }}
              >
                Đăng nhập đồng bộ
              </button>
              <button
                type="button"
                id="tab-setup-backup"
                className={setupTab === 'backup' ? 'active' : ''}
                onClick={() => {
                  setSetupTab('backup');
                  setErrorMsg('');
                }}
              >
                Khôi phục tệp
              </button>
            </div>

            <form onSubmit={handleSetupSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '0.82rem' }}>
              <label
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '0.55rem',
                  padding: '0.6rem 0.72rem',
                  border: '1px solid var(--border-subtle)',
                  background: 'var(--bg-muted)',
                  fontSize: '0.77rem',
                  color: 'var(--text-secondary)',
                  cursor: 'pointer',
                }}
              >
                <input
                  id="ephemeral-office-mode-toggle"
                  type="checkbox"
                  checked={ephemeralMode}
                  onChange={(e) => setEphemeralMode(e.target.checked)}
                  style={{ marginTop: 2 }}
                />
                <span>
                  <strong>Chế độ Máy công ty (Chỉ giữ trên RAM):</strong> Tự che số khi đổi tab, đóng trình duyệt xóa sạch 100% khỏi máy này (vẫn đồng bộ lên Cloud khi bạn ghi giao dịch).
                </span>
              </label>

              {setupTab === 'new' && (
                <>
                  <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                    Đặt <strong>Tên sổ</strong> &amp; <strong>Mật khẩu chủ</strong> 1 lần duy nhất. Trên điện thoại thứ 2 và máy tính, chỉ cần nhập đúng 2 ô này là tự đồng bộ tức thì!
                  </p>

                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.8rem', cursor: 'pointer' }}>
                    <input
                      id="enable-auto-cloud-toggle"
                      type="checkbox"
                      checked={enableCloudSync}
                      onChange={(e) => setEnableCloudSync(e.target.checked)}
                    />
                    <span>
                      <strong>Bật Đồng bộ Tự động đa thiết bị</strong> (Mã hóa đầu-cuối AES-256, không cần cấu hình)
                    </span>
                  </label>

                  {enableCloudSync && (
                    <div className="form-field">
                      <label htmlFor="setup-vaultid-input">Tên sổ đồng bộ (Vault ID riêng của bạn)</label>
                      <input
                        id="setup-vaultid-input"
                        type="text"
                        className="input money-num"
                        placeholder="Ví dụ: so-tai-chinh-rieng-01"
                        value={vaultId}
                        onChange={(e) => setVaultId(e.target.value)}
                      />
                      {vaultId.trim() && (
                        <span style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)' }}>
                          Mã chuẩn hóa: <strong className="money-num">{normalizeVaultId(vaultId)}</strong>
                        </span>
                      )}
                    </div>
                  )}

                  <div className="form-field">
                    <label htmlFor="setup-passphrase-input">
                      Đặt Mật khẩu chủ {enableCloudSync ? `(từ ${MIN_CLOUD_PASSPHRASE_LENGTH} ký tự trở lên)` : '(tối thiểu 4 ký tự)'}
                    </label>
                    <input
                      id="setup-passphrase-input"
                      type="password"
                      className="input"
                      placeholder={enableCloudSync ? 'Tối thiểu 8 ký tự (nên có chữ + số)...' : 'Tối thiểu 4 ký tự...'}
                      value={passphrase}
                      onChange={(e) => setPassphrase(e.target.value)}
                    />
                  </div>
                  <div className="form-field">
                    <label htmlFor="setup-confirm-input">Nhập lại mật khẩu xác nhận</label>
                    <input
                      id="setup-confirm-input"
                      type="password"
                      className="input"
                      placeholder="Nhập lại mật khẩu..."
                      value={confirmPass}
                      onChange={(e) => setConfirmPass(e.target.value)}
                    />
                  </div>
                  {errorMsg && (
                    <p className="text-out" style={{ fontSize: '0.81rem', fontWeight: 500 }}>
                      {errorMsg}
                    </p>
                  )}
                  <button
                    id="setup-create-btn"
                    type="submit"
                    className="btn btn-primary"
                    disabled={busy}
                    style={{ width: '100%', padding: '0.72rem' }}
                  >
                    {busy ? 'Đang tạo kho mã hóa & đồng bộ...' : 'Tạo Sổ Bảo Mật & Bắt Đầu'}
                  </button>
                </>
              )}

              {setupTab === 'cloud' && (
                <>
                  {!showLegacyPair ? (
                    <>
                      <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                        Nhập đúng <strong>Tên sổ</strong> và <strong>Mật khẩu chủ</strong> bạn đã đặt trên điện thoại/máy tính chính. Mọi dữ liệu sẽ tự tải về và đồng bộ thời gian thực!
                      </p>
                      <div className="form-field">
                        <label htmlFor="cloud-vaultid-input">Tên sổ (Vault ID)</label>
                        <input
                          id="cloud-vaultid-input"
                          type="text"
                          className="input money-num"
                          placeholder="Ví dụ: so-tai-chinh-rieng-01"
                          value={vaultId}
                          onChange={(e) => setVaultId(e.target.value)}
                        />
                      </div>
                      <div className="form-field">
                        <label htmlFor="cloud-passphrase-input">Mật khẩu chủ</label>
                        <input
                          id="cloud-passphrase-input"
                          type="password"
                          className="input"
                          placeholder="Nhập mật khẩu chủ (>= 8 ký tự)..."
                          value={passphrase}
                          onChange={(e) => setPassphrase(e.target.value)}
                        />
                      </div>
                      {errorMsg && (
                        <p className="text-out" style={{ fontSize: '0.81rem', fontWeight: 500 }}>
                          {errorMsg}
                        </p>
                      )}
                      <button
                        id="cloud-login-submit-btn"
                        type="submit"
                        className="btn btn-primary"
                        disabled={busy}
                        style={{ width: '100%', padding: '0.72rem' }}
                      >
                        {busy ? 'Đang kéo & giải mã từ Cloud...' : 'Đăng Nhập & Tự Động Đồng Bộ'}
                      </button>
                      <div style={{ textAlign: 'center' }}>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => {
                            setShowLegacyPair(true);
                            setErrorMsg('');
                          }}
                        >
                          Dùng Mã ghép đôi Google Drive (TDT1...) →
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                        Dán <strong>Mã ghép đôi (TDT1...)</strong> từ Google Apps Script cá nhân và nhập Mật khẩu chủ.
                      </p>
                      <div className="form-field">
                        <label htmlFor="pair-token-input">Mã ghép đôi thiết bị (TDT1...)</label>
                        <textarea
                          id="pair-token-input"
                          rows={3}
                          className="input"
                          placeholder="TDT1.eyJ2Ijox..."
                          value={pairingToken}
                          onChange={(e) => setPairingToken(e.target.value)}
                        />
                      </div>
                      <div className="form-field">
                        <label htmlFor="pair-passphrase-input">Mật khẩu chủ</label>
                        <input
                          id="pair-passphrase-input"
                          type="password"
                          className="input"
                          placeholder="Nhập mật khẩu chủ..."
                          value={passphrase}
                          onChange={(e) => setPassphrase(e.target.value)}
                        />
                      </div>
                      {errorMsg && (
                        <p className="text-out" style={{ fontSize: '0.81rem', fontWeight: 500 }}>
                          {errorMsg}
                        </p>
                      )}
                      <button
                        id="pair-submit-btn"
                        type="submit"
                        className="btn btn-primary"
                        disabled={busy}
                        style={{ width: '100%', padding: '0.72rem' }}
                      >
                        {busy ? 'Đang kết nối & giải mã...' : 'Kết Nối Google Drive Về Máy Này'}
                      </button>
                      <div style={{ textAlign: 'center' }}>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => {
                            setShowLegacyPair(false);
                            setErrorMsg('');
                          }}
                        >
                          ← Quay lại Đăng nhập bằng Tên sổ + Mật khẩu
                        </button>
                      </div>
                    </>
                  )}
                </>
              )}

              {setupTab === 'backup' && (
                <>
                  <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                    Nhập Mật khẩu chủ rồi chọn tệp sao lưu mã hóa (<code>.enc.json</code>) đã tải về trước đó.
                  </p>
                  <div className="form-field">
                    <label htmlFor="backup-passphrase-input">Mật khẩu chủ của bản sao lưu</label>
                    <input
                      id="backup-passphrase-input"
                      type="password"
                      className="input"
                      placeholder="Nhập mật khẩu chủ..."
                      value={passphrase}
                      onChange={(e) => setPassphrase(e.target.value)}
                    />
                  </div>
                  <div className="form-field">
                    <label htmlFor="backup-file-input">Chọn tệp sao lưu (.json)</label>
                    <input
                      id="backup-file-input"
                      type="file"
                      accept=".json,application/json"
                      className="input"
                      onChange={handleBackupUpload}
                    />
                  </div>
                  {errorMsg && (
                    <p className="text-out" style={{ fontSize: '0.81rem', fontWeight: 500 }}>
                      {errorMsg}
                    </p>
                  )}
                </>
              )}
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
