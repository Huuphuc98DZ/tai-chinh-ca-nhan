import {
  buildCryptoPortfolioHistory,
  computeCryptoPortfolioMetrics,
  ensureCryptoPortfolio,
} from './cryptoEngine.js';
import { getTodayISO } from './financeEngine.js';

function pad2(n) {
  return String(n).padStart(2, '0');
}

function addDaysISO(dateISO, deltaDays) {
  const [y, m, d] = dateISO.split('-').map(Number);
  const dt = new Date(y, m - 1, d + deltaDays);
  return `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
}

function startOfWeekISO(dateISO) {
  const [y, m, d] = dateISO.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const day = dt.getDay(); // 0 Sun .. 6 Sat
  const diffToMonday = day === 0 ? -6 : 1 - day;
  dt.setDate(dt.getDate() + diffToMonday);
  return `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
}

function bucketKeyForDate(dateISO, timeframe) {
  if (timeframe === '1M') {
    return dateISO.slice(0, 7); // YYYY-MM
  }
  if (timeframe === '1W') {
    return startOfWeekISO(dateISO);
  }
  return dateISO; // 1D: YYYY-MM-DD
}

function formatBucketLabel(bucketKey, timeframe) {
  if (timeframe === '1M') {
    const [y, m] = bucketKey.split('-');
    return `T${m}/${y.slice(2)}`;
  }
  const [, m, d] = bucketKey.split('-');
  return timeframe === '1W' ? `Tuần ${d}/${m}` : `${d}/${m}`;
}

/**
 * Lists all trackable scopes for the TradingView Chart selector:
 * - Overall Net Worth
 * - Total Liquid Cash (Banks + E-Wallets + Cash)
 * - Total Investments & Savings
 * - Individual Wallets / Banks / Credit Cards
 * - Individual Investment Channels (Crypto, MoMo Flexible, etc.)
 * - Individual Crypto Coins (USDT, BTC, ETH, SOL...)
 */
export function getTrackableScopes(state) {
  const scopes = [
    { id: 'all_networth', group: 'Tổng thể', label: 'Tổng Tài Sản Ròng (Net Worth)' },
    { id: 'all_liquid', group: 'Tổng thể', label: 'Tổng Tiền Ngân Hàng & Ví Thanh Khoản' },
    { id: 'all_investments', group: 'Tổng thể', label: 'Tổng Danh Mục Đầu Tư & Tiết Kiệm' },
  ];

  const cp = ensureCryptoPortfolio(state);
  const hasCrypto = cp.trades.length > 0 || cp.coins.some((c) => (Number(c.openingQty) || 0) > 0);
  if (hasCrypto) {
    scopes.push({
      id: 'crypto:all',
      group: 'Tổng thể',
      label: 'Tổng Danh Mục Crypto (Giá 5 sàn CEX)',
    });
  }

  for (const w of state?.wallets || []) {
    scopes.push({
      id: `wallet:${w.id}`,
      group: w.type === 'credit' ? 'Thẻ tín dụng' : 'Tài khoản & Ví riêng',
      label: w.type === 'credit' ? `${w.name} (Dư nợ thẻ)` : w.name,
    });
  }

  for (const inv of state?.investments || []) {
    if (hasCrypto && inv.id === 'inv_crypto') continue;
    scopes.push({
      id: `inv:${inv.id}`,
      group: 'Kênh Đầu tư & Tích lũy riêng',
      label: inv.name,
    });
  }

  if (hasCrypto) {
    for (const c of cp.coins) {
      scopes.push({
        id: `coin:${c.symbol}`,
        group: 'Từng Coin Crypto (VND)',
        label: `${c.symbol} — ${c.name}`,
      });
    }
  }

  return scopes;
}

function getCurrentScopeBalance(state, scopeId, marketCtx = {}) {
  const wallets = state?.wallets || [];
  const investments = state?.investments || [];
  const debts = state?.debts || [];
  const cryptoMetrics = computeCryptoPortfolioMetrics(
    state?.cryptoPortfolio,
    marketCtx.liveCryptoPrices || {},
    marketCtx.liveUsdtVndRate || 0
  );

  if (scopeId === 'crypto:all') {
    return cryptoMetrics.totalValueVnd;
  }

  if (scopeId.startsWith('coin:')) {
    const sym = scopeId.slice(5);
    const coin = cryptoMetrics.coins.find((c) => c.symbol === sym);
    return Number(coin?.valueVnd) || 0;
  }

  if (scopeId.startsWith('wallet:')) {
    const wid = scopeId.slice(7);
    const w = wallets.find((x) => x.id === wid);
    if (!w) return 0;
    return w.type === 'credit' ? Number(w.currentDebt) || 0 : Number(w.balance) || 0;
  }

  if (scopeId.startsWith('inv:')) {
    const iid = scopeId.slice(4);
    if (iid === 'inv_crypto' && cryptoMetrics.hasHoldings) {
      return cryptoMetrics.totalValueVnd;
    }
    const inv = investments.find((x) => x.id === iid);
    return Number(inv?.currentValue) || 0;
  }

  const liquid = wallets
    .filter((w) => w.type !== 'credit')
    .reduce((s, w) => s + (Number(w.balance) || 0), 0);
  if (scopeId === 'all_liquid') return liquid;

  const countedInv = cryptoMetrics.hasHoldings
    ? investments.filter((i) => i.id !== 'inv_crypto')
    : investments;
  const invTotal =
    countedInv.reduce((s, i) => s + (Number(i.currentValue) || 0), 0) +
    (cryptoMetrics.hasHoldings ? cryptoMetrics.totalValueVnd : 0);
  if (scopeId === 'all_investments') return invTotal;

  // all_networth
  const cardDebt = wallets
    .filter((w) => w.type === 'credit')
    .reduce((s, w) => s + (Number(w.currentDebt) || 0), 0);
  const receivable = debts
    .filter((d) => d.type === 'receivable')
    .reduce((s, d) => s + Math.max(0, (Number(d.principal) || 0) - (Number(d.settledAmount) || 0)), 0);
  const payable = debts
    .filter((d) => d.type === 'payable')
    .reduce((s, d) => s + Math.max(0, (Number(d.principal) || 0) - (Number(d.settledAmount) || 0)), 0);

  return liquid + invTotal + receivable - cardDebt - payable;
}

/**
 * Computes net delta contributed by a transaction to the chosen scopeId.
 * Positive delta means scope value increased at that transaction; negative means it decreased.
 */
function getTransactionDeltaForScope(tx, state, scopeId) {
  const amt = Number(tx.amount) || 0;
  if (amt <= 0) return 0;
  const walletMap = new Map((state?.wallets || []).map((w) => [w.id, w]));
  const srcWallet = walletMap.get(tx.walletId);
  const dstWallet = walletMap.get(tx.toWalletId);

  if (scopeId.startsWith('wallet:')) {
    const wid = scopeId.slice(7);
    const target = walletMap.get(wid);
    if (!target) return 0;

    if (target.type === 'credit') {
      // For credit card scope, we chart currentDebt trajectory
      if (tx.walletId === wid && (tx.kind === 'expense' || tx.kind === 'investment_in' || tx.kind === 'debt_out')) {
        return amt;
      }
      if (tx.walletId === wid && (tx.kind === 'income' || tx.kind === 'investment_out' || tx.kind === 'debt_in')) {
        return -amt;
      }
      if (tx.toWalletId === wid && tx.kind === 'card_payment') {
        return -amt;
      }
      return 0;
    }

    let delta = 0;
    if (tx.walletId === wid) {
      if (['expense', 'transfer', 'card_payment', 'investment_in', 'debt_out'].includes(tx.kind)) {
        delta -= amt;
      } else if (['income', 'investment_out', 'debt_in'].includes(tx.kind)) {
        delta += amt;
      }
    }
    if (tx.toWalletId === wid && tx.kind === 'transfer') {
      delta += amt;
    }
    return delta;
  }

  if (scopeId.startsWith('inv:')) {
    const iid = scopeId.slice(4);
    if (tx.linkedEntityId !== iid) return 0;
    if (tx.kind === 'investment_in') return amt;
    if (tx.kind === 'investment_out') return -amt;
    return 0;
  }

  if (scopeId === 'all_liquid') {
    const srcIsLiquid = srcWallet && srcWallet.type !== 'credit';
    const dstIsLiquid = dstWallet && dstWallet.type !== 'credit';
    if (tx.kind === 'income' || tx.kind === 'investment_out' || tx.kind === 'debt_in') {
      return srcIsLiquid ? amt : 0;
    }
    if (tx.kind === 'expense' || tx.kind === 'investment_in' || tx.kind === 'debt_out') {
      return srcIsLiquid ? -amt : 0;
    }
    if (tx.kind === 'card_payment') {
      return srcIsLiquid ? -amt : 0;
    }
    if (tx.kind === 'transfer') {
      let d = 0;
      if (srcIsLiquid) d -= amt;
      if (dstIsLiquid) d += amt;
      return d;
    }
    return 0;
  }

  if (scopeId === 'all_investments') {
    if (tx.kind === 'investment_in') return amt;
    if (tx.kind === 'investment_out') return -amt;
    return 0;
  }

  if (scopeId === 'crypto:all' || scopeId.startsWith('coin:')) {
    return 0;
  }

  // all_networth: transfers, card_payment, investment_in/out, and debt_in/out conserve net worth;
  // real income (+amt), real expense (-amt), plus valuation PnL changes move Net Worth!
  if (tx.kind === 'income') return amt;
  if (tx.kind === 'expense') return -amt;
  return 0;
}

/**
 * Reconstructs chronological events and builds TradingView-style OHLC Candles + MA(5) series.
 */
export function buildTradingSeries(
  state,
  scopeId = 'all_networth',
  timeframe = '1D',
  marketCtx = {}
) {
  const today = getTodayISO();
  const liveCryptoPrices = marketCtx.liveCryptoPrices || {};
  const liveUsdtVndRate = marketCtx.liveUsdtVndRate || 0;
  const dailyKlinesBySymbol = marketCtx.dailyKlinesBySymbol || {};

  const cp = ensureCryptoPortfolio(state);
  const cryptoMetrics = computeCryptoPortfolioMetrics(cp, liveCryptoPrices, liveUsdtVndRate);

  // Direct high-precision Crypto Portfolio or Single-Coin VND history
  if (
    cryptoMetrics.hasHoldings &&
    (scopeId === 'crypto:all' || scopeId === 'inv:inv_crypto' || scopeId.startsWith('coin:'))
  ) {
    const targetPortfolio = scopeId.startsWith('coin:')
      ? {
          ...cp,
          coins: cp.coins.filter((c) => c.symbol === scopeId.slice(5)),
          trades: cp.trades.filter((t) => t.symbol === scopeId.slice(5)),
        }
      : cp;

    const hist = buildCryptoPortfolioHistory(
      targetPortfolio,
      dailyKlinesBySymbol,
      liveCryptoPrices,
      'VND',
      liveUsdtVndRate,
      timeframe
    );
    return {
      scopeId,
      timeframe,
      currentBalance: Math.round(hist.currentValue),
      periodDelta: Math.round(hist.periodDelta),
      periodDeltaPct: hist.periodDeltaPct,
      candles: hist.candles.map((c) => ({
        ...c,
        open: Math.round(c.open),
        high: Math.round(c.high),
        low: Math.round(c.low),
        close: Math.round(c.close),
        change: Math.round(c.change),
        ma5: Math.round(c.ma5),
        eventCount: c.tradeCount || 0,
      })),
    };
  }

  const currentBalance = getCurrentScopeBalance(state, scopeId, marketCtx);

  // Collect all delta events { date, seq, delta, note }
  const events = [];
  let seqCounter = 0;

  // 1. Ledger transactions
  for (const tx of state?.transactions || []) {
    const delta = getTransactionDeltaForScope(tx, state, scopeId);
    if (delta !== 0) {
      events.push({
        date: tx.date || today,
        createdAt: tx.createdAt || `${tx.date}T12:00:00Z`,
        seq: seqCounter++,
        delta,
      });
    }
  }

  // 2. Direct wallet balance adjustment history (skip opening balances so they act as baseline)
  for (const w of state?.wallets || []) {
    const appliesToScope =
      scopeId === `wallet:${w.id}` ||
      (scopeId === 'all_liquid' && w.type !== 'credit') ||
      scopeId === 'all_networth';
    if (!appliesToScope) continue;
    for (const h of w.history || []) {
      if (h.opening) continue;
      const rawDelta = Number(h.delta) || 0;
      if (rawDelta === 0) continue;
      const effectiveDelta =
        scopeId === 'all_networth' && w.type === 'credit' ? -rawDelta : rawDelta;
      events.push({
        date: h.date || today,
        createdAt: h.createdAt || `${h.date}T12:00:00Z`,
        seq: seqCounter++,
        delta: effectiveDelta,
      });
    }
  }

  // 3. Investment valuation PnL jump events (skip init/opening entries so pre-existing savings act as baseline)
  for (const inv of state?.investments || []) {
    if (cryptoMetrics.hasHoldings && inv.id === 'inv_crypto') continue;
    const appliesToScope =
      scopeId === `inv:${inv.id}` ||
      scopeId === 'all_investments' ||
      scopeId === 'all_networth';
    if (!appliesToScope) continue;

    const ascHistory = [...(inv.history || [])].reverse();
    let runningEst = 0;
    for (const h of ascHistory) {
      if (h.type === 'deposit') {
        runningEst += Number(h.amount) || 0;
      } else if (h.type === 'withdraw') {
        runningEst = Math.max(0, runningEst - (Number(h.amount) || 0));
      } else if (h.type === 'init' || h.type === 'opening' || h.opening) {
        runningEst = Number(h.valueAfter) || 0;
      } else if (h.type === 'valuation') {
        const valAfter = Number(h.valueAfter) || 0;
        const jump = valAfter - runningEst;
        runningEst = valAfter;
        if (jump !== 0) {
          events.push({
            date: h.date || today,
            createdAt: h.createdAt || `${h.date}T15:00:00Z`,
            seq: seqCounter++,
            delta: jump,
          });
        }
      }
    }
  }

  // 4. Live CEX Crypto Portfolio daily historical deltas (reacts immediately to past buy/sell edits & deletions!)
  if (
    cryptoMetrics.hasHoldings &&
    (scopeId === 'all_networth' || scopeId === 'all_investments')
  ) {
    const cryptoHist = buildCryptoPortfolioHistory(
      cp,
      dailyKlinesBySymbol,
      liveCryptoPrices,
      'VND',
      liveUsdtVndRate,
      '1D'
    );
    let prevClose = cryptoHist.candles[0]?.open ?? 0;
    for (const bar of cryptoHist.candles) {
      const delta = Math.round(bar.close - prevClose);
      prevClose = bar.close;
      if (delta !== 0) {
        events.push({
          date: bar.dateISO || today,
          createdAt: `${bar.dateISO || today}T16:00:00Z`,
          seq: seqCounter++,
          delta,
        });
      }
    }
  }

  // Sort events chronologically ascending
  events.sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return a.createdAt.localeCompare(b.createdAt);
  });

  // Anchor backward from currentBalance so final close ALWAYS equals exact currentBalance
  const totalNetDelta = events.reduce((s, e) => s + e.delta, 0);
  let cursorBalance = currentBalance - totalNetDelta;

  // Build default timeline window so chart always displays at least 14 crisp periods
  const numDefaultBars = timeframe === '1M' ? 8 : timeframe === '1W' ? 10 : 16;
  const stepDays = timeframe === '1M' ? 30 : timeframe === '1W' ? 7 : 1;

  const bucketMap = new Map();

  // Seed baseline buckets leading up to today
  for (let i = numDefaultBars - 1; i >= 0; i -= 1) {
    const d = addDaysISO(today, -i * stepDays);
    const key = bucketKeyForDate(d, timeframe);
    if (!bucketMap.has(key)) {
      bucketMap.set(key, {
        key,
        label: formatBucketLabel(key, timeframe),
        deltas: [],
      });
    }
  }

  for (const ev of events) {
    const key = bucketKeyForDate(ev.date, timeframe);
    if (!bucketMap.has(key)) {
      bucketMap.set(key, {
        key,
        label: formatBucketLabel(key, timeframe),
        deltas: [],
      });
    }
    bucketMap.get(key).deltas.push(ev.delta);
  }

  const sortedKeys = Array.from(bucketMap.keys()).sort();
  const allCandles = [];

  for (const key of sortedKeys) {
    const bucket = bucketMap.get(key);
    const open = cursorBalance;
    let high = open;
    let low = open;
    let running = open;

    for (const d of bucket.deltas) {
      running += d;
      if (running > high) high = running;
      if (running < low) low = running;
    }
    const close = running;
    cursorBalance = close;

    allCandles.push({
      key,
      label: bucket.label,
      open: Math.round(open),
      high: Math.round(high),
      low: Math.round(low),
      close: Math.round(close),
      change: Math.round(close - open),
      changePct:
        open !== 0 ? Number((((close - open) / Math.abs(open)) * 100).toFixed(2)) : close > 0 ? 100 : 0,
      eventCount: bucket.deltas.length,
    });
  }

  // Keep most recent 24 bars for crisp mobile & desktop legibility
  const visible = allCandles.slice(-24);

  // Add MA(5) Moving Average
  for (let i = 0; i < visible.length; i += 1) {
    const slice = visible.slice(Math.max(0, i - 4), i + 1);
    const avg = slice.reduce((s, c) => s + c.close, 0) / slice.length;
    visible[i].ma5 = Math.round(avg);
  }

  const firstOpen = visible[0]?.open ?? currentBalance;
  const periodDelta = currentBalance - firstOpen;
  const periodDeltaPct =
    firstOpen !== 0 ? Number(((periodDelta / Math.abs(firstOpen)) * 100).toFixed(2)) : 0;

  return {
    scopeId,
    timeframe,
    currentBalance: Math.round(currentBalance),
    periodDelta: Math.round(periodDelta),
    periodDeltaPct,
    candles: visible,
  };
}

/**
 * Forensic Chart Inspector: lists every traceable record that creates candles/deltas
 * across Transactions, Direct Wallet Adjustments, Investment Valuations, and Crypto Trades,
 * plus daily net-delta rollups so the AI Assistant can diagnose and delete any anomaly (e.g. "-25tr").
 */
export function inspectChartEvents(state, scopeId = 'all_networth', marketCtx = {}) {
  const today = getTodayISO();
  const liveCryptoPrices = marketCtx.liveCryptoPrices || {};
  const liveUsdtVndRate = marketCtx.liveUsdtVndRate || 0;
  const walletMap = new Map((state?.wallets || []).map((w) => [w.id, w]));
  const categoryMap = new Map((state?.categories || []).map((c) => [c.id, c]));
  const invMap = new Map((state?.investments || []).map((i) => [i.id, i]));

  const cp = ensureCryptoPortfolio(state);
  const cryptoMetrics = computeCryptoPortfolioMetrics(cp, liveCryptoPrices, liveUsdtVndRate);
  const effectiveUsdtVnd = cryptoMetrics.usdtVndRate || liveUsdtVndRate || 26100;

  const events = [];

  // 1. All Ledger Transactions (even transfers/investments whose networth delta is 0, flagged clearly!)
  const kindLabels = {
    expense: 'Chi tiêu',
    income: 'Thu nhập',
    transfer: 'Chuyển khoản nội bộ',
    card_payment: 'Thanh toán thẻ tín dụng',
    investment_in: 'Nạp đầu tư / tiết kiệm',
    investment_out: 'Rút đầu tư / tiết kiệm',
    debt_out: 'Cho vay / Trả nợ',
    debt_in: 'Thu hồi nợ / Đi vay',
  };

  for (const tx of state?.transactions || []) {
    const scopeDelta = getTransactionDeltaForScope(tx, state, scopeId);
    const amt = Math.round(Number(tx.amount) || 0);
    const signedTxAmount =
      tx.kind === 'income' || tx.kind === 'investment_out' || tx.kind === 'debt_in'
        ? amt
        : -amt;
    const srcWallet = walletMap.get(tx.walletId);
    const dstWallet = walletMap.get(tx.toWalletId);
    const cat = categoryMap.get(tx.categoryId);
    const linkedInv = invMap.get(tx.linkedEntityId);
    const walletLabel = dstWallet
      ? `${srcWallet?.name || 'Ví'} → ${dstWallet.name}`
      : srcWallet?.name || 'Ví không xác định';

    events.push({
      eventType: 'transaction',
      id: tx.id,
      date: tx.date || today,
      createdAt: tx.createdAt || `${tx.date || today}T12:00:00Z`,
      deltaVnd: scopeDelta,
      signedAmountVnd: signedTxAmount,
      absAmountVnd: amt,
      kind: tx.kind,
      walletId: tx.walletId,
      walletName: srcWallet?.name || '',
      categoryId: tx.categoryId,
      categoryName: cat?.name || '',
      title: tx.note || cat?.name || kindLabels[tx.kind] || 'Giao dịch',
      subtitle: `${kindLabels[tx.kind] || tx.kind} • ${walletLabel}${cat ? ` • ${cat.name}` : ''}${linkedInv ? ` • ${linkedInv.name}` : ''}`,
      affectsChart: scopeDelta !== 0,
      raw: tx,
    });
  }

  // 2. Direct Wallet Balance Adjustments (often hidden root causes of sudden red/green candles!)
  for (const w of state?.wallets || []) {
    for (const h of w.history || []) {
      const rawDelta = Math.round(Number(h.delta) || 0);
      if (rawDelta === 0) continue;
      const effectiveDelta = w.type === 'credit' ? -rawDelta : rawDelta;
      const affects =
        !h.opening &&
        (scopeId === 'all_networth' ||
          scopeId === `wallet:${w.id}` ||
          (scopeId === 'all_liquid' && w.type !== 'credit'));
      events.push({
        eventType: 'wallet_history',
        id: h.id,
        parentId: w.id,
        date: h.date || today,
        createdAt: h.createdAt || `${h.date || today}T12:00:00Z`,
        deltaVnd: affects ? effectiveDelta : 0,
        signedAmountVnd: effectiveDelta,
        absAmountVnd: Math.abs(effectiveDelta),
        opening: Boolean(h.opening),
        walletId: w.id,
        walletName: w.name,
        title: `${h.opening ? 'Số dư đầu kỳ' : 'Điều chỉnh số dư trực tiếp'}: ${w.name}`,
        subtitle: `${h.note || 'Chỉnh tay số dư ví'} • Sau chỉnh: ${Math.round(Number(h.balanceAfter) || 0).toLocaleString('vi-VN')} ₫`,
        affectsChart: affects,
        raw: { ...h, walletId: w.id, walletName: w.name, walletType: w.type },
      });
    }
  }

  // 3. Investment Valuation PnL Jumps
  for (const inv of state?.investments || []) {
    if (cryptoMetrics.hasHoldings && inv.id === 'inv_crypto') continue;
    const ascHistory = [...(inv.history || [])].reverse();
    let runningEst = 0;
    for (const h of ascHistory) {
      if (h.type === 'deposit') {
        runningEst += Number(h.amount) || 0;
      } else if (h.type === 'withdraw') {
        runningEst = Math.max(0, runningEst - (Number(h.amount) || 0));
      } else if (h.type === 'init' || h.type === 'opening' || h.opening) {
        runningEst = Number(h.valueAfter) || 0;
      } else if (h.type === 'valuation') {
        const valAfter = Number(h.valueAfter) || 0;
        const jump = Math.round(valAfter - runningEst);
        runningEst = valAfter;
        if (jump !== 0) {
          const affects =
            scopeId === 'all_networth' ||
            scopeId === 'all_investments' ||
            scopeId === `inv:${inv.id}`;
          events.push({
            eventType: 'investment_valuation',
            id: h.id,
            parentId: inv.id,
            date: h.date || today,
            createdAt: h.createdAt || `${h.date || today}T15:00:00Z`,
            deltaVnd: affects ? jump : 0,
            signedAmountVnd: jump,
            absAmountVnd: Math.abs(jump),
            title: `Cập nhật định giá: ${inv.name}`,
            subtitle: `${h.note || 'Cập nhật giá trị thực tế'} • Sau cập nhật: ${Math.round(valAfter).toLocaleString('vi-VN')} ₫`,
            affectsChart: affects,
            raw: { ...h, investmentId: inv.id, investmentName: inv.name },
          });
        }
      }
    }
  }

  // 4. Crypto Trades (Buy/Sell orders valued in VND & USDT)
  for (const t of cp.trades || []) {
    const qty = Number(t.quantity) || 0;
    const price = Number(t.priceUsdt) || 0;
    const totalUsdt = Number(t.totalUsdt) > 0 ? Number(t.totalUsdt) : qty * price;
    const valueVnd = Math.round(totalUsdt * effectiveUsdtVnd);
    const signedVnd = t.side === 'sell' ? -valueVnd : valueVnd;
    events.push({
      eventType: 'crypto_trade',
      id: t.id,
      parentId: t.symbol,
      date: t.date || today,
      createdAt: t.createdAt || `${t.date || today}T${t.time || '12:00'}:00Z`,
      deltaVnd: t.deductUsdt ? 0 : signedVnd,
      signedAmountVnd: signedVnd,
      absAmountVnd: valueVnd,
      symbol: t.symbol,
      side: t.side,
      totalUsdt,
      title: `Lệnh ${t.side === 'buy' ? 'MUA' : 'BÁN'} ${qty} ${t.symbol} @ ${price} USDT`,
      subtitle: `Sàn ${t.exchange || 'CEX'} • ≈ ${totalUsdt.toFixed(2)} USDT${t.note ? ` • ${t.note}` : ''}`,
      affectsChart: true,
      raw: t,
    });
  }

  // Sort newest first
  events.sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    return (b.createdAt || '').localeCompare(a.createdAt || '');
  });

  // Group chart-affecting deltas by date so we can detect multi-record daily candles (e.g. -15tr + -10tr = -25tr candle!)
  const dayMap = new Map();
  for (const ev of events) {
    if (!ev.affectsChart || ev.deltaVnd === 0) continue;
    if (!dayMap.has(ev.date)) {
      dayMap.set(ev.date, { date: ev.date, netDeltaVnd: 0, events: [] });
    }
    const bucket = dayMap.get(ev.date);
    bucket.netDeltaVnd += ev.deltaVnd;
    bucket.events.push(ev);
  }

  const dailyBreakdown = Array.from(dayMap.values()).sort((a, b) =>
    b.date.localeCompare(a.date)
  );

  return { events, dailyBreakdown };
}

