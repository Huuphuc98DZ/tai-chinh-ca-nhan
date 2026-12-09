import { useEffect, useMemo, useState } from 'react';
import {
  buildCryptoPortfolioHistory,
  ensureCryptoPortfolio,
} from '../core/cryptoEngine.js';
import {
  POPULAR_COINS,
  fetchCoinLiveKlines,
  formatCoinQty,
  formatUsdt,
} from '../core/cryptoMarket.js';
import { formatVND } from '../core/quickParser.js';
import CryptoMarketChart from './CryptoMarketChart.jsx';
import CryptoTradeModal from './CryptoTradeModal.jsx';
import { IconChart, IconPlus, IconSync, IconTrash } from './Icons.jsx';

export default function CryptoPortfolioView({
  state,
  cryptoMetrics,
  liveCryptoPrices = {},
  liveUsdtVndInfo = { avgRate: 26100, sources: [] },
  dailyKlinesBySymbol = {},
  refreshingPrices = false,
  lastPriceUpdatedAt = '',
  masked = false,
  selectedCoin = '',
  onSelectCoin,
  onRefreshMarketPrices,
  onSetDisplayOptions,
  onAddCoin,
  onRemoveCoin,
  onSetCoinOpening,
  onUpsertTrade,
  onDeleteTrade,
}) {
  const cp = ensureCryptoPortfolio(state);
  const currency = cp.displayCurrency || 'USDT';
  const usdtVndRate = cryptoMetrics.usdtVndRate || 26100;

  // Portfolio Equity Chart controls
  const [portfolioChartType, setPortfolioChartType] = useState('candle');
  const [portfolioTf, setPortfolioTf] = useState('1D');

  // Selected Coin Live CEX Terminal
  const [localSelectedSymbol, setLocalSelectedSymbol] = useState(
    () => cp.coins.find((c) => c.symbol !== 'USDT')?.symbol || 'BTC'
  );
  const selectedSymbol = selectedCoin || localSelectedSymbol;
  const setSelectedSymbol = (sym) => {
    setLocalSelectedSymbol(sym);
    onSelectCoin?.(sym);
  };
  const [coinChartType, setCoinChartType] = useState('candle');
  const [coinTf, setCoinTf] = useState('1h');
  const [coinKlines, setCoinKlines] = useState([]);
  const [loadingKlines, setLoadingKlines] = useState(false);

  // Trade History filters
  const [tradeCoinFilter, setTradeCoinFilter] = useState('ALL');
  const [tradeSideFilter, setTradeSideFilter] = useState('ALL');

  // Modals & Popovers
  const [tradeModal, setTradeModal] = useState(null); // { symbol, side, editingTrade }
  const [showAddCoinModal, setShowAddCoinModal] = useState(false);
  const [addSymbol, setAddSymbol] = useState('');
  const [addOpenQty, setAddOpenQty] = useState('');
  const [addOpenCost, setAddOpenCost] = useState('');

  const [openingCoinTarget, setOpeningCoinTarget] = useState(null);
  const [openQtyInput, setOpenQtyInput] = useState('');
  const [openCostInput, setOpenCostInput] = useState('');

  const [showRateEditor, setShowRateEditor] = useState(false);
  const [customRateInput, setCustomRateInput] = useState(
    cp.customUsdtVndRate > 0 ? String(cp.customUsdtVndRate) : ''
  );
  const [lightboxImg, setLightboxImg] = useState('');
  const [expandedCexCoin, setExpandedCexCoin] = useState('');

  const activeCoinObj = useMemo(() => {
    return (
      cryptoMetrics.coins.find((c) => c.symbol === selectedSymbol) ||
      cryptoMetrics.coins[0] ||
      null
    );
  }, [cryptoMetrics.coins, selectedSymbol]);

  const effectiveSelectedSym = activeCoinObj?.symbol || 'BTC';

  // Fetch live real-time CEX klines for the selected coin whenever coin or timeframe changes + refresh every 20s
  useEffect(() => {
    if (!effectiveSelectedSym) return undefined;
    let cancelled = false;

    const loadKlines = async (showSpinner = false) => {
      if (showSpinner) setLoadingKlines(true);
      const bars = await fetchCoinLiveKlines(effectiveSelectedSym, coinTf, 48);
      if (!cancelled) {
        setCoinKlines(bars);
        setLoadingKlines(false);
      }
    };

    loadKlines(true);
    const interval = setInterval(() => loadKlines(false), 20000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [effectiveSelectedSym, coinTf]);

  // Historical Equity Curve of entire Crypto Portfolio (immediately reflects add/edit/delete of past trades!)
  const portfolioHistory = useMemo(
    () =>
      buildCryptoPortfolioHistory(
        cp,
        dailyKlinesBySymbol,
        liveCryptoPrices,
        currency,
        liveUsdtVndInfo.avgRate,
        portfolioTf
      ),
    [cp, dailyKlinesBySymbol, liveCryptoPrices, currency, liveUsdtVndInfo.avgRate, portfolioTf]
  );

  // Selected coin's own trade markers for plotting B/S badges directly on the CEX chart
  const selectedCoinMarkers = useMemo(
    () =>
      (cp.trades || [])
        .filter((t) => t.symbol === effectiveSelectedSym)
        .map((t) => ({
          dateISO: t.date,
          side: t.side,
          priceUsdt: t.priceUsdt,
          quantity: t.quantity,
        })),
    [cp.trades, effectiveSelectedSym]
  );

  const filteredTrades = useMemo(() => {
    return (cp.trades || []).filter((t) => {
      if (tradeCoinFilter !== 'ALL' && t.symbol !== tradeCoinFilter) return false;
      if (tradeSideFilter !== 'ALL' && t.side !== tradeSideFilter) return false;
      return true;
    });
  }, [cp.trades, tradeCoinFilter, tradeSideFilter]);

  function handleAddCoinSubmit(e) {
    e.preventDefault();
    const sym = addSymbol.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!sym) return;
    onAddCoin({
      symbol: sym,
      openingQty: Number(addOpenQty) || 0,
      openingAvgCostUsdt: Number(addOpenCost) || 0,
    });
    setSelectedSymbol(sym);
    setAddSymbol('');
    setAddOpenQty('');
    setAddOpenCost('');
    setShowAddCoinModal(false);
  }

  function handleSaveCoinOpening(e) {
    e.preventDefault();
    if (!openingCoinTarget) return;
    onSetCoinOpening({
      symbol: openingCoinTarget.symbol,
      openingQty: Number(openQtyInput) || 0,
      openingAvgCostUsdt:
        openingCoinTarget.symbol === 'USDT' ? 1 : Number(openCostInput) || 0,
    });
    setOpeningCoinTarget(null);
  }

  function handleSaveCustomRate(e) {
    e.preventDefault();
    const val = Math.round(Number(customRateInput) || 0);
    onSetDisplayOptions({ customUsdtVndRate: val >= 15000 ? val : 0 });
    setShowRateEditor(false);
  }

  const heroPrimary =
    currency === 'VND'
      ? formatVND(cryptoMetrics.totalValueVnd, { masked })
      : `${formatUsdt(cryptoMetrics.totalValueUsdt, { masked })}${masked ? '' : ' USDT'}`;
  const heroSecondary =
    currency === 'VND'
      ? `≈ ${formatUsdt(cryptoMetrics.totalValueUsdt, { masked })}${masked ? '' : ' USDT'}`
      : `≈ ${formatVND(cryptoMetrics.totalValueVnd, { masked })}`;

  const unrealizedDisplay =
    currency === 'VND'
      ? formatVND(cryptoMetrics.totalUnrealizedPnlVnd, { masked, showSign: true })
      : `${formatUsdt(cryptoMetrics.totalUnrealizedPnlUsdt, { masked, showSign: true })}${masked ? '' : ' USDT'}`;
  const realizedDisplay =
    currency === 'VND'
      ? formatVND(cryptoMetrics.totalRealizedPnlVnd, { masked, showSign: true })
      : `${formatUsdt(cryptoMetrics.totalRealizedPnlUsdt, { masked, showSign: true })}${masked ? '' : ' USDT'}`;
  const costDisplay =
    currency === 'VND'
      ? formatVND(cryptoMetrics.totalCostVnd, { masked })
      : `${formatUsdt(cryptoMetrics.totalCostUsdt, { masked })}${masked ? '' : ' USDT'}`;

  const activeLiveTicker = liveCryptoPrices[effectiveSelectedSym];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
      {/* 1. BITGET / BINANCE STYLE CRYPTO PORTFOLIO HERO */}
      <section className="hero-panel cex-hero-panel" aria-label="Tổng quan tài sản Crypto">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
            <span className="hero-eyebrow">TỔNG TÀI SẢN CRYPTO (GIÁ TB 5 SÀN CEX LỚN NHẤT)</span>
            <div className="cex-currency-switch" role="group" aria-label="Chọn đơn vị hiển thị Crypto">
              <button
                type="button"
                id="crypto-curr-usdt"
                className={currency === 'USDT' ? 'active' : ''}
                onClick={() => onSetDisplayOptions({ displayCurrency: 'USDT' })}
              >
                USDT
              </button>
              <button
                type="button"
                id="crypto-curr-vnd"
                className={currency === 'VND' ? 'active' : ''}
                onClick={() => onSetDisplayOptions({ displayCurrency: 'VND' })}
              >
                VND
              </button>
            </div>
          </div>

          <div className="hero-networth money-num" id="crypto-hero-total">
            {heroPrimary}
          </div>
          <div style={{ fontSize: '0.86rem', color: 'var(--text-hero-muted)', marginTop: 3 }} className="money-num">
            {heroSecondary} • 1 USDT ={' '}
            <strong>{Math.round(usdtVndRate).toLocaleString('vi-VN')} ₫</strong>{' '}
            {cryptoMetrics.isCustomRate ? '(Tỷ giá P2P tự nhập)' : '(TB CEX & Thị trường)'}
          </div>

          <div style={{ display: 'flex', gap: '0.45rem', marginTop: '0.85rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              id="crypto-add-trade-btn"
              className="btn btn-sm hero-action-btn primary-hero-btn"
              onClick={() =>
                setTradeModal({ symbol: effectiveSelectedSym, side: 'buy', editingTrade: null })
              }
            >
              <IconPlus size={14} /> Ghi Lệnh / Quét Ảnh Sàn
            </button>
            <button
              type="button"
              id="crypto-add-coin-btn"
              className="btn btn-sm hero-action-btn"
              onClick={() => setShowAddCoinModal(true)}
            >
              + Thêm Coin
            </button>
            <button
              type="button"
              id="crypto-refresh-prices-btn"
              className="btn btn-sm hero-action-btn"
              disabled={refreshingPrices}
              onClick={onRefreshMarketPrices}
            >
              <IconSync size={14} /> {refreshingPrices ? 'Đang lấy giá 5 sàn...' : 'Cập nhật giá 5 sàn'}
            </button>
            <button
              type="button"
              id="crypto-rate-config-btn"
              className="btn btn-sm hero-action-btn"
              onClick={() => setShowRateEditor((v) => !v)}
            >
              Tỷ giá USDT/VND
            </button>
          </div>
        </div>

        <div className="hero-breakdown">
          <div>
            <div className="hero-stat-label">Tổng Vốn Gốc Đang Giữ</div>
            <div className="hero-stat-val money-num">{costDisplay}</div>
          </div>
          <div>
            <div className="hero-stat-label">Lãi / Lỗ Tạm Tính (Unrealized)</div>
            <div className="hero-stat-val money-num">
              {unrealizedDisplay}{' '}
              {!masked && (
                <span style={{ fontSize: '0.75rem', opacity: 0.9 }}>
                  ({cryptoMetrics.totalPnlPct >= 0 ? '+' : ''}
                  {cryptoMetrics.totalPnlPct}%)
                </span>
              )}
            </div>
          </div>
          <div>
            <div className="hero-stat-label">Lãi / Lỗ Đã Chốt (Realized)</div>
            <div className="hero-stat-val money-num">{realizedDisplay}</div>
          </div>
          <div>
            <div className="hero-stat-label">Nguồn Giá Trực Tiếp (5 CEX)</div>
            <div style={{ fontSize: '0.78rem', fontWeight: 600, marginTop: 3 }}>
              Binance • OKX • Bitget • Gate • Coinbase
            </div>
            {lastPriceUpdatedAt && (
              <div style={{ fontSize: '0.71rem', color: 'var(--text-hero-muted)' }}>
                Đồng bộ giá lúc {lastPriceUpdatedAt}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Optional Expandable USDT/VND Multi-Source Rate Breakdown & Manual P2P Override */}
      {showRateEditor && (
        <section className="panel" aria-label="Cấu hình tỷ giá USDT sang VND">
          <div className="panel-header" style={{ marginBottom: '0.65rem' }}>
            <div>
              <h2 className="panel-title">Tỷ Giá Quy Đổi USDT → VND (Trung Bình Sàn &amp; Thị Trường)</h2>
              <p className="panel-subtitle">
                Tự động lấy trung bình trực tiếp từ Bitget USDTVND, Coinbase, CoinGecko và tỷ giá thị trường
              </p>
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowRateEditor(false)}>
              Đóng
            </button>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.75rem' }}>
            {(liveUsdtVndInfo.sources || []).map((src) => (
              <span key={src.name} className="badge badge-neutral money-num">
                {src.name}: {src.rate.toLocaleString('vi-VN')} ₫
              </span>
            ))}
            <span className="badge badge-terracotta money-num">
              Trung bình tự động: {Math.round(liveUsdtVndInfo.avgRate || 26100).toLocaleString('vi-VN')} ₫
            </span>
          </div>
          <form onSubmit={handleSaveCustomRate} style={{ display: 'flex', gap: '0.55rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <input
              type="number"
              className="input money-num"
              style={{ width: 220 }}
              placeholder="Để trống = tự động, hoặc nhập P2P (vd: 26450)"
              value={customRateInput}
              onChange={(e) => setCustomRateInput(e.target.value)}
            />
            <button type="submit" className="btn btn-primary btn-sm">
              Áp dụng tỷ giá
            </button>
            {cryptoMetrics.isCustomRate && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setCustomRateInput('');
                  onSetDisplayOptions({ customUsdtVndRate: 0 });
                }}
              >
                Dùng lại TB tự động
              </button>
            )}
          </form>
        </section>
      )}

      {/* 2. COIN HOLDINGS LIST + LIVE SELECTED COIN CEX TERMINAL (Side-by-side on wide screens / stacked cleanly) */}
      <div className="cex-split-grid">
        {/* Left: Bitget / Binance Style Coin Holdings List */}
        <section className="panel" aria-label="Danh sách coin đang nắm giữ">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Danh Mục Coin ({cryptoMetrics.coins.length})</h2>
              <p className="panel-subtitle">
                Bấm vào từng Coin để xem biểu đồ CEX thời gian thực &amp; chi tiết 5 sàn
              </p>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setShowAddCoinModal(true)}
            >
              + Thêm Coin
            </button>
          </div>

          <div className="divide-list" id="crypto-holdings-list">
            {cryptoMetrics.coins.map((coin) => {
              const isSelected = coin.symbol === effectiveSelectedSym;
              const priceText =
                currency === 'VND'
                  ? formatVND(coin.livePriceVnd, { masked })
                  : `${formatUsdt(coin.livePriceUsdt, { masked })}${masked ? '' : ' $'}`;
              const valText =
                currency === 'VND'
                  ? formatVND(coin.valueVnd, { masked })
                  : `${formatUsdt(coin.valueUsdt, { masked })}${masked ? '' : ' USDT'}`;
              const pnlText =
                currency === 'VND'
                  ? formatVND(coin.unrealizedPnlVnd, { masked, showSign: true, compact: true })
                  : `${formatUsdt(coin.unrealizedPnlUsdt, { masked, showSign: true })}${masked ? '' : ' $'}`;

              return (
                <div
                  key={coin.symbol}
                  id={`crypto-coin-row-${coin.symbol}`}
                  className={`cex-coin-row ${isSelected ? 'selected' : ''}`}
                >
                  <div
                    className="cex-coin-main"
                    role="button"
                    tabIndex={0}
                    onClick={() => setSelectedSymbol(coin.symbol)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') setSelectedSymbol(coin.symbol);
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', minWidth: 0 }}>
                      <span
                        className="coin-ticker-badge money-num"
                        style={{ background: coin.color }}
                      >
                        {coin.symbol.slice(0, 4)}
                      </span>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                          <strong style={{ fontSize: '0.92rem' }}>{coin.symbol}</strong>
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>
                            {coin.name}
                          </span>
                          {coin.allocationPct > 0 && (
                            <span className="badge badge-neutral money-num">{coin.allocationPct}%</span>
                          )}
                        </div>
                        <div className="money-num" style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                          Nắm giữ: <strong>{formatCoinQty(coin.quantity, { masked })} {coin.symbol}</strong>
                          {coin.symbol !== 'USDT' && coin.avgCostUsdt > 0 && !masked && (
                            <span style={{ color: 'var(--text-tertiary)' }}>
                              {' '}• Vốn TB: {formatUsdt(coin.avgCostUsdt)}$
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div style={{ textAlign: 'right', flexShrink: 0 }}>
                      <div className="money-num" style={{ fontWeight: 700, fontSize: '0.9rem' }}>
                        {valText}
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: '0.4rem', marginTop: 2 }}>
                        <span className="money-num" style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                          {priceText}
                        </span>
                        {coin.symbol !== 'USDT' && (
                          <span
                            className={`badge money-num ${
                              coin.change24h >= 0 ? 'badge-in' : 'badge-out'
                            }`}
                          >
                            {coin.change24h >= 0 ? '+' : ''}
                            {coin.change24h}%
                          </span>
                        )}
                      </div>
                      {coin.symbol !== 'USDT' && coin.costBasisUsdt > 0 && (
                        <div
                          className={`money-num ${
                            coin.unrealizedPnlUsdt >= 0 ? 'text-in' : 'text-out'
                          }`}
                          style={{ fontSize: '0.72rem', fontWeight: 600, marginTop: 2 }}
                        >
                          PnL: {pnlText} ({coin.unrealizedPnlPct >= 0 ? '+' : ''}
                          {coin.unrealizedPnlPct}%)
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Quick Coin Actions Bar */}
                  <div className="cex-coin-actions">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setSelectedSymbol(coin.symbol)}
                    >
                      <IconChart size={13} /> Biểu đồ Live
                    </button>
                    <button
                      type="button"
                      id={`crypto-trade-btn-${coin.symbol}`}
                      className="btn btn-primary btn-sm"
                      onClick={() =>
                        setTradeModal({ symbol: coin.symbol, side: 'buy', editingTrade: null })
                      }
                    >
                      Mua / Bán
                    </button>
                    <button
                      type="button"
                      id={`crypto-opening-btn-${coin.symbol}`}
                      className="btn btn-ghost btn-sm"
                      onClick={() => {
                        setOpeningCoinTarget(coin);
                        setOpenQtyInput(coin.openingQty ? String(coin.openingQty) : '');
                        setOpenCostInput(
                          coin.openingAvgCostUsdt
                            ? String(coin.openingAvgCostUsdt)
                            : coin.livePriceUsdt
                            ? String(Number(coin.livePriceUsdt.toFixed(4)))
                            : ''
                        );
                      }}
                    >
                      Số dư có sẵn
                    </button>
                    {coin.sources?.length > 0 && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() =>
                          setExpandedCexCoin((prev) => (prev === coin.symbol ? '' : coin.symbol))
                        }
                      >
                        Giá {coin.sources.length} sàn ▾
                      </button>
                    )}
                    {coin.symbol !== 'USDT' && (
                      <button
                        type="button"
                        id={`crypto-remove-coin-${coin.symbol}`}
                        className="btn btn-ghost btn-sm text-out"
                        style={{ marginLeft: 'auto' }}
                        title={`Xóa ${coin.symbol} khỏi danh mục`}
                        onClick={() => onRemoveCoin(coin.symbol)}
                      >
                        <IconTrash size={13} /> Xóa
                      </button>
                    )}
                  </div>

                  {/* Expandable 5-CEX Individual Exchange Quote Strip */}
                  {expandedCexCoin === coin.symbol && coin.sources?.length > 0 && (
                    <div className="cex-sources-strip money-num">
                      {coin.sources.map((s) => (
                        <span key={s.exchange} className="cex-source-pill">
                          <strong>{s.exchange}:</strong>{' '}
                          {currency === 'VND'
                            ? formatVND(Math.round(s.price * usdtVndRate), { compact: true })
                            : `${formatUsdt(s.price)}$`}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Right: Selected Coin Real-Time CEX Terminal (like Binance / Bitget Spot Page) */}
        <section className="panel tv-chart-panel" aria-label="Biểu đồ giá thời gian thực của từng coin">
          {activeCoinObj && (
            <>
              <div className="cex-pair-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                  <span
                    className="coin-ticker-badge money-num"
                    style={{ background: activeCoinObj.color, width: 38, height: 38 }}
                  >
                    {activeCoinObj.symbol.slice(0, 4)}
                  </span>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                      <h2 className="panel-title money-num" id="cex-active-pair-title">
                        {activeCoinObj.symbol}/{currency}
                      </h2>
                      <span className="badge badge-terracotta">LIVE 5-CEX AVG</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.55rem', flexWrap: 'wrap', marginTop: 2 }}>
                      <span className="money-num" style={{ fontSize: '1.3rem', fontWeight: 700 }} id="cex-active-price">
                        {currency === 'VND'
                          ? formatVND(activeCoinObj.livePriceVnd, { masked })
                          : `${formatUsdt(activeCoinObj.livePriceUsdt, { masked })}${masked ? '' : ' USDT'}`}
                      </span>
                      {activeCoinObj.symbol !== 'USDT' && (
                        <span
                          className={`badge money-num ${
                            activeCoinObj.change24h >= 0 ? 'badge-in' : 'badge-out'
                          }`}
                        >
                          24h: {activeCoinObj.change24h >= 0 ? '+' : ''}
                          {activeCoinObj.change24h}%
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* User's Holding Position Box for this Coin */}
                <div className="cex-position-pill money-num">
                  <div>
                    <span style={{ color: 'var(--text-tertiary)' }}>Đang giữ: </span>
                    <strong id="cex-active-holding-qty">
                      {formatCoinQty(activeCoinObj.quantity, { masked })} {activeCoinObj.symbol}
                    </strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--text-tertiary)' }}>Giá trị: </span>
                    <strong className="text-accent">
                      {currency === 'VND'
                        ? formatVND(activeCoinObj.valueVnd, { masked })
                        : `${formatUsdt(activeCoinObj.valueUsdt, { masked })}${masked ? '' : ' $'}`}
                    </strong>
                  </div>
                </div>
              </div>

              {/* 5-CEX Live Quote Strip for Active Coin */}
              {activeLiveTicker?.sources?.length > 0 && (
                <div className="cex-sources-strip money-num" style={{ marginBottom: '0.75rem' }}>
                  <span style={{ fontWeight: 700, color: 'var(--text-secondary)' }}>
                    5 Sàn CEX ({activeLiveTicker.sources.length}):
                  </span>
                  {activeLiveTicker.sources.map((s) => (
                    <span key={s.exchange} className="cex-source-pill">
                      <strong>{s.exchange}</strong>:{' '}
                      {currency === 'VND'
                        ? formatVND(Math.round(s.price * usdtVndRate), { compact: true })
                        : formatUsdt(s.price)}
                    </span>
                  ))}
                </div>
              )}

              {/* Real-Time CEX Candlestick & Line Chart with User B/S Markers */}
              <CryptoMarketChart
                title={`Biểu đồ giá trực tiếp ${activeCoinObj.symbol}/${currency}`}
                subtitle="Nến CEX thời gian thực • Hiển thị mốc B (Mua) / S (Bán) từ lịch sử lệnh của bạn"
                currency={currency}
                usdtVndRate={usdtVndRate}
                candles={coinKlines}
                chartType={coinChartType}
                onChartTypeChange={setCoinChartType}
                timeframes={['15m', '1h', '4h', '1d', '1w']}
                activeTimeframe={coinTf}
                onTimeframeChange={setCoinTf}
                tradeMarkers={selectedCoinMarkers}
                masked={masked}
                loading={loadingKlines}
                priceMultiplier={currency === 'VND' ? usdtVndRate : 1}
              />
            </>
          )}
        </section>
      </div>

      {/* 3. OVERALL CRYPTO PORTFOLIO HISTORICAL EQUITY CHART (Updates immediately when editing/deleting past trades!) */}
      <section className="panel" aria-label="Biểu đồ lịch sử tổng tài sản Crypto">
        <CryptoMarketChart
          title={`Biểu Đồ Biến Động Tổng Danh Mục Crypto (${currency})`}
          subtitle="Tái tạo từ lịch sử lệnh Mua/Bán quá khứ + giá CEX theo ngày — sửa hoặc xóa lệnh cũ sẽ cập nhật biểu đồ ngay lập tức!"
          currency={currency}
          usdtVndRate={usdtVndRate}
          candles={portfolioHistory.candles}
          chartType={portfolioChartType}
          onChartTypeChange={setPortfolioChartType}
          timeframes={['1D', '1W', '1M']}
          activeTimeframe={portfolioTf}
          onTimeframeChange={setPortfolioTf}
          masked={masked}
          priceMultiplier={1}
        />
      </section>

      {/* 4. FULL ORDER HISTORY LEDGER (WITH SCREENSHOTS, EDIT & DELETE) */}
      <section className="panel" aria-label="Lịch sử lệnh mua bán Crypto">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">
              Lịch Sử Lệnh Mua / Bán Trên Sàn ({filteredTrades.length})
            </h2>
            <p className="panel-subtitle">
              Lưu kèm ảnh chụp lệnh • Bấm Sửa hoặc Xóa lệnh cũ để tự động tính lại số dư &amp; biểu đồ từ quá khứ
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
            <select
              aria-label="Lọc lệnh theo Coin"
              className="select"
              style={{ padding: '0.34rem 0.6rem', fontSize: '0.8rem' }}
              value={tradeCoinFilter}
              onChange={(e) => setTradeCoinFilter(e.target.value)}
            >
              <option value="ALL">Tất cả Coin</option>
              {cryptoMetrics.coins.map((c) => (
                <option key={c.symbol} value={c.symbol}>
                  {c.symbol}
                </option>
              ))}
            </select>
            <select
              aria-label="Lọc lệnh theo loại Mua/Bán"
              className="select"
              style={{ padding: '0.34rem 0.6rem', fontSize: '0.8rem' }}
              value={tradeSideFilter}
              onChange={(e) => setTradeSideFilter(e.target.value)}
            >
              <option value="ALL">Mua &amp; Bán</option>
              <option value="buy">Chỉ lệnh MUA</option>
              <option value="sell">Chỉ lệnh BÁN</option>
            </select>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() =>
                setTradeModal({ symbol: effectiveSelectedSym, side: 'buy', editingTrade: null })
              }
            >
              + Thêm Lệnh / Ảnh Sàn
            </button>
          </div>
        </div>

        {filteredTrades.length === 0 ? (
          <div className="empty-state">
            Chưa có lệnh mua/bán nào được ghi nhận. Bấm <strong>+ Ghi Lệnh / Quét Ảnh Sàn</strong> để tải ảnh chụp màn hình từ Bitget / Binance hoặc nhập nhanh lệnh!
          </div>
        ) : (
          <div className="divide-list" id="crypto-trades-list">
            {filteredTrades.map((t) => {
              const isBuy = t.side === 'buy';
              const totalVnd = Math.round((Number(t.totalUsdt) || 0) * usdtVndRate);
              return (
                <div className="list-row" key={t.id} style={{ flexWrap: 'wrap' }}>
                  <div className="row-main" style={{ minWidth: 220 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                      <span className={`badge ${isBuy ? 'badge-in' : 'badge-out'}`}>
                        {isBuy ? 'MUA' : 'BÁN'}
                      </span>
                      <strong className="money-num">{t.symbol}/USDT</strong>
                      <span className="badge badge-neutral">{t.exchange || 'CEX'}</span>
                      <span className="money-num" style={{ fontSize: '0.76rem', color: 'var(--text-tertiary)' }}>
                        {t.date} {t.time || ''}
                      </span>
                      {t.screenshotThumb && (
                        <button
                          type="button"
                          className="badge badge-terracotta"
                          style={{ border: 'none', cursor: 'pointer' }}
                          onClick={() => setLightboxImg(t.screenshotThumb)}
                        >
                          Xem ảnh lệnh
                        </button>
                      )}
                    </div>
                    <div className="row-meta money-num">
                      <span>
                        KL: <strong>{formatCoinQty(t.quantity, { masked })} {t.symbol}</strong>
                      </span>
                      <span>×</span>
                      <span>
                        Giá: <strong>{formatUsdt(t.priceUsdt, { masked })}$</strong>
                      </span>
                      {Number(t.feeUsdt) > 0 && <span>• Phí: {formatUsdt(t.feeUsdt)}$</span>}
                      {t.note && <span>• {t.note}</span>}
                    </div>
                  </div>

                  <div className="row-right" style={{ flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                    <div style={{ textAlign: 'right' }}>
                      <div
                        className={`money-num ${isBuy ? 'text-in' : 'text-out'}`}
                        style={{ fontWeight: 700, fontSize: '0.88rem' }}
                      >
                        {currency === 'VND'
                          ? formatVND(totalVnd, { masked })
                          : `${formatUsdt(t.totalUsdt, { masked })}${masked ? '' : ' USDT'}`}
                      </div>
                      <div className="money-num" style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)' }}>
                        {currency === 'VND'
                          ? `≈ ${formatUsdt(t.totalUsdt, { masked })} USDT`
                          : `≈ ${formatVND(totalVnd, { masked, compact: true })}`}
                      </div>
                    </div>

                    <button
                      type="button"
                      id={`edit-trade-${t.id}`}
                      className="btn btn-secondary btn-sm"
                      onClick={() =>
                        setTradeModal({ symbol: t.symbol, side: t.side, editingTrade: t })
                      }
                    >
                      Sửa
                    </button>
                    <button
                      type="button"
                      id={`delete-trade-${t.id}`}
                      className="icon-btn text-out"
                      style={{ width: 32, height: 32 }}
                      title="Xóa lệnh này và tính lại biểu đồ quá khứ"
                      onClick={() => onDeleteTrade(t.id)}
                    >
                      <IconTrash size={14} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* MODAL: ADD / EDIT CRYPTO TRADE (WITH SCREENSHOT OCR) */}
      {tradeModal && (
        <CryptoTradeModal
          key={tradeModal.editingTrade?.id || `new_${tradeModal.symbol}_${tradeModal.side}`}
          coins={cp.coins}
          livePricesMap={liveCryptoPrices}
          usdtVndRate={usdtVndRate}
          initialSymbol={tradeModal.symbol}
          initialSide={tradeModal.side}
          editingTrade={tradeModal.editingTrade}
          onClose={() => setTradeModal(null)}
          onSaveTrade={onUpsertTrade}
        />
      )}

      {/* MODAL: ADD NEW COIN TO PORTFOLIO */}
      {showAddCoinModal && (
        <div className="modal-backdrop" onClick={() => setShowAddCoinModal(false)}>
          <div className="modal-card" role="dialog" aria-label="Thêm Coin vào danh mục" onClick={(e) => e.stopPropagation()}>
            <div className="panel-header">
              <h2 className="panel-title">Thêm Loại Coin Vào Danh Mục</h2>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowAddCoinModal(false)}>
                Đóng
              </button>
            </div>

            <div style={{ marginBottom: '0.85rem' }}>
              <div className="section-kicker" style={{ marginBottom: '0.45rem' }}>
                Chọn nhanh Coin phổ biến (Tự động lấy giá TB 5 sàn CEX)
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.38rem' }}>
                {POPULAR_COINS.filter((pc) => !cp.coins.some((c) => c.symbol === pc.symbol))
                  .slice(0, 18)
                  .map((pc) => (
                    <button
                      key={pc.symbol}
                      type="button"
                      className="chip-btn money-num"
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                      onClick={() => setAddSymbol(pc.symbol)}
                    >
                      <span
                        style={{
                          width: 8,
                          height: 8,
                          background: pc.color,
                          display: 'inline-block',
                        }}
                      />
                      {pc.symbol}
                    </button>
                  ))}
              </div>
            </div>

            <form onSubmit={handleAddCoinSubmit} className="form-grid">
              <div className="form-field full">
                <label htmlFor="add-coin-symbol-input">Mã Ticker Coin (vd: BNB, XRP, TON, SUI, BGB, PEPE)</label>
                <input
                  id="add-coin-symbol-input"
                  type="text"
                  className="input money-num"
                  autoFocus
                  placeholder="Ví dụ: BNB"
                  value={addSymbol}
                  onChange={(e) => setAddSymbol(e.target.value.toUpperCase())}
                />
              </div>
              <div className="form-field">
                <label htmlFor="add-coin-open-qty">Số lượng có sẵn từ trước (nếu có)</label>
                <input
                  id="add-coin-open-qty"
                  type="number"
                  step="any"
                  className="input money-num"
                  placeholder="0"
                  value={addOpenQty}
                  onChange={(e) => setAddOpenQty(e.target.value)}
                />
              </div>
              <div className="form-field">
                <label htmlFor="add-coin-open-cost">Giá vốn TB có sẵn (USDT)</label>
                <input
                  id="add-coin-open-cost"
                  type="number"
                  step="any"
                  className="input money-num"
                  placeholder="0"
                  value={addOpenCost}
                  onChange={(e) => setAddOpenCost(e.target.value)}
                />
              </div>
              <div className="form-field full">
                <button id="add-coin-submit-btn" type="submit" className="btn btn-primary" style={{ width: '100%' }}>
                  Thêm Coin &amp; Cập Nhật Giá 5 Sàn
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: SET PRE-EXISTING OPENING COIN HOLDING (NOT MONTHLY INFLOW!) */}
      {openingCoinTarget && (
        <div className="modal-backdrop" onClick={() => setOpeningCoinTarget(null)}>
          <div className="modal-card" role="dialog" aria-label="Khai báo số lượng Coin có sẵn" onClick={(e) => e.stopPropagation()}>
            <div className="panel-header">
              <h2 className="panel-title">
                Số Dư Có Sẵn Từ Trước — {openingCoinTarget.symbol} ({openingCoinTarget.name})
              </h2>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpeningCoinTarget(null)}>
                Đóng
              </button>
            </div>
            <div className="notice-box" style={{ marginBottom: '0.85rem' }}>
              Khai báo số lượng <strong>{openingCoinTarget.symbol}</strong> bạn đã nắm giữ sẵn từ trước — cộng thẳng vào Tổng Tài Sản &amp; Vòng tròn phân bổ, <strong>KHÔNG</strong> tính là dòng tiền thu nhập tháng này.
            </div>
            <form onSubmit={handleSaveCoinOpening} className="form-grid">
              <div className="form-field full">
                <label htmlFor="coin-open-qty-input">Số lượng {openingCoinTarget.symbol} đang có sẵn</label>
                <input
                  id="coin-open-qty-input"
                  type="number"
                  step="any"
                  className="input money-num"
                  autoFocus
                  placeholder="Ví dụ: 0.05 hoặc 1500"
                  value={openQtyInput}
                  onChange={(e) => setOpenQtyInput(e.target.value)}
                />
              </div>
              {openingCoinTarget.symbol !== 'USDT' && (
                <div className="form-field full">
                  <label htmlFor="coin-open-cost-input">Giá vốn trung bình mỗi {openingCoinTarget.symbol} (USDT)</label>
                  <input
                    id="coin-open-cost-input"
                    type="number"
                    step="any"
                    className="input money-num"
                    placeholder="Ví dụ: 45000"
                    value={openCostInput}
                    onChange={(e) => setOpenCostInput(e.target.value)}
                  />
                </div>
              )}
              <div className="form-field full">
                <button id="coin-open-save-btn" type="submit" className="btn btn-primary" style={{ width: '100%' }}>
                  Lưu Số Dư {openingCoinTarget.symbol} Có Sẵn
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* LIGHTBOX: FULL-SIZE TRADE SCREENSHOT VIEWER */}
      {lightboxImg && (
        <div className="modal-backdrop" onClick={() => setLightboxImg('')}>
          <div className="modal-card" style={{ maxWidth: 640 }} onClick={(e) => e.stopPropagation()}>
            <div className="panel-header">
              <h2 className="panel-title">Ảnh Chụp Lệnh Giao Dịch Đã Lưu</h2>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setLightboxImg('')}>
                Đóng
              </button>
            </div>
            <img
              src={lightboxImg}
              alt="Ảnh chụp lệnh sàn giao dịch"
              style={{ width: '100%', height: 'auto', border: '1px solid var(--border-strong)' }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
