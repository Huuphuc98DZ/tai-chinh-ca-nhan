import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import CashflowView from './components/CashflowView.jsx';
import DashboardView from './components/DashboardView.jsx';
import {
  IconChevronLeft,
  IconChevronRight,
  IconEye,
  IconLedger,
  IconLock,
  IconOverview,
  IconPlus,
  IconSettings,
  IconSync,
  IconTheme,
  IconWallet,
  IconWealth,
} from './components/Icons.jsx';
import LockGate from './components/LockGate.jsx';
import QuickBar from './components/QuickBar.jsx';
import QuickEntryModal from './components/QuickEntryModal.jsx';
import SettingsSyncModal from './components/SettingsSyncModal.jsx';
import WalletsCardsView from './components/WalletsCardsView.jsx';
import WealthProjectsView from './components/WealthProjectsView.jsx';
import { decryptPayload, parsePairingToken } from './core/cryptoVault.js';
import { createInitialState } from './core/defaultState.js';
import {
  addInstallment,
  addRecurringBill,
  addTransaction,
  computeFinancialOverview,
  createDebtRecord,
  deleteInstallment,
  deleteRecurringBill,
  deleteSideProject,
  deleteTransaction,
  getTodayISO,
  payRecurringBill,
  recordInstallmentMonth,
  recordSideProjectPayment,
  settleDebtRecord,
  shiftCycleDate,
  updateCategoryCap,
  updateInvestmentValuation,
  upsertInvestmentChannel,
  upsertSideProject,
  upsertWallet,
} from './core/financeEngine.js';
import {
  getSavedThemePreference,
  hasExistingLocalVault,
  loadEncryptedState,
  loadEncryptedSyncConfig,
  pullFromGoogleDriveSync,
  pushToGoogleDriveSync,
  saveEncryptedState,
  saveEncryptedSyncConfig,
  saveThemePreference,
  wipeLocalDeviceVault,
} from './core/storageAndSync.js';

const VIEW_META = {
  dashboard: {
    title: 'Tổng Quan Tài Chính & Tài Sản Ròng',
    subtitle: 'Kiểm soát toàn diện dòng tiền vào - ra, ngân sách 3 trụ cột và tổng tài sản thực',
  },
  cashflow: {
    title: 'Sổ Thu Chi, Ngân Sách & Hóa Đơn Định Kỳ',
    subtitle: 'Truy xuất tức thì mọi giao dịch, cảnh báo trần chi tiêu và nhắc chi cố định',
  },
  wallets: {
    title: 'Ngân Hàng, Ví Điện Tử & Thẻ Tín Dụng',
    subtitle: 'Quản lý số dư thanh khoản, chuyển tiền nội bộ, sao kê thẻ và trả góp hàng tháng',
  },
  wealth: {
    title: 'Đầu Tư / Tiết Kiệm, Dự Án Ngoài & Công Nợ',
    subtitle: 'Ví linh hoạt MoMo, danh mục Crypto, tiến độ dự án làm thêm và sổ công nợ',
  },
};

export default function App() {
  const [checkingVault, setCheckingVault] = useState(true);
  const [vaultExists, setVaultExists] = useState(false);
  const [theme, setTheme] = useState(() => getSavedThemePreference());

  const [isUnlocked, setIsUnlocked] = useState(false);
  const [isEphemeral, setIsEphemeral] = useState(false);
  const [sessionPassphrase, setSessionPassphrase] = useState('');
  const [financeState, setFinanceState] = useState(null);
  const [syncConfig, setSyncConfig] = useState({
    scriptUrl: '',
    syncSecret: '',
    exportReadableSheets: false,
  });
  const [syncIndicator, setSyncIndicator] = useState(''); // '' | 'syncing' | 'ok' | 'err'

  const [activeView, setActiveView] = useState('dashboard');
  const [cycleRefDate, setCycleRefDate] = useState(() => getTodayISO());
  const [showQuickModal, setShowQuickModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);

  const lastActivityRef = useRef(0);

  // Sync theme to DOM & mobile browser status bar
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    if (!isEphemeral) {
      saveThemePreference(theme);
    }
    const metaTheme = document.getElementById('meta-theme-color');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'dark' ? '#191412' : '#FAF7F2');
    }
  }, [theme, isEphemeral]);

  useEffect(() => {
    hasExistingLocalVault().then((exists) => {
      setVaultExists(exists);
      setCheckingVault(false);
    });
  }, []);

  const handleLockNow = useCallback(() => {
    setIsUnlocked(false);
    setIsEphemeral(false);
    setSessionPassphrase('');
    setFinanceState(null);
    setShowQuickModal(false);
    setShowSettingsModal(false);
  }, []);

  // In Office PC / Ephemeral mode, automatically hide balances (***) whenever switching away from the browser tab
  useEffect(() => {
    if (!isUnlocked || !isEphemeral) return undefined;
    const onVisibility = () => {
      if (document.hidden) {
        setFinanceState((prev) =>
          prev
            ? { ...prev, settings: { ...prev.settings, privacyMask: true } }
            : prev
        );
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [isUnlocked, isEphemeral]);

  // Auto-lock on inactivity
  useEffect(() => {
    if (!isUnlocked || !financeState) return undefined;
    lastActivityRef.current = Date.now();
    const minutes = Number(financeState.settings?.autoLockMinutes) || 0;
    if (minutes <= 0) return undefined;

    const markActive = () => {
      lastActivityRef.current = Date.now();
    };
    window.addEventListener('pointerdown', markActive, { passive: true });
    window.addEventListener('keydown', markActive, { passive: true });
    window.addEventListener('touchstart', markActive, { passive: true });

    const timer = setInterval(() => {
      if (Date.now() - lastActivityRef.current > minutes * 60 * 1000) {
        handleLockNow();
      }
    }, 15000);

    return () => {
      window.removeEventListener('pointerdown', markActive);
      window.removeEventListener('keydown', markActive);
      window.removeEventListener('touchstart', markActive);
      clearInterval(timer);
    };
  }, [isUnlocked, financeState, handleLockNow]);

  const commitState = useCallback(
    async (updater) => {
      setFinanceState((prev) => {
        if (!prev) return prev;
        const next = typeof updater === 'function' ? updater(prev) : updater;
        if (sessionPassphrase && !isEphemeral) {
          saveEncryptedState(next, sessionPassphrase);
        }
        return next;
      });
    },
    [sessionPassphrase, isEphemeral]
  );

  async function handleUnlock(pass) {
    const loaded = await loadEncryptedState(pass);
    const loadedSync = await loadEncryptedSyncConfig(pass);
    setIsEphemeral(false);
    setSessionPassphrase(pass);
    setFinanceState(loaded);
    setSyncConfig(loadedSync);
    if (loaded?.settings?.theme) {
      setTheme(loaded.settings.theme);
    }
    lastActivityRef.current = Date.now();
    setIsUnlocked(true);
  }

  async function handleCreateNewVault(pass, ephemeral = false) {
    const initial = createInitialState();
    initial.settings.theme = theme;
    setIsEphemeral(Boolean(ephemeral));
    if (!ephemeral) {
      await saveEncryptedState(initial, pass);
      setVaultExists(true);
    }
    setSessionPassphrase(pass);
    setFinanceState(initial);
    lastActivityRef.current = Date.now();
    setIsUnlocked(true);
  }

  async function handlePairRemoteDevice(tokenStr, pass, ephemeral = false) {
    const cfg = await parsePairingToken(tokenStr, pass);
    const pulled = await pullFromGoogleDriveSync(pass, cfg);
    const nextState = pulled.empty || !pulled.state ? createInitialState() : pulled.state;
    setIsEphemeral(Boolean(ephemeral));
    if (!ephemeral) {
      await saveEncryptedState(nextState, pass);
      await saveEncryptedSyncConfig(cfg, pass);
      setVaultExists(true);
    }
    setSessionPassphrase(pass);
    setSyncConfig(cfg);
    setFinanceState(nextState);
    lastActivityRef.current = Date.now();
    setIsUnlocked(true);
  }

  async function handleRestoreBackupFile(envelope, pass, ephemeral = false) {
    const restored = await decryptPayload(envelope, pass);
    if (!restored || !Array.isArray(restored.wallets)) {
      throw new Error('INVALID_BACKUP_SCHEMA');
    }
    setIsEphemeral(Boolean(ephemeral));
    if (!ephemeral) {
      await saveEncryptedState(restored, pass);
      setVaultExists(true);
    }
    setSessionPassphrase(pass);
    setFinanceState(restored);
    lastActivityRef.current = Date.now();
    setIsUnlocked(true);
  }

  function handleToggleTheme() {
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    setTheme(nextTheme);
    if (isUnlocked && financeState) {
      commitState((s) => ({
        ...s,
        settings: { ...s.settings, theme: nextTheme },
      }));
    }
  }

  function handleTogglePrivacyMask() {
    commitState((s) => ({
      ...s,
      settings: { ...s.settings, privacyMask: !s.settings?.privacyMask },
    }));
  }

  async function handleQuickCloudSync() {
    if (!syncConfig?.scriptUrl || !syncConfig?.syncSecret) {
      setShowSettingsModal(true);
      return;
    }
    setSyncIndicator('syncing');
    try {
      await pushToGoogleDriveSync(financeState, sessionPassphrase, syncConfig);
      setSyncIndicator('ok');
      setTimeout(() => setSyncIndicator(''), 3000);
    } catch {
      setSyncIndicator('err');
    }
  }

  const overview = useMemo(() => {
    if (!financeState) return null;
    return computeFinancialOverview(financeState, cycleRefDate);
  }, [financeState, cycleRefDate]);

  if (checkingVault) {
    return null;
  }

  if (!isUnlocked || !financeState || !overview) {
    return (
      <LockGate
        hasVault={vaultExists}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onUnlock={handleUnlock}
        onCreateNewVault={handleCreateNewVault}
        onPairRemoteDevice={handlePairRemoteDevice}
        onRestoreBackupFile={handleRestoreBackupFile}
      />
    );
  }

  const masked = Boolean(financeState.settings?.privacyMask);
  const currentMeta = VIEW_META[activeView] || VIEW_META.dashboard;
  const cycleStartDay = financeState.settings?.cycleStartDay || 1;

  return (
    <div className="app-layout">
      {/* Desktop Architectural Sidebar */}
      <aside className="sidebar" aria-label="Điều hướng chính">
        <div>
          <div className="brand-block">
            <div className="brand-mark">₫</div>
            <div>
              <div className="brand-title">Sổ Tài Chính</div>
              <div className="brand-subtitle">AES-256 Private Vault</div>
            </div>
          </div>

          <nav className="nav-list">
            <button
              type="button"
              id="nav-dashboard"
              className={`nav-item ${activeView === 'dashboard' ? 'active' : ''}`}
              onClick={() => setActiveView('dashboard')}
            >
              <IconOverview /> Tổng quan &amp; Tài sản
            </button>
            <button
              type="button"
              id="nav-cashflow"
              className={`nav-item ${activeView === 'cashflow' ? 'active' : ''}`}
              onClick={() => setActiveView('cashflow')}
            >
              <IconLedger /> Sổ Thu Chi &amp; Ngân sách
            </button>
            <button
              type="button"
              id="nav-wallets"
              className={`nav-item ${activeView === 'wallets' ? 'active' : ''}`}
              onClick={() => setActiveView('wallets')}
            >
              <IconWallet /> Ví &amp; Thẻ tín dụng
            </button>
            <button
              type="button"
              id="nav-wealth"
              className={`nav-item ${activeView === 'wealth' ? 'active' : ''}`}
              onClick={() => setActiveView('wealth')}
            >
              <IconWealth /> Đầu tư, Dự án &amp; Nợ
            </button>
          </nav>
        </div>

        <div className="sidebar-footer">
          <button
            type="button"
            id="desktop-quick-add-btn"
            className="btn btn-primary"
            style={{ width: '100%' }}
            onClick={() => setShowQuickModal(true)}
          >
            <IconPlus size={16} /> Ghi giao dịch mới
          </button>
          <div style={{ display: 'flex', gap: '0.4rem' }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              style={{ flex: 1 }}
              onClick={() => setShowSettingsModal(true)}
            >
              <IconSettings size={15} /> Đồng bộ &amp; Cài đặt
            </button>
            <button
              type="button"
              id="sidebar-lock-btn"
              className="icon-btn"
              title="Khóa sổ ngay"
              onClick={handleLockNow}
            >
              <IconLock size={15} />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Workspace */}
      <main className="main-workspace">
        <header className="topbar">
          <div className="page-heading">
            <h1>{currentMeta.title}</h1>
            <p>{currentMeta.subtitle}</p>
          </div>

          <div className="topbar-controls">
            <div className="cycle-switcher" aria-label="Chọn kỳ tài chính">
              <button
                type="button"
                id="cycle-prev-btn"
                title="Kỳ trước"
                onClick={() =>
                  setCycleRefDate((d) => shiftCycleDate(d, cycleStartDay, -1))
                }
              >
                <IconChevronLeft />
              </button>
              <span
                className="cycle-label"
                title="Bấm để quay về hôm nay"
                style={{ cursor: 'pointer' }}
                onClick={() => setCycleRefDate(getTodayISO())}
              >
                {overview.window.label}
              </span>
              <button
                type="button"
                id="cycle-next-btn"
                title="Kỳ tiếp theo"
                onClick={() =>
                  setCycleRefDate((d) => shiftCycleDate(d, cycleStartDay, 1))
                }
              >
                <IconChevronRight />
              </button>
            </div>

            <button
              type="button"
              id="toggle-privacy-mask"
              className="icon-btn"
              title={masked ? 'Hiện số tiền' : 'Ẩn số tiền (***)'}
              onClick={handleTogglePrivacyMask}
            >
              <IconEye masked={masked} />
            </button>

            <button
              type="button"
              id="toggle-theme-btn"
              className="icon-btn"
              title="Chuyển chế độ Sáng / Tối"
              onClick={handleToggleTheme}
            >
              <IconTheme dark={theme === 'dark'} />
            </button>

            <button
              type="button"
              id="quick-sync-btn"
              className="icon-btn"
              title={
                syncConfig?.scriptUrl
                  ? 'Đồng bộ ngay lên Google Drive'
                  : 'Thiết lập đồng bộ Google Drive'
              }
              onClick={handleQuickCloudSync}
            >
              <IconSync />
            </button>

            <button
              type="button"
              id="open-settings-btn"
              className="icon-btn"
              title="Cài đặt & Đồng bộ đa thiết bị"
              onClick={() => setShowSettingsModal(true)}
            >
              <IconSettings />
            </button>

            <button
              type="button"
              id="instant-lock-btn"
              className="icon-btn"
              title="Khóa bảo mật ngay"
              onClick={handleLockNow}
            >
              <IconLock />
            </button>
          </div>
        </header>

        {(isEphemeral || syncIndicator) && (
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.85rem' }}>
            {isEphemeral && (
              <span className="badge badge-terracotta">
                Chế độ Máy công ty (Chỉ giữ trên RAM • Tự che số khi đổi tab • Đóng tab xóa trắng 100%)
              </span>
            )}
            {syncIndicator === 'syncing' && (
              <span className="badge badge-amber">Đang đồng bộ bản mã hóa lên Google Drive...</span>
            )}
            {syncIndicator === 'ok' && (
              <span className="badge badge-in">Đã đồng bộ an toàn lên Google Drive!</span>
            )}
            {syncIndicator === 'err' && (
              <span className="badge badge-out">
                Đồng bộ thất bại — Kiểm tra cấu hình trong mục Cài đặt.
              </span>
            )}
          </div>
        )}

        {/* Global 3-Second Quick Input Bar */}
        <QuickBar
          state={financeState}
          onQuickRecord={(txInput) =>
            commitState((s) => addTransaction(s, txInput))
          }
          onOpenDetailModal={() => setShowQuickModal(true)}
        />

        {/* Active View Content */}
        {activeView === 'dashboard' && (
          <DashboardView
            state={financeState}
            overview={overview}
            masked={masked}
            onPayBill={(billId) =>
              commitState((s) =>
                payRecurringBill(s, billId, overview.window.cycleKey)
              )
            }
            onPayInstallment={(instId) =>
              commitState((s) =>
                recordInstallmentMonth(s, instId, overview.window.cycleKey)
              )
            }
            onNavigate={(view) => setActiveView(view)}
            onOpenCardSettle={() => setActiveView('wallets')}
          />
        )}

        {activeView === 'cashflow' && (
          <CashflowView
            state={financeState}
            overview={overview}
            masked={masked}
            onDeleteTransaction={(txId) =>
              commitState((s) => deleteTransaction(s, txId))
            }
            onUpdateCategoryCap={(catId, cap) =>
              commitState((s) => updateCategoryCap(s, catId, cap))
            }
            onAddRecurringBill={(bill) =>
              commitState((s) => addRecurringBill(s, bill))
            }
            onPayRecurringBill={(billId) =>
              commitState((s) =>
                payRecurringBill(s, billId, overview.window.cycleKey)
              )
            }
            onDeleteRecurringBill={(billId) =>
              commitState((s) => deleteRecurringBill(s, billId))
            }
          />
        )}

        {activeView === 'wallets' && (
          <WalletsCardsView
            state={financeState}
            overview={overview}
            masked={masked}
            onUpsertWallet={(w) => commitState((s) => upsertWallet(s, w))}
            onAddTransaction={(tx) => commitState((s) => addTransaction(s, tx))}
            onAddInstallment={(inst) =>
              commitState((s) => addInstallment(s, inst))
            }
            onPayInstallment={(instId) =>
              commitState((s) =>
                recordInstallmentMonth(s, instId, overview.window.cycleKey)
              )
            }
            onDeleteInstallment={(instId) =>
              commitState((s) => deleteInstallment(s, instId))
            }
          />
        )}

        {activeView === 'wealth' && (
          <WealthProjectsView
            state={financeState}
            overview={overview}
            masked={masked}
            onAddTransaction={(tx) => commitState((s) => addTransaction(s, tx))}
            onUpsertInvestment={(inv) =>
              commitState((s) => upsertInvestmentChannel(s, inv))
            }
            onUpdateValuation={(payload) =>
              commitState((s) => updateInvestmentValuation(s, payload))
            }
            onUpsertProject={(prj) =>
              commitState((s) => upsertSideProject(s, prj))
            }
            onDeleteProject={(prjId) =>
              commitState((s) => deleteSideProject(s, prjId))
            }
            onRecordProjectPayment={(payload) =>
              commitState((s) => recordSideProjectPayment(s, payload))
            }
            onCreateDebt={(payload) =>
              commitState((s) => createDebtRecord(s, payload))
            }
            onSettleDebt={(payload) =>
              commitState((s) => settleDebtRecord(s, payload))
            }
          />
        )}
      </main>

      {/* Mobile Ergonomic Bottom Navigation Bar */}
      <nav className="mobile-bottom-nav" aria-label="Điều hướng di động">
        <button
          type="button"
          id="mnav-dashboard"
          className={`mobile-tab ${activeView === 'dashboard' ? 'active' : ''}`}
          onClick={() => setActiveView('dashboard')}
        >
          <IconOverview size={19} />
          <span>Tổng quan</span>
        </button>
        <button
          type="button"
          id="mnav-cashflow"
          className={`mobile-tab ${activeView === 'cashflow' ? 'active' : ''}`}
          onClick={() => setActiveView('cashflow')}
        >
          <IconLedger size={19} />
          <span>Thu Chi</span>
        </button>
        <button
          type="button"
          id="mobile-fab-add"
          className="mobile-fab-btn"
          aria-label="Ghi giao dịch nhanh"
          onClick={() => setShowQuickModal(true)}
        >
          <IconPlus size={22} />
        </button>
        <button
          type="button"
          id="mnav-wallets"
          className={`mobile-tab ${activeView === 'wallets' ? 'active' : ''}`}
          onClick={() => setActiveView('wallets')}
        >
          <IconWallet size={19} />
          <span>Ví &amp; Thẻ</span>
        </button>
        <button
          type="button"
          id="mnav-wealth"
          className={`mobile-tab ${activeView === 'wealth' ? 'active' : ''}`}
          onClick={() => setActiveView('wealth')}
        >
          <IconWealth size={19} />
          <span>Tài sản</span>
        </button>
      </nav>

      {/* Modals */}
      {showQuickModal && (
        <QuickEntryModal
          state={financeState}
          onClose={() => setShowQuickModal(false)}
          onSubmit={(txInput) => commitState((s) => addTransaction(s, txInput))}
        />
      )}

      {showSettingsModal && (
        <SettingsSyncModal
          state={financeState}
          syncConfig={syncConfig}
          passphrase={sessionPassphrase}
          isEphemeral={isEphemeral}
          onClose={() => setShowSettingsModal(false)}
          onUpdateSettings={(partial) =>
            commitState((s) => ({
              ...s,
              settings: { ...s.settings, ...partial },
            }))
          }
          onSaveSyncConfig={async (cfg) => {
            setSyncConfig(cfg);
            if (!isEphemeral) {
              await saveEncryptedSyncConfig(cfg, sessionPassphrase);
            }
          }}
          onTriggerPush={async (cfg) => {
            await pushToGoogleDriveSync(financeState, sessionPassphrase, cfg);
          }}
          onTriggerPull={async (cfg) => {
            const pulled = await pullFromGoogleDriveSync(sessionPassphrase, cfg);
            if (!pulled.empty && pulled.state) {
              setFinanceState(pulled.state);
              if (!isEphemeral) {
                await saveEncryptedState(pulled.state, sessionPassphrase);
              }
            }
          }}
          onChangePassphrase={async (nextPass) => {
            if (!isEphemeral) {
              await saveEncryptedState(financeState, nextPass);
              await saveEncryptedSyncConfig(syncConfig, nextPass);
            }
            setSessionPassphrase(nextPass);
          }}
          onWipeDevice={async () => {
            await wipeLocalDeviceVault();
            setVaultExists(false);
            handleLockNow();
          }}
        />
      )}
    </div>
  );
}
