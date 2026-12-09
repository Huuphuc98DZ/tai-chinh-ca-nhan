import { getCoinMeta } from './cryptoMarket.js';

function makeId(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function todayLocalISO() {
  const now = new Date();
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

function addDaysISO(dateISO, deltaDays) {
  const [y, m, d] = dateISO.split('-').map(Number);
  const dt = new Date(y, m - 1, d + deltaDays);
  return `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
}

function startOfWeekISO(dateISO) {
  const [y, m, d] = dateISO.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const day = dt.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  dt.setDate(dt.getDate() + diff);
  return `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
}

function touchState(state) {
  return {
    ...state,
    revision: (Number(state.revision) || 1) + 1,
    updatedAt: new Date().toISOString(),
  };
}

export function createDefaultCryptoPortfolio() {
  return {
    displayCurrency: 'USDT', // 'USDT' | 'VND'
    customUsdtVndRate: 0, // 0 => auto live average across CEX/market
    lastUsdtVndRate: 26100,
    coins: [
      {
        symbol: 'USDT',
        name: 'Tether USD',
        color: '#26A17B',
        openingQty: 0,
        openingAvgCostUsdt: 1,
        lastPriceUsdt: 1,
        lastChange24h: 0,
      },
      {
        symbol: 'BTC',
        name: 'Bitcoin',
        color: '#F7931A',
        openingQty: 0,
        openingAvgCostUsdt: 0,
        lastPriceUsdt: 0,
        lastChange24h: 0,
      },
      {
        symbol: 'ETH',
        name: 'Ethereum',
        color: '#627EEA',
        openingQty: 0,
        openingAvgCostUsdt: 0,
        lastPriceUsdt: 0,
        lastChange24h: 0,
      },
      {
        symbol: 'SOL',
        name: 'Solana',
        color: '#9945FF',
        openingQty: 0,
        openingAvgCostUsdt: 0,
        lastPriceUsdt: 0,
        lastChange24h: 0,
      },
    ],
    trades: [],
  };
}

export function ensureCryptoPortfolio(state) {
  const cp = state?.cryptoPortfolio;
  if (!cp || !Array.isArray(cp.coins)) {
    return createDefaultCryptoPortfolio();
  }
  return {
    displayCurrency: cp.displayCurrency === 'VND' ? 'VND' : 'USDT',
    customUsdtVndRate: Math.max(0, Number(cp.customUsdtVndRate) || 0),
    lastUsdtVndRate: Number(cp.lastUsdtVndRate) > 10000 ? Number(cp.lastUsdtVndRate) : 26100,
    coins: cp.coins,
    trades: Array.isArray(cp.trades) ? cp.trades : [],
  };
}

export function setCryptoDisplayOptions(state, { displayCurrency, customUsdtVndRate }) {
  const cp = ensureCryptoPortfolio(state);
  return touchState({
    ...state,
    cryptoPortfolio: {
      ...cp,
      displayCurrency:
        displayCurrency === 'VND' || displayCurrency === 'USDT'
          ? displayCurrency
          : cp.displayCurrency,
      customUsdtVndRate:
        customUsdtVndRate !== undefined
          ? Math.max(0, Math.round(Number(customUsdtVndRate) || 0))
          : cp.customUsdtVndRate,
    },
  });
}

export function addCryptoCoin(
  state,
  { symbol, name, color, openingQty = 0, openingAvgCostUsdt = 0, lastPriceUsdt = 0 }
) {
  const sym = String(symbol || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  if (!sym) throw new Error('INVALID_COIN_SYMBOL');

  const cp = ensureCryptoPortfolio(state);
  const meta = getCoinMeta(sym);
  const existing = cp.coins.find((c) => c.symbol === sym);
  const cleanQty = Math.max(0, Number(openingQty) || 0);
  const cleanCost =
    sym === 'USDT' ? 1 : Math.max(0, Number(openingAvgCostUsdt) || Number(lastPriceUsdt) || 0);

  const nextCoins = existing
    ? cp.coins.map((c) =>
        c.symbol === sym
          ? {
              ...c,
              name: String(name || c.name || meta.name).trim(),
              color: color || c.color || meta.color,
              openingQty: openingQty !== undefined ? cleanQty : c.openingQty,
              openingAvgCostUsdt:
                openingAvgCostUsdt !== undefined ? cleanCost : c.openingAvgCostUsdt,
              lastPriceUsdt: Number(lastPriceUsdt) || c.lastPriceUsdt || (sym === 'USDT' ? 1 : 0),
            }
          : c
      )
    : [
        ...cp.coins,
        {
          symbol: sym,
          name: String(name || meta.name).trim(),
          color: color || meta.color,
          openingQty: cleanQty,
          openingAvgCostUsdt: cleanCost,
          lastPriceUsdt: Number(lastPriceUsdt) || (sym === 'USDT' ? 1 : 0),
          lastChange24h: 0,
        },
      ];

  return touchState({
    ...state,
    cryptoPortfolio: {
      ...cp,
      coins: nextCoins,
    },
  });
}

export function removeCryptoCoin(state, symbol, { removeTrades = true } = {}) {
  const sym = String(symbol || '').trim().toUpperCase();
  const cp = ensureCryptoPortfolio(state);
  return touchState({
    ...state,
    cryptoPortfolio: {
      ...cp,
      coins: cp.coins.filter((c) => c.symbol !== sym),
      trades: removeTrades ? cp.trades.filter((t) => t.symbol !== sym) : cp.trades,
    },
  });
}

export function setCryptoCoinOpening(state, { symbol, openingQty, openingAvgCostUsdt }) {
  const sym = String(symbol || '').trim().toUpperCase();
  const cp = ensureCryptoPortfolio(state);
  const exists = cp.coins.some((c) => c.symbol === sym);
  if (!exists) {
    return addCryptoCoin(state, { symbol: sym, openingQty, openingAvgCostUsdt });
  }
  const cleanQty = Math.max(0, Number(openingQty) || 0);
  const cleanCost = sym === 'USDT' ? 1 : Math.max(0, Number(openingAvgCostUsdt) || 0);

  return touchState({
    ...state,
    cryptoPortfolio: {
      ...cp,
      coins: cp.coins.map((c) =>
        c.symbol === sym
          ? {
              ...c,
              openingQty: cleanQty,
              openingAvgCostUsdt: cleanCost,
            }
          : c
      ),
    },
  });
}

function sortTradesDesc(trades) {
  return [...trades].sort((a, b) => {
    const ka = `${a.date || ''}T${a.time || '00:00'}`;
    const kb = `${b.date || ''}T${b.time || '00:00'}`;
    if (kb !== ka) return kb.localeCompare(ka);
    return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
  });
}

function sortTradesAsc(trades) {
  return [...trades].sort((a, b) => {
    const ka = `${a.date || ''}T${a.time || '00:00'}`;
    const kb = `${b.date || ''}T${b.time || '00:00'}`;
    if (ka !== kb) return ka.localeCompare(kb);
    return String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
  });
}

export function upsertCryptoTrade(state, tradeInput) {
  const sym = String(tradeInput.symbol || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  if (!sym) throw new Error('INVALID_COIN_SYMBOL');

  const side = tradeInput.side === 'sell' ? 'sell' : 'buy';
  const quantity = Math.max(0, Number(tradeInput.quantity) || 0);
  const priceUsdt = sym === 'USDT' ? 1 : Math.max(0, Number(tradeInput.priceUsdt) || 0);
  if (quantity <= 0 || priceUsdt <= 0) {
    throw new Error('INVALID_TRADE_VALUES');
  }

  const totalUsdt =
    Number(tradeInput.totalUsdt) > 0
      ? Number(tradeInput.totalUsdt)
      : Number((quantity * priceUsdt).toFixed(6));
  const feeUsdt = Math.max(0, Number(tradeInput.feeUsdt) || 0);

  let next = state;
  let cp = ensureCryptoPortfolio(next);

  // Ensure traded coin exists in portfolio
  if (!cp.coins.some((c) => c.symbol === sym)) {
    const meta = getCoinMeta(sym);
    cp = {
      ...cp,
      coins: [
        ...cp.coins,
        {
          symbol: sym,
          name: meta.name,
          color: meta.color,
          openingQty: 0,
          openingAvgCostUsdt: 0,
          lastPriceUsdt: priceUsdt,
          lastChange24h: 0,
        },
      ],
    };
  }

  const existing = tradeInput.id ? cp.trades.find((t) => t.id === tradeInput.id) : null;
  const record = {
    id: existing?.id || makeId('ct'),
    symbol: sym,
    side,
    quantity,
    priceUsdt,
    totalUsdt,
    feeUsdt,
    exchange: String(tradeInput.exchange || existing?.exchange || 'Bitget').trim(),
    date: tradeInput.date || existing?.date || todayLocalISO(),
    time: tradeInput.time || existing?.time || '12:00',
    deductUsdt: Boolean(tradeInput.deductUsdt),
    note: String(tradeInput.note ?? existing?.note ?? '').trim(),
    screenshotThumb:
      tradeInput.screenshotThumb !== undefined
        ? tradeInput.screenshotThumb
        : existing?.screenshotThumb || '',
    ocrRawText:
      tradeInput.ocrRawText !== undefined ? tradeInput.ocrRawText : existing?.ocrRawText || '',
    createdAt: existing?.createdAt || new Date().toISOString(),
  };

  const nextTrades = existing
    ? cp.trades.map((t) => (t.id === record.id ? record : t))
    : [record, ...cp.trades];

  // Also ensure lastPriceUsdt has at least the trade price if previously 0
  const nextCoins = cp.coins.map((c) =>
    c.symbol === sym && !(Number(c.lastPriceUsdt) > 0) ? { ...c, lastPriceUsdt: priceUsdt } : c
  );

  return touchState({
    ...next,
    cryptoPortfolio: {
      ...cp,
      coins: nextCoins,
      trades: sortTradesDesc(nextTrades),
    },
  });
}

export function deleteCryptoTrade(state, tradeId) {
  const cp = ensureCryptoPortfolio(state);
  return touchState({
    ...state,
    cryptoPortfolio: {
      ...cp,
      trades: cp.trades.filter((t) => t.id !== tradeId),
    },
  });
}

/**
 * Pure helper that updates cached lastPriceUsdt / lastUsdtVndRate WITHOUT bumping cloud revision
 * (avoids cloud push storms when live 5-CEX tickers update every few seconds).
 */
export function applyLivePricesToCryptoCache(cryptoPortfolio, pricesBySymbol = {}, usdtVndRate = 0) {
  const cp = ensureCryptoPortfolio({ cryptoPortfolio });
  const nextRate =
    Number(usdtVndRate) > 10000 && Number(usdtVndRate) < 40000
      ? Math.round(Number(usdtVndRate))
      : cp.lastUsdtVndRate;

  const nextCoins = cp.coins.map((c) => {
    const live = pricesBySymbol[c.symbol];
    if (!live || !(Number(live.avgPriceUsdt) > 0)) return c;
    return {
      ...c,
      lastPriceUsdt: live.avgPriceUsdt,
      lastChange24h: Number(live.avgChange24h) || 0,
    };
  });

  return {
    ...cp,
    lastUsdtVndRate: nextRate,
    coins: nextCoins,
  };
}

/**
 * Computes exact holdings, weighted-average cost basis, unrealized & realized PnL,
 * and live USDT/VND valuations across all tracked coins.
 */
export function computeCryptoPortfolioMetrics(
  rawCryptoPortfolio,
  livePricesMap = {},
  liveUsdtVndRate = 0
) {
  const cp = ensureCryptoPortfolio({ cryptoPortfolio: rawCryptoPortfolio });
  const effectiveUsdtVndRate =
    cp.customUsdtVndRate > 10000
      ? cp.customUsdtVndRate
      : liveUsdtVndRate > 10000
      ? Math.round(liveUsdtVndRate)
      : cp.lastUsdtVndRate || 26100;

  // Initialize holding ledgers from opening balances
  const ledger = new Map();
  for (const c of cp.coins) {
    const qty = Math.max(0, Number(c.openingQty) || 0);
    const openCost = c.symbol === 'USDT' ? 1 : Math.max(0, Number(c.openingAvgCostUsdt) || 0);
    ledger.set(c.symbol, {
      meta: c,
      quantity: qty,
      costBasisUsdt: qty * openCost,
      realizedPnlUsdt: 0,
      tradeCount: 0,
      lastTradePriceUsdt: openCost,
    });
  }

  const ensureSlot = (sym) => {
    if (!ledger.has(sym)) {
      const m = getCoinMeta(sym);
      ledger.set(sym, {
        meta: {
          symbol: sym,
          name: m.name,
          color: m.color,
          openingQty: 0,
          openingAvgCostUsdt: sym === 'USDT' ? 1 : 0,
          lastPriceUsdt: sym === 'USDT' ? 1 : 0,
          lastChange24h: 0,
        },
        quantity: 0,
        costBasisUsdt: 0,
        realizedPnlUsdt: 0,
        tradeCount: 0,
        lastTradePriceUsdt: sym === 'USDT' ? 1 : 0,
      });
    }
    return ledger.get(sym);
  };

  // Replay all trades chronologically ascending
  const ascTrades = sortTradesAsc(cp.trades);
  for (const t of ascTrades) {
    const slot = ensureSlot(t.symbol);
    slot.tradeCount += 1;
    slot.lastTradePriceUsdt = Number(t.priceUsdt) || slot.lastTradePriceUsdt;

    const qty = Math.max(0, Number(t.quantity) || 0);
    const total = Number(t.totalUsdt) > 0 ? Number(t.totalUsdt) : qty * (Number(t.priceUsdt) || 0);
    const fee = Math.max(0, Number(t.feeUsdt) || 0);

    if (t.side === 'buy') {
      slot.quantity += qty;
      slot.costBasisUsdt += total + fee;
      if (t.deductUsdt && t.symbol !== 'USDT') {
        const usdtSlot = ensureSlot('USDT');
        const spend = total + fee;
        usdtSlot.quantity = Math.max(0, usdtSlot.quantity - spend);
        usdtSlot.costBasisUsdt = usdtSlot.quantity;
      }
    } else if (t.side === 'sell') {
      const avgCost = slot.quantity > 0 ? slot.costBasisUsdt / slot.quantity : 0;
      const matchedQty = Math.min(slot.quantity, qty);
      const netProceeds = Math.max(0, total - fee);
      slot.realizedPnlUsdt += netProceeds - avgCost * matchedQty;
      slot.quantity = Math.max(0, slot.quantity - qty);
      slot.costBasisUsdt = Math.max(0, slot.costBasisUsdt - avgCost * matchedQty);
      if (t.deductUsdt && t.symbol !== 'USDT') {
        const usdtSlot = ensureSlot('USDT');
        usdtSlot.quantity += netProceeds;
        usdtSlot.costBasisUsdt = usdtSlot.quantity;
      }
    }
  }

  let totalValueUsdt = 0;
  let totalCostUsdt = 0;
  let totalUnrealizedPnlUsdt = 0;
  let totalRealizedPnlUsdt = 0;

  const rawCoins = [];
  for (const [sym, slot] of ledger.entries()) {
    const live = livePricesMap[sym];
    const avgCostUsdt =
      sym === 'USDT'
        ? 1
        : slot.quantity > 0
        ? slot.costBasisUsdt / slot.quantity
        : Number(slot.meta.openingAvgCostUsdt) || 0;
    const livePriceUsdt =
      sym === 'USDT'
        ? 1
        : Number(live?.avgPriceUsdt) ||
          Number(slot.meta.lastPriceUsdt) ||
          slot.lastTradePriceUsdt ||
          avgCostUsdt ||
          0;
    const change24h =
      sym === 'USDT'
        ? 0
        : live?.avgChange24h !== undefined
        ? Number(live.avgChange24h)
        : Number(slot.meta.lastChange24h) || 0;

    const valueUsdt = slot.quantity * livePriceUsdt;
    const valueVnd = Math.round(valueUsdt * effectiveUsdtVndRate);
    const unrealizedPnlUsdt =
      sym === 'USDT' || slot.costBasisUsdt <= 0 ? 0 : valueUsdt - slot.costBasisUsdt;
    const unrealizedPnlPct =
      slot.costBasisUsdt > 0
        ? Number(((unrealizedPnlUsdt / slot.costBasisUsdt) * 100).toFixed(2))
        : 0;

    totalValueUsdt += valueUsdt;
    totalCostUsdt += slot.costBasisUsdt;
    totalUnrealizedPnlUsdt += unrealizedPnlUsdt;
    totalRealizedPnlUsdt += slot.realizedPnlUsdt;

    rawCoins.push({
      symbol: sym,
      name: slot.meta.name,
      color: slot.meta.color,
      openingQty: Number(slot.meta.openingQty) || 0,
      openingAvgCostUsdt: Number(slot.meta.openingAvgCostUsdt) || 0,
      quantity: slot.quantity,
      avgCostUsdt,
      costBasisUsdt: slot.costBasisUsdt,
      livePriceUsdt,
      livePriceVnd: Math.round(livePriceUsdt * effectiveUsdtVndRate),
      change24h,
      valueUsdt,
      valueVnd,
      unrealizedPnlUsdt,
      unrealizedPnlVnd: Math.round(unrealizedPnlUsdt * effectiveUsdtVndRate),
      unrealizedPnlPct,
      realizedPnlUsdt: slot.realizedPnlUsdt,
      tradeCount: slot.tradeCount,
      sources: live?.sources || [],
    });
  }

  const coins = rawCoins
    .map((c) => ({
      ...c,
      allocationPct:
        totalValueUsdt > 0 ? Number(((c.valueUsdt / totalValueUsdt) * 100).toFixed(2)) : 0,
    }))
    .sort((a, b) => b.valueUsdt - a.valueUsdt);

  const totalValueVnd = Math.round(totalValueUsdt * effectiveUsdtVndRate);
  const totalPnlUsdt = totalUnrealizedPnlUsdt + totalRealizedPnlUsdt;
  const totalPnlPct =
    totalCostUsdt > 0 ? Number(((totalUnrealizedPnlUsdt / totalCostUsdt) * 100).toFixed(2)) : 0;

  const hasHoldings =
    cp.trades.length > 0 ||
    cp.coins.some((c) => (Number(c.openingQty) || 0) > 0) ||
    totalValueUsdt > 0;

  return {
    displayCurrency: cp.displayCurrency,
    usdtVndRate: effectiveUsdtVndRate,
    isCustomRate: cp.customUsdtVndRate > 10000,
    totalValueUsdt,
    totalValueVnd,
    totalCostUsdt,
    totalCostVnd: Math.round(totalCostUsdt * effectiveUsdtVndRate),
    totalUnrealizedPnlUsdt,
    totalUnrealizedPnlVnd: Math.round(totalUnrealizedPnlUsdt * effectiveUsdtVndRate),
    totalRealizedPnlUsdt,
    totalRealizedPnlVnd: Math.round(totalRealizedPnlUsdt * effectiveUsdtVndRate),
    totalPnlUsdt,
    totalPnlPct,
    hasHoldings,
    coins,
  };
}

/**
 * Reconstructs historical OHLC candles of the ENTIRE Crypto portfolio from the earliest trade date
 * (or lookback window) to today, using real CEX daily historical klines + exact past buy/sell trades.
 * Editing or deleting any past trade immediately shifts the historical curve from that past date!
 */
export function buildCryptoPortfolioHistory(
  rawCryptoPortfolio,
  dailyKlinesBySymbol = {},
  livePricesMap = {},
  displayCurrency = 'USDT',
  liveUsdtVndRate = 0,
  timeframe = '1D'
) {
  const cp = ensureCryptoPortfolio({ cryptoPortfolio: rawCryptoPortfolio });
  const metrics = computeCryptoPortfolioMetrics(cp, livePricesMap, liveUsdtVndRate);
  const mult = displayCurrency === 'VND' ? metrics.usdtVndRate : 1;
  const today = todayLocalISO();

  const ascTrades = sortTradesAsc(cp.trades);
  const minDays = timeframe === '1M' ? 90 : timeframe === '1W' ? 42 : 16;
  const defaultStart = addDaysISO(today, -(minDays - 1));
  const earliestTradeDate = ascTrades[0]?.date && ascTrades[0].date < today ? ascTrades[0].date : defaultStart;
  const startDate = earliestTradeDate < defaultStart ? earliestTradeDate : defaultStart;

  // Build lookup: symbol -> Map(dateISO -> { open, high, low, close })
  const priceLookup = new Map();
  for (const c of cp.coins) {
    const sym = c.symbol;
    const map = new Map();
    const kl = dailyKlinesBySymbol[sym] || [];
    for (const bar of kl) {
      if (bar.dateISO) {
        map.set(bar.dateISO, bar);
      }
    }
    priceLookup.set(sym, map);
  }

  // Also record known trade execution prices by date for fallback when klines unavailable
  const tradePriceFallback = new Map();
  for (const t of ascTrades) {
    if (!tradePriceFallback.has(t.symbol)) tradePriceFallback.set(t.symbol, new Map());
    tradePriceFallback.get(t.symbol).set(t.date, Number(t.priceUsdt) || 0);
  }

  const getCoinPriceOnDate = (sym, dateISO, field = 'close') => {
    if (sym === 'USDT') return 1;
    const kMap = priceLookup.get(sym);
    if (kMap?.has(dateISO)) {
      return Number(kMap.get(dateISO)[field]) || Number(kMap.get(dateISO).close) || 0;
    }
    // Nearest prior kline date if weekend/gap
    if (kMap && kMap.size > 0) {
      let bestDate = '';
      for (const d of kMap.keys()) {
        if (d <= dateISO && d > bestDate) bestDate = d;
      }
      if (bestDate) return Number(kMap.get(bestDate).close) || 0;
      const earliestKey = Array.from(kMap.keys()).sort()[0];
      if (earliestKey) return Number(kMap.get(earliestKey).open) || 0;
    }
    const tpMap = tradePriceFallback.get(sym);
    if (tpMap && tpMap.size > 0) {
      let bestDate = '';
      for (const d of tpMap.keys()) {
        if (d <= dateISO && d > bestDate) bestDate = d;
      }
      if (bestDate) return tpMap.get(bestDate);
    }
    const live = livePricesMap[sym]?.avgPriceUsdt;
    if (live) return live;
    const coinObj = cp.coins.find((c) => c.symbol === sym);
    return Number(coinObj?.lastPriceUsdt) || Number(coinObj?.openingAvgCostUsdt) || 0;
  };

  // Start holdings from opening quantities
  const holdings = new Map();
  for (const c of cp.coins) {
    holdings.set(c.symbol, Math.max(0, Number(c.openingQty) || 0));
  }

  // Group trades by dateISO
  const tradesByDate = new Map();
  for (const t of ascTrades) {
    if (!tradesByDate.has(t.date)) tradesByDate.set(t.date, []);
    tradesByDate.get(t.date).push(t);
  }

  // Apply any trades strictly before startDate
  for (const t of ascTrades) {
    if (t.date < startDate) {
      const cur = holdings.get(t.symbol) || 0;
      if (t.side === 'buy') {
        holdings.set(t.symbol, cur + (Number(t.quantity) || 0));
        if (t.deductUsdt && t.symbol !== 'USDT') {
          holdings.set(
            'USDT',
            Math.max(0, (holdings.get('USDT') || 0) - ((Number(t.totalUsdt) || 0) + (Number(t.feeUsdt) || 0)))
          );
        }
      } else {
        holdings.set(t.symbol, Math.max(0, cur - (Number(t.quantity) || 0)));
        if (t.deductUsdt && t.symbol !== 'USDT') {
          holdings.set(
            'USDT',
            (holdings.get('USDT') || 0) + Math.max(0, (Number(t.totalUsdt) || 0) - (Number(t.feeUsdt) || 0))
          );
        }
      }
    }
  }

  const evalHoldings = (dateISO, field = 'close') => {
    let sum = 0;
    for (const [sym, q] of holdings.entries()) {
      if (q <= 0) continue;
      sum += q * getCoinPriceOnDate(sym, dateISO, field);
    }
    return sum * mult;
  };

  // Walk day by day from startDate -> today (capped at 180 days for fast responsiveness)
  const minAllowedStart = addDaysISO(today, -180);
  const iterStart = startDate < minAllowedStart ? minAllowedStart : startDate;
  const dailyBars = [];
  let cursor = iterStart;
  let guard = 0;

  while (cursor <= today && guard < 200) {
    guard += 1;
    const openVal = evalHoldings(cursor, 'open');
    let highVal = Math.max(openVal, evalHoldings(cursor, 'high'));
    let lowVal = Math.min(openVal, evalHoldings(cursor, 'low'));

    const dayTrades = tradesByDate.get(cursor) || [];
    for (const t of dayTrades) {
      const cur = holdings.get(t.symbol) || 0;
      if (t.side === 'buy') {
        holdings.set(t.symbol, cur + (Number(t.quantity) || 0));
        if (t.deductUsdt && t.symbol !== 'USDT') {
          holdings.set(
            'USDT',
            Math.max(0, (holdings.get('USDT') || 0) - ((Number(t.totalUsdt) || 0) + (Number(t.feeUsdt) || 0)))
          );
        }
      } else {
        holdings.set(t.symbol, Math.max(0, cur - (Number(t.quantity) || 0)));
        if (t.deductUsdt && t.symbol !== 'USDT') {
          holdings.set(
            'USDT',
            (holdings.get('USDT') || 0) + Math.max(0, (Number(t.totalUsdt) || 0) - (Number(t.feeUsdt) || 0))
          );
        }
      }
      const midVal = evalHoldings(cursor, 'close');
      if (midVal > highVal) highVal = midVal;
      if (midVal < lowVal) lowVal = midVal;
    }

    const closeVal = cursor === today ? metrics.totalValueUsdt * mult : evalHoldings(cursor, 'close');
    if (closeVal > highVal) highVal = closeVal;
    if (closeVal < lowVal) lowVal = closeVal;

    const [, mm, dd] = cursor.split('-');
    dailyBars.push({
      dateISO: cursor,
      label: `${dd}/${mm}`,
      open: openVal,
      high: highVal,
      low: lowVal,
      close: closeVal,
      tradeCount: dayTrades.length,
    });

    cursor = addDaysISO(cursor, 1);
  }

  // Bucket into 1D / 1W / 1M candles
  const bucketMap = new Map();
  for (const bar of dailyBars) {
    const key =
      timeframe === '1M'
        ? bar.dateISO.slice(0, 7)
        : timeframe === '1W'
        ? startOfWeekISO(bar.dateISO)
        : bar.dateISO;

    if (!bucketMap.has(key)) {
      const label =
        timeframe === '1M'
          ? `T${key.slice(5, 7)}/${key.slice(2, 4)}`
          : timeframe === '1W'
          ? `W ${key.slice(8, 10)}/${key.slice(5, 7)}`
          : bar.label;
      bucketMap.set(key, {
        key,
        dateISO: bar.dateISO,
        label,
        open: bar.open,
        high: bar.high,
        low: bar.low,
        close: bar.close,
        tradeCount: bar.tradeCount,
      });
    } else {
      const agg = bucketMap.get(key);
      agg.high = Math.max(agg.high, bar.high);
      agg.low = Math.min(agg.low, bar.low);
      agg.close = bar.close;
      agg.dateISO = bar.dateISO;
      agg.tradeCount += bar.tradeCount;
    }
  }

  const candles = Array.from(bucketMap.values())
    .slice(-30)
    .map((c) => {
      const change = c.close - c.open;
      const changePct =
        c.open > 0 ? Number(((change / c.open) * 100).toFixed(2)) : c.close > 0 ? 100 : 0;
      return {
        ...c,
        change,
        changePct,
      };
    });

  for (let i = 0; i < candles.length; i += 1) {
    const slice = candles.slice(Math.max(0, i - 4), i + 1);
    candles[i].ma5 = slice.reduce((s, b) => s + b.close, 0) / slice.length;
  }

  const currentValue = metrics.totalValueUsdt * mult;
  const firstOpen = candles[0]?.open ?? currentValue;
  const periodDelta = currentValue - firstOpen;
  const periodDeltaPct =
    firstOpen > 0 ? Number(((periodDelta / firstOpen) * 100).toFixed(2)) : 0;

  return {
    currency: displayCurrency,
    currentValue,
    periodDelta,
    periodDeltaPct,
    candles,
  };
}

function parseLocaleNumber(str) {
  if (!str) return null;
  let clean = String(str).trim().replace(/\s+/g, '');
  // Handle numbers with both commas and dots: e.g. 68,450.25 or 68.450,25
  if (clean.includes(',') && clean.includes('.')) {
    if (clean.lastIndexOf(',') > clean.lastIndexOf('.')) {
      clean = clean.replace(/\./g, '').replace(',', '.');
    } else {
      clean = clean.replace(/,/g, '');
    }
  } else if (clean.includes(',')) {
    const parts = clean.split(',');
    if (parts.length === 2 && parts[1].length <= 2 && parts[0].length <= 3) {
      clean = clean.replace(',', '.');
    } else if (parts[parts.length - 1].length === 3) {
      clean = clean.replace(/,/g, '');
    } else {
      clean = clean.replace(',', '.');
    }
  }
  const num = Number(clean);
  return Number.isFinite(num) && num > 0 ? num : null;
}

/**
 * Parses OCR text extracted from Bitget / Binance / OKX / Gate.io / Bybit order screenshots
 * (both English & Vietnamese interfaces).
 */
export function parseExchangeOrderText(rawText) {
  const text = String(rawText || '');
  const upper = text.toUpperCase();

  // 1. Exchange detection
  let exchange = 'Bitget';
  if (upper.includes('BINANCE')) exchange = 'Binance';
  else if (upper.includes('BITGET')) exchange = 'Bitget';
  else if (upper.includes('OKX')) exchange = 'OKX';
  else if (upper.includes('GATE')) exchange = 'Gate.io';
  else if (upper.includes('BYBIT')) exchange = 'Bybit';
  else if (upper.includes('COINBASE')) exchange = 'Coinbase';

  // 2. Symbol pair detection (BTC/USDT, ETH-USDT, SOL_USDT, BTCUSDT)
  let symbol = '';
  const pairMatch = upper.match(
    /\b([A-Z0-9]{2,10})\s*[/\-_]\s*(USDT|USDC|USD|FDUSD)\b/
  );
  if (pairMatch) {
    symbol = pairMatch[1];
  } else {
    const compactPair = upper.match(/\b(BTC|ETH|SOL|BNB|XRP|TON|SUI|DOGE|ADA|AVAX|LINK|BGB|OKB|PEPE|ARB|OP|NEAR|TRX|DOT|LTC|APT|UNI|WLD)USDT\b/);
    if (compactPair) symbol = compactPair[1];
  }

  // 3. Side detection (Buy vs Sell)
  let side = 'buy';
  if (/\b(SELL|SHORT|BÁN|BAN)\b/i.test(text) && !/\b(BUY|MUA)\b/i.test(text.split(/\n/)[0] || '')) {
    side = 'sell';
  }
  if (/\b(LIMIT\s+SELL|MARKET\s+SELL|BÁN\s+GIỚI\s+HẠN|BÁN\s+THỊ\s+TRƯỜNG)\b/i.test(text)) {
    side = 'sell';
  } else if (/\b(LIMIT\s+BUY|MARKET\s+BUY|MUA\s+GIỚI\s+HẠN|MUA\s+THỊ\s+TRƯỜNG)\b/i.test(text)) {
    side = 'buy';
  }

  // 4. Price detection
  let priceUsdt = null;
  const priceRegex =
    /(?:avg\.?\s*price|average\s*price|filled\s*price|deal\s*price|exec\.?\s*price|order\s*price|price|giá\s*trung\s*bình|giá\s*khớp|giá\s*tb|giá\s*đặt|giá)[^0-9\n]{0,18}([0-9][0-9.,]*)/i;
  const pm = text.match(priceRegex);
  if (pm) priceUsdt = parseLocaleNumber(pm[1]);

  // 5. Quantity detection
  let quantity = null;
  const qtyRegex =
    /(?:filled\s*qty|filled\s*amount|executed|filled|quantity|qty|amount|đã\s*khớp|khối\s*lượng|số\s*lượng)[^0-9\n]{0,18}([0-9][0-9.,]*)/i;
  const qm = text.match(qtyRegex);
  if (qm) quantity = parseLocaleNumber(qm[1]);

  // 6. Total USDT detection
  let totalUsdt = null;
  const totalRegex =
    /(?:total|order\s*value|turnover|deal\s*amount|thành\s*tiền|tổng\s*giá\s*trị|tổng)[^0-9\n]{0,18}([0-9][0-9.,]*)/i;
  const tm = text.match(totalRegex);
  if (tm) totalUsdt = parseLocaleNumber(tm[1]);

  // 7. Fee detection
  let feeUsdt = 0;
  const feeRegex = /(?:fee|phí\s*giao\s*dịch|phí)[^0-9\n]{0,14}([0-9][0-9.,]*)/i;
  const fm = text.match(feeRegex);
  if (fm) feeUsdt = parseLocaleNumber(fm[1]) || 0;

  // Auto-reconcile missing value if 2 of 3 are available
  if (!quantity && totalUsdt && priceUsdt) {
    quantity = Number((totalUsdt / priceUsdt).toFixed(6));
  } else if (!priceUsdt && totalUsdt && quantity) {
    priceUsdt = Number((totalUsdt / quantity).toFixed(4));
  } else if (!totalUsdt && quantity && priceUsdt) {
    totalUsdt = Number((quantity * priceUsdt).toFixed(4));
  }

  // 8. Date & time detection (YYYY-MM-DD HH:mm or DD/MM/YYYY HH:mm)
  let date = '';
  let time = '';
  const isoDt = text.match(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})(?:\s+(\d{1,2}):(\d{2}))?/);
  if (isoDt) {
    date = `${isoDt[1]}-${pad2(isoDt[2])}-${pad2(isoDt[3])}`;
    if (isoDt[4]) time = `${pad2(isoDt[4])}:${isoDt[5]}`;
  } else {
    const vnDt = text.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](20\d{2})(?:\s+(\d{1,2}):(\d{2}))?/);
    if (vnDt) {
      date = `${vnDt[3]}-${pad2(vnDt[2])}-${pad2(vnDt[1])}`;
      if (vnDt[4]) time = `${pad2(vnDt[4])}:${vnDt[5]}`;
    }
  }

  return {
    exchange,
    symbol: symbol || '',
    side,
    priceUsdt: priceUsdt || '',
    quantity: quantity || '',
    totalUsdt: totalUsdt || '',
    feeUsdt: feeUsdt || 0,
    date: date || todayLocalISO(),
    time: time || '12:00',
  };
}
