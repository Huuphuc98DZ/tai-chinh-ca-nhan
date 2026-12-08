import { useState } from 'react';
import { IconLock, IconTheme } from './Icons.jsx';

export default function LockGate({
  hasVault,
  theme,
  onToggleTheme,
  onUnlock,
  onCreateNewVault,
  onPairRemoteDevice,
  onRestoreBackupFile,
}) {
  const [setupTab, setSetupTab] = useState('new'); // 'new' | 'pair' | 'backup'
  const [passphrase, setPassphrase] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [pairingToken, setPairingToken] = useState('');
  const [ephemeralMode, setEphemeralMode] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleUnlockSubmit(e) {
    e.preventDefault();
    setErrorMsg('');
    if (!passphrase || passphrase.trim().length < 4) {
      setErrorMsg('Vui lòng nhập Mật khẩu chủ / Mã PIN (tối thiểu 4 ký tự).');
      return;
    }
    setBusy(true);
    try {
      await onUnlock(passphrase);
    } catch {
      setErrorMsg('Mật khẩu chủ hoặc Mã PIN không chính xác.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSetupSubmit(e) {
    e.preventDefault();
    setErrorMsg('');
    if (!passphrase || passphrase.trim().length < 4) {
      setErrorMsg('Mật khẩu chủ / Mã PIN cần tối thiểu 4 ký tự.');
      return;
    }

    if (setupTab === 'new') {
      if (passphrase !== confirmPass) {
        setErrorMsg('Xác nhận mật khẩu chưa khớp.');
        return;
      }
      setBusy(true);
      try {
        await onCreateNewVault(passphrase, ephemeralMode);
      } catch (err) {
        setErrorMsg(err?.message || 'Không thể khởi tạo kho mã hóa.');
      } finally {
        setBusy(false);
      }
      return;
    }

    if (setupTab === 'pair') {
      if (!pairingToken.trim().startsWith('TDT1.')) {
        setErrorMsg('Mã ghép đôi không hợp lệ (cần bắt đầu bằng TDT1.).');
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
              <p style={{ fontSize: '0.76rem', color: 'var(--text-tertiary)' }}>
                Kho dữ liệu riêng tư • Mã hóa AES-256-GCM
              </p>
            </div>
          </div>
          <button
            type="button"
            id="lock-theme-toggle-btn"
            className="icon-btn"
            onClick={onToggleTheme}
            title="Chuyển chế độ Sáng / Tối"
          >
            <IconTheme dark={theme === 'dark'} />
          </button>
        </div>

        {hasVault ? (
          <form onSubmit={handleUnlockSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
              Dữ liệu trên thiết bị này đang được khóa bảo mật. Nhập Mật khẩu chủ / Mã PIN để mở khóa.
            </p>
            <div className="form-field">
              <label htmlFor="unlock-passphrase-input">Mật khẩu chủ / Mã PIN</label>
              <input
                id="unlock-passphrase-input"
                type="password"
                className="input"
                autoFocus
                placeholder="Nhập mã PIN hoặc mật khẩu..."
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
              {busy ? 'Đang giải mã...' : 'Mở khóa Sổ Tài Chính'}
            </button>
          </form>
        ) : (
          <div>
            <div className="segmented" style={{ width: '100%', marginBottom: '1rem', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)' }}>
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
                id="tab-setup-pair"
                className={setupTab === 'pair' ? 'active' : ''}
                onClick={() => {
                  setSetupTab('pair');
                  setErrorMsg('');
                }}
              >
                Ghép thiết bị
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

            <form onSubmit={handleSetupSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <label
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '0.55rem',
                  padding: '0.62rem 0.75rem',
                  borderRadius: '10px',
                  background: 'var(--bg-muted)',
                  fontSize: '0.78rem',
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
                  <strong>Chế độ Máy công ty / Dùng tạm thời:</strong> Chỉ giữ dữ liệu trên RAM và tự động che số dư khi chuyển cửa sổ; đóng tab hoặc bấm Khóa sẽ xóa trắng 100% khỏi máy này.
                </span>
              </label>
              {setupTab === 'new' && (
                <>
                  <p style={{ fontSize: '0.83rem', color: 'var(--text-secondary)' }}>
                    Thiết lập Mật khẩu chủ (hoặc Mã PIN từ 4 ký tự) để mã hóa toàn bộ số liệu tài chính trên thiết bị và khi đồng bộ Google Drive.
                  </p>
                  <div className="form-field">
                    <label htmlFor="setup-passphrase-input">Đặt Mật khẩu chủ / Mã PIN</label>
                    <input
                      id="setup-passphrase-input"
                      type="password"
                      className="input"
                      placeholder="Tối thiểu 4 ký tự..."
                      value={passphrase}
                      onChange={(e) => setPassphrase(e.target.value)}
                    />
                  </div>
                  <div className="form-field">
                    <label htmlFor="setup-confirm-input">Nhập lại để xác nhận</label>
                    <input
                      id="setup-confirm-input"
                      type="password"
                      className="input"
                      placeholder="Nhập lại mật khẩu / PIN..."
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
                    {busy ? 'Đang khởi tạo...' : 'Tạo Kho Bảo Mật & Bắt Đầu'}
                  </button>
                </>
              )}

              {setupTab === 'pair' && (
                <>
                  <p style={{ fontSize: '0.83rem', color: 'var(--text-secondary)' }}>
                    Dán <strong>Mã ghép đôi (TDT1...)</strong> tạo từ máy chính và nhập Mật khẩu chủ để kéo toàn bộ dữ liệu từ Google Drive cá nhân về thiết bị này.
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
                    <label htmlFor="pair-passphrase-input">Mật khẩu chủ / Mã PIN</label>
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
                    {busy ? 'Đang kết nối & giải mã...' : 'Kết Nối & Đồng Bộ Về Máy Này'}
                  </button>
                </>
              )}

              {setupTab === 'backup' && (
                <>
                  <p style={{ fontSize: '0.83rem', color: 'var(--text-secondary)' }}>
                    Nhập Mật khẩu chủ rồi chọn tệp sao lưu mã hóa (<code>.enc.json</code>) từ máy hoặc thư mục Google Drive của bạn.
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
