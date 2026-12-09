import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import AiAssistantPanel from './components/AiAssistantPanel.jsx';
import CashflowView from './components/CashflowView.jsx';
import CryptoPortfolioView from './components/CryptoPortfolioView.jsx';
import DashboardView from './components/DashboardView.jsx';
import {
  IconBot,
  IconChart,
  IconChevronLeft,
  IconChevronRight,
  IconCrypto,
  IconEye,
  IconLedger,
  IconLock,
  IconOverview,
  IconPalette,
  IconPlus,
  IconReceivables,
  IconSettings,
  IconSync,
  IconTheme,
  IconWallet,
  IconWealth,
} from './components/Icons.jsx';
import LockGate from './components/LockGate.jsx';
import OpeningBalanceModal from './components/OpeningBalanceModal.jsx';
import QuickBar from './components/QuickBar.jsx';
import QuickEntryModal from './components/QuickEntryModal.jsx';
import ReceivablesProjectsView from './components/ReceivablesProjectsView.jsx';
import SettingsSyncModal from './components/SettingsSyncModal.jsx';
import TradingChart from './components/TradingChart.jsx';
import WalletsCardsView from './components/WalletsCardsView.jsx';
import WealthProjectsView from './components/WealthProjectsView.jsx';
import { runLocalAssistant } from './core/assistantEngine.js';
import {
  autoPullCloudVault,
  autoPushCloudVault,
  getOrCreateDeviceId,
  subscribeLiveCloudSync,
} from './core/autoCloudSync.js';
import {
  addCryptoCoin,
  applyLivePricesToCryptoCache,
  deleteCryptoTrade,
  ensureCryptoPortfolio,
  removeCryptoCoin,
  setCryptoCoinOpening,
  setCryptoDisplayOptions,
  upsertCryptoTrade,
} from './core/cryptoEngine.js';
import {
  fetchCoinLiveKlines,
  fetchPortfolio5CexPrices,
  fetchUsdtVndRate,
} from './core/cryptoMarket.js';
import { decryptPayload, parsePairingToken } from './core/cryptoVault.js';
import { createInitialState } from './core/defaultState.js';
import {
  addInstallment,
  addRecurringBill,
  addTransaction,
  computeFinancialOverview,
  createDebtRecord,
  deleteDebtRecord,
  deleteInstallment,
  deleteRecurringBill,
  deleteSideProject,
  deleteSideProjectPayment,
  deleteTransaction,
  getTodayISO,
  payRecurringBill,
  recordInstallmentMonth,
  recordSideProjectPayment,
  setInvestmentOpeningBalance,
  setOpeningBalances,
  settleDebtRecord,
  shiftCycleDate,
  updateCategoryCap,
  updateInvestmentValuation,
  upsertDebtRecord,
  upsertInvestmentChannel,
  upsertSideProject,
  upsertWallet,
} from './core/financeEngine.js';
import {
  getSavedCustomTheme,
  getSavedVaultMeta,
  hasExistingLocalVault,
  loadEncryptedState,
  loadEncryptedSyncConfig,
  pullFromGoogleDriveSync,
  pushToGoogleDriveSync,
  saveCustomTheme,
  saveEncryptedState,
  saveEncryptedSyncConfig,
  saveVaultMeta,
  wipeLocalDeviceVault,
} from './core/storageAndSync.js';
import { applyCustomThemeToDOM } from './core/themeEngine.js';

const APP_VERSION = '6.0.0';

function createWelcomeChatMessages() {
  return [
    {
      id: 'msg_welcome',
      role: 'assistant',
      engine: 'local',
      text: 'Xin chào! Tôi là **Trợ lý AI Sổ Tài Chính**. Bạn có thể:\n• **Gửi ảnh chụp chuyển khoản ngân hàng / MoMo / hóa đơn** (hoặc dán `Ctrl+V`) để tôi tự phân loại Thu/Chi và cập nhật đúng ví.\n• **Gửi ảnh hoặc gõ lệnh Mua/Bán Crypto** (vd: *"Mua 0.05 BTC giá 48000 trên Bitget"*).\n• **Truy tìm & xóa nguyên nhân biến động quá khứ** (vd: *"Tìm cây -25tr và xóa lý do sinh ra -25tr"*).',
      actions: [],
      quickReplies: [
        'Tìm cây -25tr và xóa nguyên nhân',
        'Công nợ & Dự án chưa thu hiện tại',
        'Tổng tài sản & Crypto hiện tại',
      ],
    },
  ];
}

const VIEW_META = {
  dashboard: {
    title: 'Tổng Quan Tài Chính & Cơ Cấu Tài Sản',
    subtitle: 'Vòng tròn phân bổ tổng hợp tài sản, dòng tiền vào - ra và biểu đồ TradingView',
  },
  assistant: {
    title: 'Trợ Lý AI Chatbot — Đọc Ảnh, Văn Bản & Lệnh',
    subtitle: 'Tự phân loại ảnh chuyển khoản ngân hàng / Crypto vào ví • Truy tìm & xóa lệnh quá khứ tức thì',
  },
  crypto: {
    title: 'Danh Mục Crypto — Giá Thực 5 Sàn CEX',
    subtitle: 'Trực quan như Bitget / Binance • Giá TB 5 sàn (USDT & VND) • Quét ảnh chụp lệnh sàn',
  },
  receivables: {
    title: 'Công Nợ & Dự Án Chờ Thu',
    subtitle: 'Theo dõi trực quan Dự án làm thêm (tiến độ công việc & % đã thanh toán) và Khoản Cho vay / Đi vay',
  },
  charts: {
    title: 'Trung Tâm Biểu Đồ TradingView',
    subtitle: 'Theo dõi biến động dạng Nến (OHLC) & Đường cho tổng tài sản hoặc riêng từng ví, ngân hàng, Crypto',
  },
  cashflow: {
    title: 'Sổ Thu Chi, Ngân Sách & Hóa Đơn Định Kỳ',
    subtitle: 'Truy xuất tức thì mọi giao dịch, cảnh báo trần chi tiêu và nhắc chi cố định',
  },
  wallets: {
    title: 'Ngân Hàng, Ví Điện Tử & Thẻ Tín Dụng',
    subtitle: 'Quản lý số dư thanh khoản, biểu đồ từng tài khoản, chuyển tiền nội bộ và sao kê thẻ',
  },
  wealth: {
    title: 'Tiết Kiệm & Kênh Đầu Tư',
    subtitle: 'Ví linh hoạt MoMo, quỹ tích lũy VND và khai báo khoản tiết kiệm có sẵn đầu kỳ',
  },
};

function formatClockNow() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export default function App() {
  const [checkingVault, setCheckingVault] = useState(true);
  const [vaultExists, setVaultExists] = useState(false);
  const [savedVaultId, setSavedVaultId] = useState(() => getSavedVaultMeta().cloudVaultId);
  const [customTheme, setCustomTheme] = useState(() => getSavedCustomTheme());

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
  const [syncStatusText, setSyncStatusText] = useState('');
  const [pwaUpdateReady, setPwaUpdateReady] = useState(false);

  // Live 5-CEX Crypto Market Data (kept live in memory, cached quietly without triggering cloud push loops)
  const [liveCryptoPrices, setLiveCryptoPrices] = useState({});
  const [liveUsdtVndInfo, setLiveUsdtVndInfo] = useState({ avgRate: 26100, sources: [] });
  const [dailyKlinesBySymbol, setDailyKlinesBySymbol] = useState({});
  const [refreshingPrices, setRefreshingPrices] = useState(false);
  const [lastPriceUpdatedAt, setLastPriceUpdatedAt] = useState('');
  const [selectedCryptoCoin, setSelectedCryptoCoin] = useState('');

  const [activeView, setActiveView] = useState('dashboard');
  const [chatMessages, setChatMessages] = useState(() => createWelcomeChatMessages());
  const [cycleRefDate, setCycleRefDate] = useState(() => getTodayISO());
  const [chartScope, setChartScope] = useState('all_networth');
  const [inspectChartScope, setInspectChartScope] = useState(null);
  const [showQuickModal, setShowQuickModal] = useState(false);
  const [showOpeningModal, setShowOpeningModal] = useState(false);
  const [settingsModalTab, setSettingsModalTab] = useState(null);

  const lastActivityRef = useRef(0);
  const financeStateRef = useRef(null);
  const lastCloudRevRef = useRef(0);
  const deviceIdRef = useRef('');

  useEffect(() => {
    financeStateRef.current = financeState;
  }, [financeState]);

  useEffect(() => {
    const onSwUpdate = () => setPwaUpdateReady(true);
    window.addEventListener('tdt:sw-update-available', onSwUpdate);
    return () => window.removeEventListener('tdt:sw-update-available', onSwUpdate);
  }, []);

  useEffect(() => {
    applyCustomThemeToDOM(customTheme);
    if (!isEphemeral) {
      saveCustomTheme(customTheme);
    }
  }, [customTheme, isEphemeral]);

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
    setChatMessages(createWelcomeChatMessages());
    setShowQuickModal(false);
    setShowOpeningModal(false);
    setSettingsModalTab(null);
    setInspectChartScope(null);
    setSyncIndicator('');
    lastCloudRevRef.current = 0;
  }, []);

  // Ephemeral / Office PC mode: auto-mask on tab switch
  useEffect(() => {
    if (!isUnlocked || !isEphemeral) return undefined;
    const onVisibility = () => {
      if (document.hidden) {
        setFinanceState((prev) =>
          prev ? { ...prev, settings: { ...prev.settings, privacyMask: true } } : prev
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

  // Tracked Crypto Coin Symbols string for clean reactive market fetching
  const trackedCryptoSymbolsKey = useMemo(() => {
    if (!financeState) return '';
    const cp = ensureCryptoPortfolio(financeState);
    return cp.coins
      .map((c) => c.symbol)
      .sort()
      .join(',');
  }, [financeState]);

  const refreshLiveCryptoMarket = useCallback(
    async ({ includeDailyKlines = false } = {}) => {
      const current = financeStateRef.current;
      if (!current) return;
      const cp = ensureCryptoPortfolio(current);
      const symbols = cp.coins.map((c) => c.symbol);
      if (symbols.length === 0) return;

      setRefreshingPrices(true);
      try {
        const [pricesMap, rateInfo] = await Promise.all([
          fetchPortfolio5CexPrices(symbols),
          fetchUsdtVndRate(),
        ]);

        if (Object.keys(pricesMap).length > 0) {
          setLiveCryptoPrices((prev) => ({ ...prev, ...pricesMap }));
        }
        if (rateInfo?.avgRate > 10000) {
          setLiveUsdtVndInfo(rateInfo);
        }
        setLastPriceUpdatedAt(formatClockNow());

        // Quietly cache lastPriceUsdt & lastUsdtVndRate into state WITHOUT bumping cloud revision
        setFinanceState((prev) => {
          if (!prev) return prev;
          const nextCp = applyLivePricesToCryptoCache(
            prev.cryptoPortfolio,
            pricesMap,
            rateInfo?.avgRate || 0
          );
          return { ...prev, cryptoPortfolio: nextCp };
        });

        // Fetch 60-day daily klines for non-USDT coins so historical portfolio & Net Worth charts use real CEX history
        if (includeDailyKlines) {
          const nonStable = symbols.filter((s) => s !== 'USDT').slice(0, 12);
          const entries = await Promise.all(
            nonStable.map(async (sym) => [sym, await fetchCoinLiveKlines(sym, '1d', 60)])
          );
          const nextKlines = {};
          for (const [sym, bars] of entries) {
            if (bars?.length) nextKlines[sym] = bars;
          }
          if (Object.keys(nextKlines).length > 0) {
            setDailyKlinesBySymbol((prev) => ({ ...prev, ...nextKlines }));
          }
        }
      } finally {
        setRefreshingPrices(false);
      }
    },
    []
  );

  // Auto-fetch live 5-CEX prices on unlock, whenever tracked coin list changes, and periodically while active
  useEffect(() => {
    if (!isUnlocked || !trackedCryptoSymbolsKey) return undefined;
    refreshLiveCryptoMarket({ includeDailyKlines: true });

    const intervalMs = activeView === 'crypto' ? 15000 : 60000;
    const timer = setInterval(() => {
      if (!document.hidden) {
        refreshLiveCryptoMarket({ includeDailyKlines: false });
      }
    }, intervalMs);
    return () => clearInterval(timer);
  }, [isUnlocked, trackedCryptoSymbolsKey, activeView, refreshLiveCryptoMarket]);

  const applyRemoteState = useCallback(
    (remoteState, anchorId = '') => {
      if (!remoteState || !Array.isArray(remoteState.wallets)) return;
      const incomingRev = Number(remoteState.revision) || 1;

      setFinanceState((prev) => {
        const currentRev = Number(prev?.revision) || 0;
        if (incomingRev <= currentRev) return prev;

        const merged =
          anchorId && remoteState.settings?.cloudAnchorId !== anchorId
            ? {
                ...remoteState,
                settings: { ...remoteState.settings, cloudAnchorId: anchorId },
              }
            : remoteState;

        lastCloudRevRef.current = incomingRev;
        if (merged.settings?.customTheme) {
          setCustomTheme(merged.settings.customTheme);
        }
        if (sessionPassphrase && !isEphemeral) {
          saveEncryptedState(merged, sessionPassphrase);
        }
        setSyncIndicator('ok');
        setSyncStatusText(`Đã nhận bản mới #${incomingRev} lúc ${formatClockNow()}`);
        return merged;
      });
    },
    [sessionPassphrase, isEphemeral]
  );

  // Automatic debounced cloud push whenever local revision advances
  const activeCloudVaultId = financeState?.settings?.cloudVaultId || '';
  const activeRevision = financeState?.revision || 0;

  useEffect(() => {
    if (!isUnlocked || !financeState || !sessionPassphrase || !activeCloudVaultId) {
      return undefined;
    }
    if (activeRevision <= lastCloudRevRef.current) {
      return undefined;
    }

    const timer = setTimeout(async () => {
      const latest = financeStateRef.current;
      if (!latest || (latest.revision || 0) <= lastCloudRevRef.current) return;
      if (!deviceIdRef.current) {
        deviceIdRef.current = getOrCreateDeviceId(isEphemeral);
      }
      setSyncIndicator('syncing');
      try {
        const res = await autoPushCloudVault(
          latest,
          activeCloudVaultId,
          sessionPassphrase,
          deviceIdRef.current
        );
        if (res.ok) {
          lastCloudRevRef.current = Math.max(lastCloudRevRef.current, latest.revision || 1);
          if (res.anchorId) {
            setFinanceState((prev) => {
              if (!prev || prev.settings?.cloudAnchorId === res.anchorId) return prev;
              const patched = {
                ...prev,
                settings: { ...prev.settings, cloudAnchorId: res.anchorId },
              };
              if (!isEphemeral) {
                saveEncryptedState(patched, sessionPassphrase);
              }
              return patched;
            });
          }
          setSyncIndicator('ok');
          setSyncStatusText(`Đã tự động đồng bộ #${latest.revision} lúc ${formatClockNow()}`);
        } else {
          setSyncIndicator('err');
          setSyncStatusText('Chưa thể đẩy lên Cloud (đã lưu an toàn trên máy)');
        }
      } catch {
        setSyncIndicator('err');
        setSyncStatusText('Lỗi mạng khi đẩy đồng bộ tự động');
      }
    }, 1250);

    return () => clearTimeout(timer);
  }, [isUnlocked, financeState, sessionPassphrase, activeCloudVaultId, activeRevision, isEphemeral]);

  // Live SSE real-time subscription + pull on unlock / focus / interval
  useEffect(() => {
    if (!isUnlocked || !sessionPassphrase || !activeCloudVaultId) {
      return undefined;
    }
    if (!deviceIdRef.current) {
      deviceIdRef.current = getOrCreateDeviceId(isEphemeral);
    }
    const devId = deviceIdRef.current;

    let cancelled = false;
    const syncCheck = async (pushIfAhead = false) => {
      const local = financeStateRef.current;
      if (!local || cancelled) return;
      try {
        const pulled = await autoPullCloudVault(activeCloudVaultId, sessionPassphrase, {
          knownAnchorId: local.settings?.cloudAnchorId || '',
        });
        if (cancelled) return;
        const localRev = Number(local.revision) || 1;
        if (pulled.found && pulled.state && pulled.revision > localRev) {
          applyRemoteState(pulled.state, pulled.anchorId);
        } else if (pushIfAhead && (!pulled.found || localRev > pulled.revision)) {
          const pushed = await autoPushCloudVault(local, activeCloudVaultId, sessionPassphrase, devId);
          if (!cancelled && pushed.ok) {
            lastCloudRevRef.current = localRev;
            setSyncIndicator('ok');
            setSyncStatusText(`Đã tự động đồng bộ #${localRev} lúc ${formatClockNow()}`);
          }
        }
      } catch {
        // Retry silently on next cycle
      }
    };

    syncCheck(true);

    const unsubscribe = subscribeLiveCloudSync({
      vaultId: activeCloudVaultId,
      passphrase: sessionPassphrase,
      deviceId: devId,
      getCurrentState: () => financeStateRef.current,
      onRemoteState: (remoteState, anchorId) => applyRemoteState(remoteState, anchorId),
    });

    const onVisibility = () => {
      if (!document.hidden) {
        syncCheck(false);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    const interval = setInterval(() => syncCheck(false), 45000);

    return () => {
      cancelled = true;
      unsubscribe();
      document.removeEventListener('visibilitychange', onVisibility);
      clearInterval(interval);
    };
  }, [isUnlocked, sessionPassphrase, activeCloudVaultId, isEphemeral, applyRemoteState]);

  async function handleUnlock(pass) {
    const loaded = await loadEncryptedState(pass);
    const loadedSync = await loadEncryptedSyncConfig(pass);
    deviceIdRef.current = getOrCreateDeviceId(false);
    setIsEphemeral(false);
    setSessionPassphrase(pass);
    lastCloudRevRef.current = Number(loaded?.revision) || 1;
    setFinanceState(loaded);
    setSyncConfig(loadedSync);
    if (loaded?.settings?.customTheme) {
      setCustomTheme(loaded.settings.customTheme);
    } else if (loaded?.settings?.theme) {
      setCustomTheme((prev) => ({ ...prev, surfaceMode: loaded.settings.theme }));
    }
    if (loaded?.settings?.cloudVaultId) {
      setSavedVaultId(loaded.settings.cloudVaultId);
      saveVaultMeta({ cloudVaultId: loaded.settings.cloudVaultId });
    }
    lastActivityRef.current = Date.now();
    setIsUnlocked(true);
  }

  async function handleCreateNewVault(pass, ephemeral = false, vaultId = '') {
    const initial = createInitialState();
    initial.settings.theme = customTheme.surfaceMode;
    initial.settings.customTheme = customTheme;
    initial.settings.cloudVaultId = vaultId || '';

    deviceIdRef.current = getOrCreateDeviceId(ephemeral);
    setIsEphemeral(Boolean(ephemeral));

    if (vaultId) {
      setSyncIndicator('syncing');
      const pushRes = await autoPushCloudVault(initial, vaultId, pass, deviceIdRef.current).catch(
        () => ({ ok: false, anchorId: '' })
      );
      if (pushRes.anchorId) {
        initial.settings.cloudAnchorId = pushRes.anchorId;
      }
      if (pushRes.ok) {
        lastCloudRevRef.current = initial.revision;
        setSyncIndicator('ok');
        setSyncStatusText(`Đã khởi tạo & đồng bộ tự động lúc ${formatClockNow()}`);
      } else {
        lastCloudRevRef.current = 0;
        setSyncIndicator('err');
      }
    } else {
      lastCloudRevRef.current = initial.revision;
    }

    if (!ephemeral) {
      await saveEncryptedState(initial, pass);
      saveVaultMeta({ cloudVaultId: vaultId || '' });
      setSavedVaultId(vaultId || '');
      setVaultExists(true);
    }
    setSessionPassphrase(pass);
    setFinanceState(initial);
    lastActivityRef.current = Date.now();
    setIsUnlocked(true);
  }

  async function handleCloudLogin(vaultId, pass, ephemeral = false) {
    const pulled = await autoPullCloudVault(vaultId, pass);
    if (!pulled.found || !pulled.state || !Array.isArray(pulled.state.wallets)) {
      throw new Error('CLOUD_VAULT_NOT_FOUND');
    }

    const hydrated = {
      ...pulled.state,
      settings: {
        ...pulled.state.settings,
        cloudVaultId: pulled.cleanVaultId || vaultId,
        cloudAnchorId: pulled.anchorId || pulled.state.settings?.cloudAnchorId || '',
      },
    };

    deviceIdRef.current = getOrCreateDeviceId(ephemeral);
    setIsEphemeral(Boolean(ephemeral));
    lastCloudRevRef.current = Number(hydrated.revision) || 1;

    if (hydrated.settings?.customTheme) {
      setCustomTheme(hydrated.settings.customTheme);
    }
    if (!ephemeral) {
      await saveEncryptedState(hydrated, pass);
      saveVaultMeta({ cloudVaultId: hydrated.settings.cloudVaultId });
      setSavedVaultId(hydrated.settings.cloudVaultId);
      setVaultExists(true);
    }
    setSessionPassphrase(pass);
    setFinanceState(hydrated);
    setSyncIndicator('ok');
    setSyncStatusText(`Đã đồng bộ từ Cloud (#${hydrated.revision}) lúc ${formatClockNow()}`);
    lastActivityRef.current = Date.now();
    setIsUnlocked(true);
  }

  async function handlePairRemoteDevice(tokenStr, pass, ephemeral = false) {
    const cfg = await parsePairingToken(tokenStr, pass);
    const pulled = await pullFromGoogleDriveSync(pass, cfg);
    const nextState = pulled.empty || !pulled.state ? createInitialState() : pulled.state;
    deviceIdRef.current = getOrCreateDeviceId(ephemeral);
    setIsEphemeral(Boolean(ephemeral));
    lastCloudRevRef.current = Number(nextState.revision) || 1;
    if (nextState.settings?.customTheme) {
      setCustomTheme(nextState.settings.customTheme);
    }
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
    deviceIdRef.current = getOrCreateDeviceId(ephemeral);
    setIsEphemeral(Boolean(ephemeral));
    lastCloudRevRef.current = Number(restored.revision) || 1;
    if (restored.settings?.customTheme) {
      setCustomTheme(restored.settings.customTheme);
    }
    if (!ephemeral) {
      await saveEncryptedState(restored, pass);
      saveVaultMeta({ cloudVaultId: restored.settings?.cloudVaultId || '' });
      setSavedVaultId(restored.settings?.cloudVaultId || '');
      setVaultExists(true);
    }
    setSessionPassphrase(pass);
    setFinanceState(restored);
    lastActivityRef.current = Date.now();
    setIsUnlocked(true);
  }

  function handleCycleSurfaceMode() {
    const order = ['light', 'dark', 'oled'];
    const nextMode = order[(order.indexOf(customTheme.surfaceMode) + 1) % order.length];
    const nextTheme = { ...customTheme, surfaceMode: nextMode };
    setCustomTheme(nextTheme);
    if (isUnlocked && financeState) {
      commitState((s) => ({
        ...s,
        revision: (Number(s.revision) || 1) + 1,
        updatedAt: new Date().toISOString(),
        settings: { ...s.settings, theme: nextMode, customTheme: nextTheme },
      }));
    }
  }

  function handleUpdateCustomTheme(nextTheme) {
    setCustomTheme(nextTheme);
    if (isUnlocked && financeState) {
      commitState((s) => ({
        ...s,
        revision: (Number(s.revision) || 1) + 1,
        updatedAt: new Date().toISOString(),
        settings: {
          ...s.settings,
          theme: nextTheme.surfaceMode,
          customTheme: nextTheme,
        },
      }));
    }
  }

  function handleTogglePrivacyMask() {
    commitState((s) => ({
      ...s,
      settings: { ...s.settings, privacyMask: !s.settings?.privacyMask },
    }));
  }

  async function handleEnableAutoCloudSync(cleanVaultId, effectivePass) {
    if (!financeState) return;
    if (!deviceIdRef.current) {
      deviceIdRef.current = getOrCreateDeviceId(isEphemeral);
    }
    const nextState = {
      ...financeState,
      revision: (Number(financeState.revision) || 1) + 1,
      updatedAt: new Date().toISOString(),
      settings: {
        ...financeState.settings,
        cloudVaultId: cleanVaultId,
        cloudAnchorId: '',
      },
    };
    const res = await autoPushCloudVault(nextState, cleanVaultId, effectivePass, deviceIdRef.current);
    if (!res.ok) {
      throw new Error('Không thể kết nối máy chủ trung chuyển Cloud.');
    }
    const finalState = res.anchorId
      ? {
          ...nextState,
          settings: { ...nextState.settings, cloudAnchorId: res.anchorId },
        }
      : nextState;

    lastCloudRevRef.current = finalState.revision;
    setSessionPassphrase(effectivePass);
    setFinanceState(finalState);
    if (!isEphemeral) {
      await saveEncryptedState(finalState, effectivePass);
      await saveEncryptedSyncConfig(syncConfig, effectivePass);
      saveVaultMeta({ cloudVaultId: cleanVaultId });
      setSavedVaultId(cleanVaultId);
    }
    setSyncIndicator('ok');
    setSyncStatusText(`Đã đồng bộ tự động #${finalState.revision} lúc ${formatClockNow()}`);
  }

  async function handleTriggerAutoSyncNow() {
    if (!financeState || !activeCloudVaultId || !sessionPassphrase) {
      setSettingsModalTab('sync');
      return '';
    }
    if (!deviceIdRef.current) {
      deviceIdRef.current = getOrCreateDeviceId(isEphemeral);
    }
    setSyncIndicator('syncing');
    try {
      const pulled = await autoPullCloudVault(activeCloudVaultId, sessionPassphrase, {
        knownAnchorId: financeState.settings?.cloudAnchorId || '',
      });
      const localRev = Number(financeState.revision) || 1;
      if (pulled.found && pulled.state && pulled.revision > localRev) {
        applyRemoteState(pulled.state, pulled.anchorId);
        return `Đã kéo bản mới nhất (#${pulled.revision}) từ Cloud về máy!`;
      }
      const pushed = await autoPushCloudVault(
        financeState,
        activeCloudVaultId,
        sessionPassphrase,
        deviceIdRef.current
      );
      if (!pushed.ok) {
        setSyncIndicator('err');
        throw new Error('Không kết nối được relay Cloud');
      }
      lastCloudRevRef.current = localRev;
      setSyncIndicator('ok');
      setSyncStatusText(`Đã đồng bộ tự động #${localRev} lúc ${formatClockNow()}`);
      return `Đã đồng bộ bản mã hóa (#${localRev}) lên Cloud thành công!`;
    } catch (err) {
      setSyncIndicator('err');
      throw err;
    }
  }

  async function handleQuickSyncButton() {
    if (activeCloudVaultId) {
      try {
        await handleTriggerAutoSyncNow();
      } catch {
        // Error shown via syncIndicator
      }
      return;
    }
    if (syncConfig?.scriptUrl && syncConfig?.syncSecret) {
      setSyncIndicator('syncing');
      try {
        await pushToGoogleDriveSync(financeState, sessionPassphrase, syncConfig);
        setSyncIndicator('ok');
        setSyncStatusText(`Đã đẩy lên Google Drive lúc ${formatClockNow()}`);
      } catch {
        setSyncIndicator('err');
      }
      return;
    }
    setSettingsModalTab('sync');
  }

  function handleApplyPwaUpdate() {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.getRegistration().then((reg) => {
        if (reg?.waiting) {
          reg.waiting.postMessage({ type: 'SKIP_WAITING' });
        }
        window.location.reload();
      });
    } else {
      window.location.reload();
    }
  }

  const marketCtx = useMemo(
    () => ({
      liveCryptoPrices,
      liveUsdtVndRate: liveUsdtVndInfo.avgRate,
      dailyKlinesBySymbol,
    }),
    [liveCryptoPrices, liveUsdtVndInfo.avgRate, dailyKlinesBySymbol]
  );

  const overview = useMemo(() => {
    if (!financeState) return null;
    return computeFinancialOverview(financeState, cycleRefDate, {
      liveCryptoPrices,
      liveUsdtVndRate: liveUsdtVndInfo.avgRate,
    });
  }, [financeState, cycleRefDate, liveCryptoPrices, liveUsdtVndInfo.avgRate]);

  function handleRestoreSnapshot(snapshotState) {
    if (!snapshotState) return;
    commitState((prev) => ({
      ...snapshotState,
      revision: Math.max(Number(prev?.revision) || 1, Number(snapshotState.revision) || 1) + 1,
      updatedAt: new Date().toISOString(),
    }));
  }

  function handleAskAiInspect(promptText) {
    if (!financeState || !overview) return;
    const query = String(promptText || 'Tìm biến động lớn nhất trên biểu đồ').trim();
    const res = runLocalAssistant({
      text: query,
      state: financeState,
      overview,
      marketCtx,
    });
    const ts = Date.now().toString(36);
    setChatMessages((prev) => [
      ...prev,
      { id: `msg_u_${ts}`, role: 'user', text: query },
      {
        id: `msg_a_${ts}`,
        role: 'assistant',
        engine: res.engine || 'local',
        text: res.reply,
        actions: (res.actions || []).map((a) => ({ ...a, status: 'pending' })),
        quickReplies: res.quickReplies || [],
      },
    ]);
    setInspectChartScope(null);
    setActiveView('assistant');
  }

  if (checkingVault) {
    return null;
  }

  if (!isUnlocked || !financeState || !overview) {
    return (
      <LockGate
        hasVault={vaultExists}
        savedVaultId={savedVaultId}
        surfaceMode={customTheme.surfaceMode}
        onToggleTheme={handleCycleSurfaceMode}
        onUnlock={handleUnlock}
        onCreateNewVault={handleCreateNewVault}
        onCloudLogin={handleCloudLogin}
        onPairRemoteDevice={handlePairRemoteDevice}
        onRestoreBackupFile={handleRestoreBackupFile}
        onResetLocalVault={async () => {
          await wipeLocalDeviceVault();
          setVaultExists(false);
          setSavedVaultId('');
        }}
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
              <div className="brand-subtitle">
                v{APP_VERSION} • {activeCloudVaultId ? 'Auto Cloud E2EE' : 'Private Vault'}
              </div>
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
              id="nav-assistant"
              className={`nav-item ${activeView === 'assistant' ? 'active' : ''}`}
              onClick={() => setActiveView('assistant')}
            >
              <IconBot /> Trợ lý AI &amp; Ảnh
            </button>
            <button
              type="button"
              id="nav-crypto"
              className={`nav-item ${activeView === 'crypto' ? 'active' : ''}`}
              onClick={() => setActiveView('crypto')}
            >
              <IconCrypto /> Crypto (5 Sàn CEX)
            </button>
            <button
              type="button"
              id="nav-receivables"
              className={`nav-item ${activeView === 'receivables' ? 'active' : ''}`}
              onClick={() => setActiveView('receivables')}
            >
              <IconReceivables /> Công Nợ &amp; Dự Án
            </button>
            <button
              type="button"
              id="nav-charts"
              className={`nav-item ${activeView === 'charts' ? 'active' : ''}`}
              onClick={() => setActiveView('charts')}
            >
              <IconChart /> Biểu đồ TradingView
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
              <IconWealth /> Tiết kiệm &amp; Đầu tư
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
          <button
            type="button"
            id="sidebar-rgb-theme-btn"
            className="btn btn-secondary btn-sm"
            style={{ width: '100%' }}
            onClick={() => setSettingsModalTab('theme')}
          >
            <IconPalette size={15} /> Đổi Màu RGB &amp; Nền
          </button>
          <div style={{ display: 'flex', gap: '0.4rem' }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              style={{ flex: 1 }}
              onClick={() => setSettingsModalTab('sync')}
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
        {pwaUpdateReady && (
          <div className="update-banner">
            <span>Đã có bản cập nhật Sổ Tài Chính mới!</span>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={handleApplyPwaUpdate}
            >
              Tải lại để cập nhật ngay
            </button>
          </div>
        )}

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
              id="topbar-assistant-btn"
              className={`icon-btn ${activeView === 'assistant' ? 'icon-btn-active' : ''}`}
              title="Mở Trợ lý AI Chatbot (Đọc ảnh, văn bản & lệnh)"
              onClick={() => setActiveView('assistant')}
            >
              <IconBot size={17} />
            </button>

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
              id="open-rgb-palette-btn"
              className="icon-btn"
              title="Bảng đổi màu RGB & Nền (Sáng/Tối/OLED)"
              onClick={() => setSettingsModalTab('theme')}
            >
              <IconPalette />
            </button>

            <button
              type="button"
              id="toggle-theme-btn"
              className="icon-btn"
              title="Đổi nhanh chế độ Sáng / Tối / OLED"
              onClick={handleCycleSurfaceMode}
            >
              <IconTheme dark={customTheme.surfaceMode !== 'light'} />
            </button>

            <button
              type="button"
              id="quick-sync-btn"
              className="icon-btn"
              title={
                activeCloudVaultId
                  ? `Đồng bộ tự động ngay (Sổ: ${activeCloudVaultId})`
                  : 'Kích hoạt Đồng bộ Tự động đa thiết bị'
              }
              onClick={handleQuickSyncButton}
            >
              <IconSync />
            </button>

            <button
              type="button"
              id="open-settings-btn"
              className="icon-btn"
              title="Cài đặt & Đồng bộ tự động"
              onClick={() => setSettingsModalTab('sync')}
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

        {/* Live Status Badges Strip */}
        {(isEphemeral || syncIndicator || activeCloudVaultId) && (
          <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', marginBottom: '0.85rem' }}>
            {isEphemeral && (
              <span className="badge badge-terracotta">
                Chế độ Máy công ty (Chỉ giữ RAM • Tự che số khi đổi tab)
              </span>
            )}
            {activeCloudVaultId && syncIndicator === '' && (
              <span className="badge badge-neutral money-num">
                Auto Sync: {activeCloudVaultId}
              </span>
            )}
            {syncIndicator === 'syncing' && (
              <span className="badge badge-amber">Đang đồng bộ mã hóa AES-256...</span>
            )}
            {syncIndicator === 'ok' && (
              <span className="badge badge-in">
                {syncStatusText || 'Đã đồng bộ tự động!'}
              </span>
            )}
            {syncIndicator === 'err' && (
              <span className="badge badge-out">
                {syncStatusText || 'Đồng bộ Cloud tạm gián đoạn — Dữ liệu trên máy vẫn an toàn.'}
              </span>
            )}
          </div>
        )}

        {/* Global 3-Second Quick Input Bar (hidden on Crypto & AI Chatbot workspaces) */}
        {activeView !== 'crypto' && activeView !== 'assistant' && (
          <QuickBar
            state={financeState}
            onQuickRecord={(txInput) =>
              commitState((s) => addTransaction(s, txInput))
            }
            onOpenDetailModal={() => setShowQuickModal(true)}
          />
        )}

        {/* Active View Content */}
        {activeView === 'dashboard' && (
          <DashboardView
            state={financeState}
            overview={overview}
            masked={masked}
            marketCtx={marketCtx}
            chartScope={chartScope}
            onChartScopeChange={setChartScope}
            onSelectAllocationSlice={(slice) => {
              if (slice.symbol) {
                setSelectedCryptoCoin(slice.symbol);
                setActiveView('crypto');
              } else if (slice.targetView) {
                setActiveView(slice.targetView);
              }
            }}
            onOpenOpeningModal={() => setShowOpeningModal(true)}
            onDismissOpeningBanner={() =>
              commitState((s) => ({
                ...s,
                revision: (Number(s.revision) || 1) + 1,
                updatedAt: new Date().toISOString(),
                settings: { ...s.settings, openingSetupDismissed: true },
              }))
            }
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
            onAskAiInspect={handleAskAiInspect}
          />
        )}

        {activeView === 'assistant' && (
          <AiAssistantPanel
            state={financeState}
            overview={overview}
            marketCtx={marketCtx}
            messages={chatMessages}
            setMessages={setChatMessages}
            onCommitState={commitState}
            onRestoreSnapshot={handleRestoreSnapshot}
            onUpdateAiConfig={(nextAiCfg) =>
              commitState((s) => ({
                ...s,
                revision: (Number(s.revision) || 1) + 1,
                updatedAt: new Date().toISOString(),
                settings: { ...s.settings, aiConfig: nextAiCfg },
              }))
            }
            onNavigate={(view) => setActiveView(view)}
          />
        )}

        {activeView === 'crypto' && (
          <CryptoPortfolioView
            state={financeState}
            cryptoMetrics={overview.cryptoMetrics}
            liveCryptoPrices={liveCryptoPrices}
            liveUsdtVndInfo={liveUsdtVndInfo}
            dailyKlinesBySymbol={dailyKlinesBySymbol}
            refreshingPrices={refreshingPrices}
            lastPriceUpdatedAt={lastPriceUpdatedAt}
            masked={masked}
            selectedCoin={selectedCryptoCoin}
            onSelectCoin={setSelectedCryptoCoin}
            onRefreshMarketPrices={() => refreshLiveCryptoMarket({ includeDailyKlines: true })}
            onSetDisplayOptions={(opts) =>
              commitState((s) => setCryptoDisplayOptions(s, opts))
            }
            onAddCoin={(coinInput) =>
              commitState((s) => addCryptoCoin(s, coinInput))
            }
            onRemoveCoin={(sym) =>
              commitState((s) => removeCryptoCoin(s, sym, { removeTrades: true }))
            }
            onSetCoinOpening={(payload) =>
              commitState((s) => setCryptoCoinOpening(s, payload))
            }
            onUpsertTrade={(tradeInput) =>
              commitState((s) => upsertCryptoTrade(s, tradeInput))
            }
            onDeleteTrade={(tradeId) =>
              commitState((s) => deleteCryptoTrade(s, tradeId))
            }
          />
        )}

        {activeView === 'charts' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
            <TradingChart
              state={financeState}
              masked={masked}
              marketCtx={marketCtx}
              scopeId={chartScope}
              onScopeChange={setChartScope}
              onAskAiInspect={handleAskAiInspect}
            />
            <section className="panel">
              <div className="panel-header">
                <div>
                  <h2 className="panel-title">Theo Dõi Nhanh Từng Khoản Tài Sản &amp; Ví</h2>
                  <p className="panel-subtitle">
                    Bấm vào bất kỳ tài khoản ngân hàng, ví điện tử, thẻ tín dụng hay đồng Crypto nào để soi biểu đồ riêng
                  </p>
                </div>
              </div>
              <div className="grid-2" style={{ marginBottom: 0 }}>
                <div className="divide-list">
                  {(financeState.wallets || []).map((w) => (
                    <div className="list-row" key={w.id}>
                      <div className="row-main">
                        <div className="row-title">{w.name}</div>
                        <div className="row-meta">{w.type === 'credit' ? 'Dư nợ thẻ' : 'Tài khoản thanh khoản'}</div>
                      </div>
                      <button
                        type="button"
                        className={`btn btn-sm ${chartScope === `wallet:${w.id}` ? 'btn-primary' : 'btn-secondary'}`}
                        onClick={() => setChartScope(`wallet:${w.id}`)}
                      >
                        <IconChart size={14} /> Soi biểu đồ
                      </button>
                    </div>
                  ))}
                </div>
                <div className="divide-list">
                  {overview.cryptoMetrics?.hasHoldings &&
                    overview.cryptoMetrics.coins.map((c) => (
                      <div className="list-row" key={c.symbol}>
                        <div className="row-main">
                          <div className="row-title">{c.symbol} — {c.name}</div>
                          <div className="row-meta">Crypto (Giá 5 sàn CEX)</div>
                        </div>
                        <button
                          type="button"
                          className={`btn btn-sm ${chartScope === `coin:${c.symbol}` ? 'btn-primary' : 'btn-secondary'}`}
                          onClick={() => setChartScope(`coin:${c.symbol}`)}
                        >
                          <IconChart size={14} /> Soi biểu đồ
                        </button>
                      </div>
                    ))}
                  {(financeState.investments || [])
                    .filter((inv) => !(overview.cryptoMetrics?.hasHoldings && inv.id === 'inv_crypto'))
                    .map((inv) => (
                      <div className="list-row" key={inv.id}>
                        <div className="row-main">
                          <div className="row-title">{inv.name}</div>
                          <div className="row-meta">Kênh Đầu tư &amp; Tiết kiệm</div>
                        </div>
                        <button
                          type="button"
                          className={`btn btn-sm ${chartScope === `inv:${inv.id}` ? 'btn-primary' : 'btn-secondary'}`}
                          onClick={() => setChartScope(`inv:${inv.id}`)}
                        >
                          <IconChart size={14} /> Soi biểu đồ
                        </button>
                      </div>
                    ))}
                </div>
              </div>
            </section>
          </div>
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
            onInspectChart={(scope) => setInspectChartScope(scope)}
            onOpenOpeningModal={() => setShowOpeningModal(true)}
          />
        )}

        {activeView === 'receivables' && (
          <ReceivablesProjectsView
            state={financeState}
            overview={overview}
            masked={masked}
            onUpsertProject={(prj) =>
              commitState((s) => upsertSideProject(s, prj))
            }
            onDeleteProject={(prjId) =>
              commitState((s) => deleteSideProject(s, prjId))
            }
            onRecordProjectPayment={(payload) =>
              commitState((s) => recordSideProjectPayment(s, payload))
            }
            onDeleteProjectPayment={(projectId, paymentId) =>
              commitState((s) => deleteSideProjectPayment(s, projectId, paymentId))
            }
            onCreateDebt={(payload) =>
              commitState((s) => createDebtRecord(s, payload))
            }
            onUpsertDebt={(payload) =>
              commitState((s) => upsertDebtRecord(s, payload))
            }
            onDeleteDebt={(debtId) =>
              commitState((s) => deleteDebtRecord(s, debtId))
            }
            onSettleDebt={(payload) =>
              commitState((s) => settleDebtRecord(s, payload))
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
            onSetInvestmentOpening={(payload) =>
              commitState((s) => setInvestmentOpeningBalance(s, payload))
            }
            onUpdateValuation={(payload) =>
              commitState((s) => updateInvestmentValuation(s, payload))
            }
            onInspectChart={(scope) => setInspectChartScope(scope)}
            onOpenCryptoTab={() => setActiveView('crypto')}
            onOpenReceivablesTab={() => setActiveView('receivables')}
          />
        )}
      </main>

      {/* Mobile Floating Square AI Chatbot FAB & Quick-Add FAB (hidden inside AI chat so composer is unobstructed) */}
      {activeView !== 'assistant' && (
        <>
          <button
            type="button"
            id="mobile-fab-ai"
            className="mobile-fab-ai"
            aria-label="Mở Trợ lý AI Chatbot"
            title="Trợ lý AI Chatbot (Ảnh & Lệnh)"
            onClick={() => setActiveView('assistant')}
          >
            <IconBot size={20} />
          </button>
          <button
            type="button"
            id="mobile-fab-add"
            className="mobile-fab-float"
            aria-label="Ghi giao dịch nhanh"
            onClick={() => setShowQuickModal(true)}
          >
            <IconPlus size={22} />
          </button>
        </>
      )}

      {/* Mobile 6-Tab Bottom Navigation Bar (Overview, Crypto, Receivables, Cashflow, Wallets, Savings) */}
      <nav className="mobile-bottom-nav" aria-label="Điều hướng di động">
        <button
          type="button"
          id="mnav-dashboard"
          className={`mobile-tab ${activeView === 'dashboard' ? 'active' : ''}`}
          onClick={() => setActiveView('dashboard')}
        >
          <IconOverview size={18} />
          <span>Tổng quan</span>
        </button>
        <button
          type="button"
          id="mnav-crypto"
          className={`mobile-tab ${activeView === 'crypto' ? 'active' : ''}`}
          onClick={() => setActiveView('crypto')}
        >
          <IconCrypto size={18} />
          <span>Crypto</span>
        </button>
        <button
          type="button"
          id="mnav-receivables"
          className={`mobile-tab ${activeView === 'receivables' ? 'active' : ''}`}
          onClick={() => setActiveView('receivables')}
        >
          <IconReceivables size={18} />
          <span>Công nợ</span>
        </button>
        <button
          type="button"
          id="mnav-cashflow"
          className={`mobile-tab ${activeView === 'cashflow' ? 'active' : ''}`}
          onClick={() => setActiveView('cashflow')}
        >
          <IconLedger size={18} />
          <span>Thu Chi</span>
        </button>
        <button
          type="button"
          id="mnav-wallets"
          className={`mobile-tab ${activeView === 'wallets' ? 'active' : ''}`}
          onClick={() => setActiveView('wallets')}
        >
          <IconWallet size={18} />
          <span>Ví &amp; Thẻ</span>
        </button>
        <button
          type="button"
          id="mnav-wealth"
          className={`mobile-tab ${activeView === 'wealth' ? 'active' : ''}`}
          onClick={() => setActiveView('wealth')}
        >
          <IconWealth size={18} />
          <span>Tiết kiệm</span>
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

      {showOpeningModal && (
        <OpeningBalanceModal
          state={financeState}
          onClose={() => setShowOpeningModal(false)}
          onSaveOpeningBalances={(payload) =>
            commitState((s) => setOpeningBalances(s, payload))
          }
        />
      )}

      {inspectChartScope && (
        <div className="modal-backdrop" onClick={() => setInspectChartScope(null)}>
          <div
            className="modal-card tv-modal-card"
            role="dialog"
            aria-label="Biểu đồ tài khoản chi tiết"
            onClick={(e) => e.stopPropagation()}
          >
            <TradingChart
              state={financeState}
              masked={masked}
              marketCtx={marketCtx}
              scopeId={inspectChartScope}
              onScopeChange={setInspectChartScope}
              onAskAiInspect={handleAskAiInspect}
              onClose={() => setInspectChartScope(null)}
            />
          </div>
        </div>
      )}

      {settingsModalTab && (
        <SettingsSyncModal
          state={financeState}
          syncConfig={syncConfig}
          customTheme={customTheme}
          passphrase={sessionPassphrase}
          isEphemeral={isEphemeral}
          initialTab={settingsModalTab}
          appVersion={APP_VERSION}
          syncStatusText={syncStatusText}
          onClose={() => setSettingsModalTab(null)}
          onUpdateSettings={(partial) =>
            commitState((s) => ({
              ...s,
              revision: (Number(s.revision) || 1) + 1,
              updatedAt: new Date().toISOString(),
              settings: { ...s.settings, ...partial },
            }))
          }
          onUpdateCustomTheme={handleUpdateCustomTheme}
          onEnableAutoCloudSync={handleEnableAutoCloudSync}
          onTriggerAutoSyncNow={handleTriggerAutoSyncNow}
          onOpenOpeningModal={() => setShowOpeningModal(true)}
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
            const updatedState = {
              ...financeState,
              revision: (Number(financeState.revision) || 1) + 1,
              updatedAt: new Date().toISOString(),
              settings: {
                ...financeState.settings,
                cloudAnchorId: '',
              },
            };
            if (!isEphemeral) {
              await saveEncryptedState(updatedState, nextPass);
              await saveEncryptedSyncConfig(syncConfig, nextPass);
            }
            setSessionPassphrase(nextPass);
            setFinanceState(updatedState);
            if (updatedState.settings?.cloudVaultId) {
              const devId = deviceIdRef.current || getOrCreateDeviceId(isEphemeral);
              const pushed = await autoPushCloudVault(
                updatedState,
                updatedState.settings.cloudVaultId,
                nextPass,
                devId
              ).catch(() => ({ ok: false }));
              if (pushed.ok) {
                lastCloudRevRef.current = updatedState.revision;
              }
            }
          }}
          onWipeDevice={async () => {
            await wipeLocalDeviceVault();
            setVaultExists(false);
            setSavedVaultId('');
            handleLockNow();
          }}
        />
      )}
    </div>
  );
}
