export const TOP_5_CEX_NAMES = ['Binance', 'OKX', 'Bitget', 'Gate.io', 'Coinbase'];

export const POPULAR_COINS = [
  { symbol: 'USDT', name: 'Tether USD', color: '#26A17B' },
  { symbol: 'BTC', name: 'Bitcoin', color: '#F7931A' },
  { symbol: 'ETH', name: 'Ethereum', color: '#627EEA' },
  { symbol: 'SOL', name: 'Solana', color: '#9945FF' },
  { symbol: 'BNB', name: 'BNB', color: '#F0B90B' },
  { symbol: 'XRP', name: 'XRP', color: '#2E86AB' },
  { symbol: 'TON', name: 'Toncoin', color: '#0098EA' },
  { symbol: 'SUI', name: 'Sui', color: '#4DA2FF' },
  { symbol: 'DOGE', name: 'Dogecoin', color: '#C2A633' },
  { symbol: 'ADA', name: 'Cardano', color: '#2A71D0' },
  { symbol: 'AVAX', name: 'Avalanche', color: '#E84142' },
  { symbol: 'LINK', name: 'Chainlink', color: '#375BD2' },
  { symbol: 'BGB', name: 'Bitget Token', color: '#00C6B2' },
  { symbol: 'OKB', name: 'OKB', color: '#4E5D6C' },
  { symbol: 'PEPE', name: 'Pepe', color: '#4C9A2A' },
  { symbol: 'ARB', name: 'Arbitrum', color: '#28A0F0' },
  { symbol: 'OP', name: 'Optimism', color: '#FF0420' },
  { symbol: 'NEAR', name: 'NEAR Protocol', color: '#00C08B' },
  { symbol: 'TRX', name: 'TRON', color: '#EB0029' },
  { symbol: 'DOT', name: 'Polkadot', color: '#E6007A' },
  { symbol: 'LTC', name: 'Litecoin', color: '#345D9D' },
  { symbol: 'APT', name: 'Aptos', color: '#1F9E89' },
  { symbol: 'UNI', name: 'Uniswap', color: '#FF007A' },
  { symbol: 'WLD', name: 'Worldcoin', color: '#6C5CE7' },
  { symbol: 'USDC', name: 'USD Coin', color: '#2775CA' },
];

const FALLBACK_COLORS = [
  '#D97706',
  '#2563EB',
  '#7C3AED',
  '#059669',
  '#DB2777',
  '#0891B2',
  '#DC2626',
  '#4F46E5',
];

export function getCoinMeta(symbol) {
  const sym = String(symbol || '').trim().toUpperCase();
  const found = POPULAR_COINS.find((c) => c.symbol === sym);
  if (found) return found;
  let hash = 0;
  for (let i = 0; i < sym.length; i += 1) {
    hash = (hash * 31 + sym.charCodeAt(i)) % FALLBACK_COLORS.length;
  }
  return {
    symbol: sym,
    name: sym,
    color: FALLBACK_COLORS[Math.abs(hash) % FALLBACK_COLORS.length],
  };
}

async function fetchJsonWithTimeout(url, timeoutMs = 5500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchBinanceTicker(sym) {
  const data = await fetchJsonWithTimeout(
    `https://data-api.binance.vision/api/v3/ticker/24hr?symbol=${encodeURIComponent(sym)}USDT`
  );
  const price = Number(data?.lastPrice);
  if (!Number.isFinite(price) || price <= 0) return null;
  return {
    exchange: 'Binance',
    price,
    change24h: Number(data.priceChangePercent) || 0,
    high24h: Number(data.highPrice) || price,
    low24h: Number(data.lowPrice) || price,
  };
}

async function fetchOkxTicker(sym) {
  const json = await fetchJsonWithTimeout(
    `https://www.okx.com/api/v5/market/ticker?instId=${encodeURIComponent(sym)}-USDT`
  );
  const row = json?.data?.[0];
  const price = Number(row?.last);
  if (!Number.isFinite(price) || price <= 0) return null;
  const open24h = Number(row?.open24h) || price;
  const change24h = open24h > 0 ? ((price - open24h) / open24h) * 100 : 0;
  return {
    exchange: 'OKX',
    price,
    change24h,
    high24h: Number(row?.high24h) || price,
    low24h: Number(row?.low24h) || price,
  };
}

async function fetchBitgetTicker(sym) {
  const json = await fetchJsonWithTimeout(
    `https://api.bitget.com/api/v2/spot/market/tickers?symbol=${encodeURIComponent(sym)}USDT`
  );
  const row = json?.data?.[0];
  const price = Number(row?.lastPr);
  if (!Number.isFinite(price) || price <= 0) return null;
  const open = Number(row?.open) || price;
  const change24h = open > 0 ? ((price - open) / open) * 100 : 0;
  return {
    exchange: 'Bitget',
    price,
    change24h,
    high24h: Number(row?.high24h) || price,
    low24h: Number(row?.low24h) || price,
  };
}

async function fetchGateTicker(sym) {
  const json = await fetchJsonWithTimeout(
    `https://api.gateio.ws/api/v4/spot/tickers?currency_pair=${encodeURIComponent(sym)}_USDT`
  );
  const row = Array.isArray(json) ? json[0] : null;
  const price = Number(row?.last);
  if (!Number.isFinite(price) || price <= 0) return null;
  return {
    exchange: 'Gate.io',
    price,
    change24h: Number(row?.change_percentage) || 0,
    high24h: Number(row?.high_24h) || price,
    low24h: Number(row?.low_24h) || price,
  };
}

async function fetchCoinbaseOrKrakenTicker(sym) {
  // Primary 5th CEX: Coinbase v2 Spot API (CORS: *, fast worldwide)
  const cb = await fetchJsonWithTimeout(
    `https://api.coinbase.com/v2/prices/${encodeURIComponent(sym)}-USD/spot`
  );
  const cbPrice = Number(cb?.data?.amount);
  if (Number.isFinite(cbPrice) && cbPrice > 0) {
    return {
      exchange: 'Coinbase',
      price: cbPrice,
      change24h: null,
      high24h: cbPrice,
      low24h: cbPrice,
    };
  }
  // Fallback 5th CEX #1: Kraken (CORS-enabled)
  const kSym = sym === 'BTC' ? 'XBT' : sym;
  const kr = await fetchJsonWithTimeout(
    `https://api.kraken.com/0/public/Ticker?pair=${encodeURIComponent(kSym)}USDT`
  );
  const firstKey = kr?.result ? Object.keys(kr.result)[0] : null;
  const kRow = firstKey ? kr.result[firstKey] : null;
  const kPrice = Number(kRow?.c?.[0]);
  if (Number.isFinite(kPrice) && kPrice > 0) {
    const kOpen = Number(kRow?.o) || kPrice;
    return {
      exchange: 'Kraken',
      price: kPrice,
      change24h: kOpen > 0 ? ((kPrice - kOpen) / kOpen) * 100 : null,
      high24h: Number(kRow?.h?.[1]) || kPrice,
      low24h: Number(kRow?.l?.[1]) || kPrice,
    };
  }
  // Fallback 5th CEX #2: HTX (covers coins like BNB / BGB / PEPE not listed on Coinbase/Kraken)
  const htx = await fetchJsonWithTimeout(
    `https://api.huobi.pro/market/detail/merged?symbol=${encodeURIComponent(sym.toLowerCase())}usdt`
  );
  const hPrice = Number(htx?.tick?.close);
  if (Number.isFinite(hPrice) && hPrice > 0) {
    const hOpen = Number(htx?.tick?.open) || hPrice;
    return {
      exchange: 'HTX',
      price: hPrice,
      change24h: hOpen > 0 ? ((hPrice - hOpen) / hOpen) * 100 : null,
      high24h: Number(htx?.tick?.high) || hPrice,
      low24h: Number(htx?.tick?.low) || hPrice,
    };
  }
  return null;
}

/**
 * Fetches live spot price across the Top 5 global CEXs (Binance, OKX, Bitget, Gate.io, Coinbase/Kraken)
 * and returns the true live average price in USDT + individual per-exchange quotes.
 */
export async function fetchCoin5CexTicker(symbol) {
  const sym = String(symbol || '').trim().toUpperCase();
  if (!sym) return null;

  if (sym === 'USDT') {
    return {
      symbol: 'USDT',
      avgPriceUsdt: 1,
      avgChange24h: 0,
      high24h: 1,
      low24h: 1,
      sources: TOP_5_CEX_NAMES.map((ex) => ({ exchange: ex, price: 1, change24h: 0 })),
      fetchedAt: new Date().toISOString(),
    };
  }

  const results = await Promise.all([
    fetchBinanceTicker(sym),
    fetchOkxTicker(sym),
    fetchBitgetTicker(sym),
    fetchGateTicker(sym),
    fetchCoinbaseOrKrakenTicker(sym),
  ]);

  const valid = results.filter((r) => r && Number.isFinite(r.price) && r.price > 0);
  if (valid.length === 0) return null;

  const avgPriceUsdt = valid.reduce((s, r) => s + r.price, 0) / valid.length;
  const validChanges = valid.filter((r) => typeof r.change24h === 'number' && Number.isFinite(r.change24h));
  const avgChange24h =
    validChanges.length > 0
      ? validChanges.reduce((s, r) => s + r.change24h, 0) / validChanges.length
      : 0;
  const high24h = Math.max(...valid.map((r) => r.high24h || r.price));
  const low24h = Math.min(...valid.map((r) => r.low24h || r.price));

  return {
    symbol: sym,
    avgPriceUsdt,
    avgChange24h: Number(avgChange24h.toFixed(2)),
    high24h,
    low24h,
    sources: valid.map((r) => ({
      exchange: r.exchange,
      price: r.price,
      change24h: r.change24h !== null ? Number(r.change24h.toFixed(2)) : null,
    })),
    fetchedAt: new Date().toISOString(),
  };
}

export async function fetchPortfolio5CexPrices(symbols = []) {
  const unique = Array.from(
    new Set(symbols.map((s) => String(s || '').trim().toUpperCase()).filter(Boolean))
  );
  const settled = await Promise.all(unique.map((sym) => fetchCoin5CexTicker(sym)));
  const map = {};
  for (const item of settled) {
    if (item) {
      map[item.symbol] = item;
    }
  }
  return map;
}

/**
 * Fetches live USDT -> VND exchange rate averaged across Bitget Spot USDTVND, Coinbase, CoinGecko, and FX market.
 */
export async function fetchUsdtVndRate() {
  const [bitget, coinbase, coingecko, fx] = await Promise.all([
    fetchJsonWithTimeout('https://api.bitget.com/api/v2/spot/market/tickers?symbol=USDTVND').then(
      (j) => {
        const v = Number(j?.data?.[0]?.lastPr);
        return Number.isFinite(v) && v > 15000 && v < 40000
          ? { name: 'Bitget USDTVND', rate: Math.round(v) }
          : null;
      }
    ),
    fetchJsonWithTimeout('https://api.coinbase.com/v2/exchange-rates?currency=USDT').then((j) => {
      const v = Number(j?.data?.rates?.VND);
      return Number.isFinite(v) && v > 15000 && v < 40000
        ? { name: 'Coinbase USDT/VND', rate: Math.round(v) }
        : null;
    }),
    fetchJsonWithTimeout(
      'https://api.coingecko.com/api/v3/simple/price?ids=tether&vs_currencies=vnd'
    ).then((j) => {
      const v = Number(j?.tether?.vnd);
      return Number.isFinite(v) && v > 15000 && v < 40000
        ? { name: 'CoinGecko USDT/VND', rate: Math.round(v) }
        : null;
    }),
    fetchJsonWithTimeout('https://open.er-api.com/v6/latest/USD').then((j) => {
      const v = Number(j?.rates?.VND);
      return Number.isFinite(v) && v > 15000 && v < 40000
        ? { name: 'Thị trường USD/VND', rate: Math.round(v) }
        : null;
    }),
  ]);

  const sources = [bitget, coinbase, coingecko, fx].filter(Boolean);
  if (sources.length === 0) {
    return {
      avgRate: 26100,
      sources: [],
      fetchedAt: new Date().toISOString(),
    };
  }

  const avgRate = Math.round(sources.reduce((s, r) => s + r.rate, 0) / sources.length);
  return {
    avgRate,
    sources,
    fetchedAt: new Date().toISOString(),
  };
}

function formatCandleTimeLabel(ms, interval) {
  const dt = new Date(ms);
  const pad = (n) => String(n).padStart(2, '0');
  const dd = pad(dt.getDate());
  const mm = pad(dt.getMonth() + 1);
  const hh = pad(dt.getHours());
  const mi = pad(dt.getMinutes());
  if (interval === '1d' || interval === '1w') {
    return `${dd}/${mm}`;
  }
  return `${dd}/${mm} ${hh}:${mi}`;
}

function toLocalDateISO(ms) {
  const dt = new Date(ms);
  const pad = (n) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
}

/**
 * Fetches live OHLCV candlestick klines from Binance Vision -> Bitget -> OKX fallback.
 * Supported intervals: '15m' | '1h' | '4h' | '1d' | '1w'
 */
export async function fetchCoinLiveKlines(symbol, interval = '1h', limit = 48) {
  const sym = String(symbol || '').trim().toUpperCase();
  if (!sym) return [];

  if (sym === 'USDT') {
    const stepMs =
      interval === '15m'
        ? 900000
        : interval === '1h'
        ? 3600000
        : interval === '4h'
        ? 14400000
        : interval === '1w'
        ? 604800000
        : 86400000;
    const now = Date.now();
    const out = [];
    for (let i = limit - 1; i >= 0; i -= 1) {
      const t = now - i * stepMs;
      out.push({
        time: t,
        dateISO: toLocalDateISO(t),
        label: formatCandleTimeLabel(t, interval),
        open: 1,
        high: 1,
        low: 1,
        close: 1,
        volume: 0,
      });
    }
    return out;
  }

  // 1. Binance Vision (CORS: *)
  const bn = await fetchJsonWithTimeout(
    `https://data-api.binance.vision/api/v3/klines?symbol=${encodeURIComponent(
      sym
    )}USDT&interval=${encodeURIComponent(interval)}&limit=${limit}`
  );
  if (Array.isArray(bn) && bn.length > 0) {
    return bn.map((row) => {
      const t = Number(row[0]);
      return {
        time: t,
        dateISO: toLocalDateISO(t),
        label: formatCandleTimeLabel(t, interval),
        open: Number(row[1]),
        high: Number(row[2]),
        low: Number(row[3]),
        close: Number(row[4]),
        volume: Number(row[5]) || 0,
      };
    });
  }

  // 2. Bitget fallback (CORS: *)
  const bgMap = { '15m': '15min', '1h': '1h', '4h': '4h', '1d': '1day', '1w': '1week' };
  const bg = await fetchJsonWithTimeout(
    `https://api.bitget.com/api/v2/spot/market/candles?symbol=${encodeURIComponent(
      sym
    )}USDT&granularity=${bgMap[interval] || '1h'}&limit=${limit}`
  );
  if (Array.isArray(bg?.data) && bg.data.length > 0) {
    return bg.data.map((row) => {
      const t = Number(row[0]);
      return {
        time: t,
        dateISO: toLocalDateISO(t),
        label: formatCandleTimeLabel(t, interval),
        open: Number(row[1]),
        high: Number(row[2]),
        low: Number(row[3]),
        close: Number(row[4]),
        volume: Number(row[5]) || 0,
      };
    });
  }

  // 3. OKX fallback
  const okxMap = { '15m': '15m', '1h': '1H', '4h': '4H', '1d': '1D', '1w': '1W' };
  const okx = await fetchJsonWithTimeout(
    `https://www.okx.com/api/v5/market/candles?instId=${encodeURIComponent(
      sym
    )}-USDT&bar=${okxMap[interval] || '1H'}&limit=${limit}`
  );
  if (Array.isArray(okx?.data) && okx.data.length > 0) {
    return [...okx.data].reverse().map((row) => {
      const t = Number(row[0]);
      return {
        time: t,
        dateISO: toLocalDateISO(t),
        label: formatCandleTimeLabel(t, interval),
        open: Number(row[1]),
        high: Number(row[2]),
        low: Number(row[3]),
        close: Number(row[4]),
        volume: Number(row[5]) || 0,
      };
    });
  }

  return [];
}

export function formatUsdt(amount, { masked = false, compact = false, showSign = false } = {}) {
  if (masked) return '•••••• USDT';
  const num = Number(amount) || 0;
  const sign = showSign && num > 0 ? '+' : num < 0 ? '-' : '';
  const abs = Math.abs(num);

  if (compact && abs >= 1_000_000) {
    return `${sign}${(abs / 1_000_000).toFixed(2)}M`;
  }
  if (compact && abs >= 10_000) {
    return `${sign}${(abs / 1_000).toFixed(2)}k`;
  }
  let decimals = 2;
  if (abs > 0 && abs < 0.01) decimals = 6;
  else if (abs > 0 && abs < 1) decimals = 4;
  else if (abs >= 1000) decimals = 2;

  return `${sign}${abs.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function formatCoinQty(qty, { masked = false } = {}) {
  if (masked) return '••••';
  const num = Number(qty) || 0;
  const abs = Math.abs(num);
  if (abs === 0) return '0';
  let maxFrac = 4;
  if (abs < 0.01) maxFrac = 6;
  else if (abs >= 1000) maxFrac = 2;
  return num.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxFrac,
  });
}
