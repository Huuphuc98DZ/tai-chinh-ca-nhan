import { useMemo, useRef, useState } from 'react';
import { formatUsdt } from '../core/cryptoMarket.js';
import { formatVND } from '../core/quickParser.js';

const W = 760;
const H = 316;
const LEFT = 10;
const TOP = 18;
const RIGHT = 648;
const BOTTOM = 276;
const PW = RIGHT - LEFT;
const PH = BOTTOM - TOP;

function formatVal(val, currency, { masked = false, compact = false } = {}) {
  if (currency === 'VND') {
    return formatVND(Math.round(val), { masked, compact });
  }
  return `${formatUsdt(val, { masked, compact })}${masked ? '' : ' $'}`;
}

export default function CryptoMarketChart({
  title,
  subtitle,
  currency = 'USDT', // 'USDT' | 'VND'
  usdtVndRate = 26100,
  candles = [],
  chartType = 'candle', // 'candle' | 'line'
  onChartTypeChange,
  timeframes = ['15m', '1h', '4h', '1d', '1w'],
  activeTimeframe = '1h',
  onTimeframeChange,
  tradeMarkers = [], // [{ dateISO, side: 'buy'|'sell', priceUsdt, quantity }]
  masked = false,
  loading = false,
  priceMultiplier = 1, // 1 for USDT or pre-scaled portfolio; usdtVndRate when scaling live USDT klines to VND
}) {
  const [showMA5, setShowMA5] = useState(true);
  const [hoverIdx, setHoverIdx] = useState(null);
  const svgRef = useRef(null);

  const scaledCandles = useMemo(() => {
    const mult = Number(priceMultiplier) || 1;
    const mapped = (candles || []).map((c) => {
      const open = (Number(c.open) || 0) * mult;
      const high = (Number(c.high) || 0) * mult;
      const low = (Number(c.low) || 0) * mult;
      const close = (Number(c.close) || 0) * mult;
      const change = close - open;
      const changePct =
        open > 0 ? Number(((change / open) * 100).toFixed(2)) : close > 0 ? 100 : 0;
      return {
        ...c,
        open,
        high,
        low,
        close,
        change,
        changePct,
        volume: Number(c.volume) || 0,
      };
    });
    for (let i = 0; i < mapped.length; i += 1) {
      const slice = mapped.slice(Math.max(0, i - 4), i + 1);
      mapped[i].ma5 = slice.reduce((s, b) => s + b.close, 0) / slice.length;
    }
    return mapped;
  }, [candles, priceMultiplier]);

  // Match trade markers to nearest candle index by dateISO
  const markerMap = useMemo(() => {
    const map = new Map();
    if (!tradeMarkers.length || !scaledCandles.length) return map;
    for (const tm of tradeMarkers) {
      let idx = -1;
      for (let i = scaledCandles.length - 1; i >= 0; i -= 1) {
        if (scaledCandles[i].dateISO === tm.dateISO) {
          idx = i;
          break;
        }
      }
      if (idx >= 0) {
        if (!map.has(idx)) map.set(idx, []);
        map.get(idx).push(tm);
      }
    }
    return map;
  }, [tradeMarkers, scaledCandles]);

  const { yTicks, xForIndex, yForVal, slotW, bodyW, maxVol } = useMemo(() => {
    const vals = [];
    let mv = 0;
    for (const c of scaledCandles) {
      vals.push(c.low, c.high);
      if (showMA5 && typeof c.ma5 === 'number') vals.push(c.ma5);
      if (c.volume > mv) mv = c.volume;
    }
    let rawMin = vals.length ? Math.min(...vals) : 0;
    let rawMax = vals.length ? Math.max(...vals) : 100;
    if (rawMax === rawMin) {
      const pad = Math.max(rawMax * 0.05, currency === 'VND' ? 100000 : 1);
      rawMin = Math.max(0, rawMin - pad);
      rawMax = rawMax + pad;
    } else {
      const span = rawMax - rawMin;
      rawMin -= span * 0.08;
      rawMax += span * 0.08;
    }
    const span = Math.max(1e-9, rawMax - rawMin);
    const ticks = [];
    for (let i = 0; i < 5; i += 1) {
      const ratio = i / 4;
      ticks.push({
        val: rawMax - ratio * span,
        y: TOP + ratio * PH,
      });
    }
    const count = Math.max(1, scaledCandles.length);
    const sw = PW / count;
    const bw = Math.max(3, Math.min(18, sw * 0.64));
    return {
      yTicks: ticks,
      xForIndex: (idx) => LEFT + sw * idx + sw / 2,
      yForVal: (v) => TOP + ((rawMax - v) / span) * PH,
      slotW: sw,
      bodyW: bw,
      maxVol: mv,
    };
  }, [scaledCandles, showMA5, currency]);

  const inspectedIdx =
    hoverIdx !== null && hoverIdx >= 0 && hoverIdx < scaledCandles.length
      ? hoverIdx
      : scaledCandles.length - 1;
  const inspected = scaledCandles[inspectedIdx] || null;
  const latest = scaledCandles[scaledCandles.length - 1] || null;

  const linePoints = useMemo(
    () =>
      scaledCandles
        .map((c, idx) => `${xForIndex(idx).toFixed(1)},${yForVal(c.close).toFixed(1)}`)
        .join(' '),
    [scaledCandles, xForIndex, yForVal]
  );

  const areaPath = useMemo(() => {
    if (!scaledCandles.length) return '';
    const firstX = xForIndex(0).toFixed(1);
    const lastX = xForIndex(scaledCandles.length - 1).toFixed(1);
    const segs = scaledCandles
      .map((c, idx) => `L ${xForIndex(idx).toFixed(1)} ${yForVal(c.close).toFixed(1)}`)
      .join(' ');
    return `M ${firstX} ${BOTTOM} ${segs} L ${lastX} ${BOTTOM} Z`;
  }, [scaledCandles, xForIndex, yForVal]);

  const ma5Points = useMemo(
    () =>
      scaledCandles
        .map((c, idx) => `${xForIndex(idx).toFixed(1)},${yForVal(c.ma5).toFixed(1)}`)
        .join(' '),
    [scaledCandles, xForIndex, yForVal]
  );

  function updateHoverFromClientX(clientX) {
    if (!svgRef.current || !scaledCandles.length) return;
    const rect = svgRef.current.getBoundingClientRect();
    const svgX = ((clientX - rect.left) * W) / Math.max(1, rect.width);
    if (svgX < LEFT || svgX > RIGHT) {
      setHoverIdx(null);
      return;
    }
    const idx = Math.floor((svgX - LEFT) / slotW);
    setHoverIdx(Math.max(0, Math.min(scaledCandles.length - 1, idx)));
  }

  const stride = Math.max(1, Math.ceil(scaledCandles.length / 7));

  return (
    <div className="cex-chart-box">
      <div className="tv-header" style={{ marginBottom: '0.55rem' }}>
        <div>
          <div style={{ fontWeight: 700, fontSize: '0.94rem' }}>{title}</div>
          {subtitle && (
            <div style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>{subtitle}</div>
          )}
        </div>
        <div className="tv-toolbar">
          <div className="segmented">
            <button
              type="button"
              className={chartType === 'candle' ? 'active' : ''}
              onClick={() => onChartTypeChange?.('candle')}
            >
              Nến
            </button>
            <button
              type="button"
              className={chartType === 'line' ? 'active' : ''}
              onClick={() => onChartTypeChange?.('line')}
            >
              Đường
            </button>
          </div>
          <div className="segmented">
            {timeframes.map((tf) => (
              <button
                key={tf}
                type="button"
                className={activeTimeframe === tf ? 'active' : ''}
                onClick={() => {
                  setHoverIdx(null);
                  onTimeframeChange?.(tf);
                }}
              >
                {tf.toUpperCase()}
              </button>
            ))}
          </div>
          <button
            type="button"
            className={`btn btn-sm ${showMA5 ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setShowMA5((v) => !v)}
          >
            MA5
          </button>
        </div>
      </div>

      {inspected && (
        <div className="tv-ohlc-bar money-num">
          <span className="tv-ohlc-title">
            <strong>{inspected.label}</strong>
          </span>
          <span>O: <strong>{formatVal(inspected.open, currency, { masked, compact: currency === 'VND' })}</strong></span>
          <span>H: <strong>{formatVal(inspected.high, currency, { masked, compact: currency === 'VND' })}</strong></span>
          <span>L: <strong>{formatVal(inspected.low, currency, { masked, compact: currency === 'VND' })}</strong></span>
          <span>
            C:{' '}
            <strong className={inspected.change >= 0 ? 'text-in' : 'text-out'}>
              {formatVal(inspected.close, currency, { masked, compact: currency === 'VND' })}
            </strong>
          </span>
          <span className={inspected.change >= 0 ? 'text-in' : 'text-out'}>
            ({inspected.changePct >= 0 ? '+' : ''}{inspected.changePct}%)
          </span>
          {currency === 'VND' && (
            <span style={{ color: 'var(--text-tertiary)' }}>
              1 USDT = {Math.round(usdtVndRate).toLocaleString('vi-VN')} ₫
            </span>
          )}
        </div>
      )}

      <div className="tv-canvas-wrap" style={{ position: 'relative' }}>
        {loading && scaledCandles.length === 0 ? (
          <div className="empty-state">Đang tải dữ liệu nến trực tiếp từ các sàn CEX...</div>
        ) : scaledCandles.length === 0 ? (
          <div className="empty-state">Chưa có dữ liệu nến cho khung thời gian này.</div>
        ) : (
          <svg
            ref={svgRef}
            viewBox={`0 0 ${W} ${H}`}
            className="tv-svg"
            onMouseMove={(e) => updateHoverFromClientX(e.clientX)}
            onMouseLeave={() => setHoverIdx(null)}
            onTouchStart={(e) => {
              if (e.touches[0]) updateHoverFromClientX(e.touches[0].clientX);
            }}
            onTouchMove={(e) => {
              if (e.touches[0]) updateHoverFromClientX(e.touches[0].clientX);
            }}
          >
            <defs>
              <linearGradient id="cexAreaGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--accent-primary)" stopOpacity="0.3" />
                <stop offset="100%" stopColor="var(--accent-primary)" stopOpacity="0.02" />
              </linearGradient>
            </defs>

            <rect
              x={LEFT}
              y={TOP}
              width={PW}
              height={PH}
              fill="none"
              stroke="var(--border-subtle)"
              strokeWidth="1"
            />

            {yTicks.map((t, i) => (
              <g key={i}>
                <line
                  x1={LEFT}
                  y1={t.y}
                  x2={RIGHT}
                  y2={t.y}
                  stroke="var(--border-subtle)"
                  strokeWidth="0.7"
                  strokeDasharray="3 3"
                />
                <text
                  x={RIGHT + 8}
                  y={t.y + 4}
                  fontSize="11.5"
                  fill="var(--text-tertiary)"
                  className="money-num"
                >
                  {formatVal(t.val, currency, { masked, compact: true })}
                </text>
              </g>
            ))}

            {scaledCandles.map((c, idx) => {
              if (idx % stride !== 0 && idx !== scaledCandles.length - 1) return null;
              const cx = xForIndex(idx);
              return (
                <g key={c.key || c.time || idx}>
                  <line
                    x1={cx}
                    y1={TOP}
                    x2={cx}
                    y2={BOTTOM}
                    stroke="var(--border-subtle)"
                    strokeWidth="0.5"
                    strokeDasharray="2 4"
                  />
                  <text
                    x={cx}
                    y={BOTTOM + 19}
                    textAnchor="middle"
                    fontSize="11"
                    fill="var(--text-tertiary)"
                    className="money-num"
                  >
                    {c.label}
                  </text>
                </g>
              );
            })}

            {/* Subtle volume bars at bottom */}
            {maxVol > 0 &&
              scaledCandles.map((c, idx) => {
                const vh = (c.volume / maxVol) * 34;
                if (vh < 1) return null;
                const cx = xForIndex(idx);
                const isBull = c.close >= c.open;
                return (
                  <rect
                    key={`v-${idx}`}
                    x={cx - bodyW / 2}
                    y={BOTTOM - vh}
                    width={bodyW}
                    height={vh}
                    fill={isBull ? 'var(--semantic-in)' : 'var(--semantic-out)'}
                    opacity="0.16"
                  />
                );
              })}

            {chartType === 'line' && (
              <g>
                <path d={areaPath} fill="url(#cexAreaGrad)" />
                <polyline
                  fill="none"
                  stroke="var(--accent-primary)"
                  strokeWidth="2.1"
                  points={linePoints}
                />
              </g>
            )}

            {chartType === 'candle' &&
              scaledCandles.map((c, idx) => {
                const cx = xForIndex(idx);
                const yO = yForVal(c.open);
                const yC = yForVal(c.close);
                const yH = yForVal(c.high);
                const yL = yForVal(c.low);
                const isBull = c.close >= c.open;
                const isFlat = c.close === c.open && c.high === c.low;
                const col = isFlat
                  ? 'var(--text-tertiary)'
                  : isBull
                  ? 'var(--semantic-in)'
                  : 'var(--semantic-out)';
                return (
                  <g key={c.key || c.time || idx}>
                    {idx === hoverIdx && (
                      <rect
                        x={cx - slotW / 2}
                        y={TOP}
                        width={slotW}
                        height={PH}
                        fill="var(--accent-primary-soft)"
                        opacity="0.4"
                      />
                    )}
                    <line x1={cx} y1={yH} x2={cx} y2={yL} stroke={col} strokeWidth="1.4" />
                    <rect
                      x={cx - bodyW / 2}
                      y={Math.min(yO, yC)}
                      width={bodyW}
                      height={Math.max(2, Math.abs(yC - yO))}
                      fill={col}
                    />
                  </g>
                );
              })}

            {showMA5 && scaledCandles.length > 1 && (
              <polyline
                fill="none"
                stroke="var(--accent-amber)"
                strokeWidth="1.5"
                strokeDasharray="4 3"
                points={ma5Points}
              />
            )}

            {/* Plotted User Buy (B) / Sell (S) Markers directly on the chart! */}
            {Array.from(markerMap.entries()).map(([idx, list]) => {
              const c = scaledCandles[idx];
              const cx = xForIndex(idx);
              const first = list[0];
              const isBuy = first.side === 'buy';
              const markerY = isBuy
                ? Math.min(BOTTOM - 14, yForVal(c.low) + 14)
                : Math.max(TOP + 14, yForVal(c.high) - 14);
              return (
                <g key={`mk-${idx}`}>
                  <rect
                    x={cx - 8}
                    y={markerY - 8}
                    width="16"
                    height="16"
                    fill={isBuy ? 'var(--semantic-in)' : 'var(--semantic-out)'}
                    stroke="var(--bg-surface)"
                    strokeWidth="1.5"
                  />
                  <text
                    x={cx}
                    y={markerY + 4}
                    textAnchor="middle"
                    fontSize="10"
                    fontWeight="700"
                    fill="#FFFFFF"
                  >
                    {isBuy ? 'B' : 'S'}
                  </text>
                </g>
              );
            })}

            {/* Current Price Line + Right Axis Tag */}
            {latest && (
              <g>
                <line
                  x1={LEFT}
                  y1={yForVal(latest.close)}
                  x2={RIGHT}
                  y2={yForVal(latest.close)}
                  stroke="var(--accent-primary)"
                  strokeWidth="1"
                  strokeDasharray="4 4"
                  opacity="0.7"
                />
                {hoverIdx === null && (
                  <>
                    <rect
                      x={RIGHT + 2}
                      y={Math.max(TOP, Math.min(BOTTOM - 20, yForVal(latest.close) - 10))}
                      width="108"
                      height="20"
                      fill="var(--accent-primary)"
                    />
                    <text
                      x={RIGHT + 8}
                      y={Math.max(TOP + 14, Math.min(BOTTOM - 5, yForVal(latest.close) + 4))}
                      fontSize="11"
                      fontWeight="700"
                      fill="#FFFFFF"
                      className="money-num"
                    >
                      {formatVal(latest.close, currency, { masked, compact: true })}
                    </text>
                  </>
                )}
              </g>
            )}

            {/* Interactive Crosshair */}
            {hoverIdx !== null && inspected && (
              <g pointerEvents="none">
                <line
                  x1={xForIndex(hoverIdx)}
                  y1={TOP}
                  x2={xForIndex(hoverIdx)}
                  y2={BOTTOM}
                  stroke="var(--text-secondary)"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                />
                <line
                  x1={LEFT}
                  y1={yForVal(inspected.close)}
                  x2={RIGHT}
                  y2={yForVal(inspected.close)}
                  stroke="var(--text-secondary)"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                />
                <rect
                  x={RIGHT + 2}
                  y={Math.max(TOP, Math.min(BOTTOM - 20, yForVal(inspected.close) - 10))}
                  width="108"
                  height="20"
                  fill="var(--text-primary)"
                />
                <text
                  x={RIGHT + 8}
                  y={Math.max(TOP + 14, Math.min(BOTTOM - 5, yForVal(inspected.close) + 4))}
                  fontSize="11"
                  fontWeight="700"
                  fill="var(--bg-surface)"
                  className="money-num"
                >
                  {formatVal(inspected.close, currency, { masked, compact: true })}
                </text>
              </g>
            )}
          </svg>
        )}
      </div>
    </div>
  );
}
