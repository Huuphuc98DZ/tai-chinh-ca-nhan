import { useMemo, useRef, useState } from 'react';
import { buildTradingSeries, getTrackableScopes } from '../core/chartEngine.js';
import { formatVND } from '../core/quickParser.js';

const CHART_WIDTH = 760;
const CHART_HEIGHT = 316;
const PLOT_LEFT = 10;
const PLOT_TOP = 18;
const PLOT_RIGHT = 652;
const PLOT_BOTTOM = 278;
const PLOT_WIDTH = PLOT_RIGHT - PLOT_LEFT;
const PLOT_HEIGHT = PLOT_BOTTOM - PLOT_TOP;

export default function TradingChart({
  state,
  masked = false,
  scopeId: controlledScope,
  initialScope = 'all_networth',
  onScopeChange,
  showScopePills = true,
  marketCtx,
  onAskAiInspect,
  onClose,
}) {
  const [internalScope, setInternalScope] = useState(initialScope);
  const [chartType, setChartType] = useState('candle'); // 'candle' | 'line'
  const [timeframe, setTimeframe] = useState('1D'); // '1D' | '1W' | '1M'
  const [showMA5, setShowMA5] = useState(true);
  const [hoverIdx, setHoverIdx] = useState(null);

  const svgRef = useRef(null);

  const activeScope = controlledScope !== undefined ? controlledScope : internalScope;
  const setScope = (next) => {
    setHoverIdx(null);
    if (onScopeChange) {
      onScopeChange(next);
    } else {
      setInternalScope(next);
    }
  };

  const scopes = useMemo(() => getTrackableScopes(state), [state]);
  const groupedScopes = useMemo(() => {
    const map = new Map();
    for (const sc of scopes) {
      if (!map.has(sc.group)) map.set(sc.group, []);
      map.get(sc.group).push(sc);
    }
    return Array.from(map.entries());
  }, [scopes]);

  const series = useMemo(
    () => buildTradingSeries(state, activeScope, timeframe, marketCtx),
    [state, activeScope, timeframe, marketCtx]
  );

  const candles = series.candles;
  const activeScopeMeta = scopes.find((s) => s.id === activeScope) || scopes[0];

  const { minY, maxY, yTicks, xForIndex, yForVal, slotW, bodyW } = useMemo(() => {
    const vals = [];
    for (const c of candles) {
      vals.push(c.low, c.high);
      if (showMA5 && typeof c.ma5 === 'number') vals.push(c.ma5);
    }
    let rawMin = vals.length ? Math.min(...vals) : 0;
    let rawMax = vals.length ? Math.max(...vals) : 1000000;

    if (rawMax === rawMin) {
      const pad = Math.max(100000, Math.abs(rawMax) * 0.08);
      rawMin = rawMin === 0 ? 0 : Math.max(0, rawMin - pad);
      rawMax = rawMax + pad;
    } else {
      const span = rawMax - rawMin;
      rawMin -= span * 0.1;
      rawMax += span * 0.1;
    }

    const span = Math.max(1, rawMax - rawMin);
    const ticks = [];
    const tickCount = 5;
    for (let i = 0; i < tickCount; i += 1) {
      const ratio = i / (tickCount - 1);
      const val = rawMax - ratio * span;
      const y = PLOT_TOP + ratio * PLOT_HEIGHT;
      ticks.push({ val, y });
    }

    const count = Math.max(1, candles.length);
    const sw = PLOT_WIDTH / count;
    const bw = Math.max(4, Math.min(20, sw * 0.62));

    const xFn = (idx) => PLOT_LEFT + sw * idx + sw / 2;
    const yFn = (val) => PLOT_TOP + ((rawMax - val) / span) * PLOT_HEIGHT;

    return {
      minY: rawMin,
      maxY: rawMax,
      yTicks: ticks,
      xForIndex: xFn,
      yForVal: yFn,
      slotW: sw,
      bodyW: bw,
    };
  }, [candles, showMA5]);

  const inspectedIdx =
    hoverIdx !== null && hoverIdx >= 0 && hoverIdx < candles.length
      ? hoverIdx
      : candles.length - 1;
  const inspectedCandle = candles[inspectedIdx] || null;

  const linePoints = useMemo(
    () =>
      candles
        .map((c, idx) => `${xForIndex(idx).toFixed(1)},${yForVal(c.close).toFixed(1)}`)
        .join(' '),
    [candles, xForIndex, yForVal]
  );

  const areaPath = useMemo(() => {
    if (!candles.length) return '';
    const firstX = xForIndex(0).toFixed(1);
    const lastX = xForIndex(candles.length - 1).toFixed(1);
    const segs = candles
      .map((c, idx) => `L ${xForIndex(idx).toFixed(1)} ${yForVal(c.close).toFixed(1)}`)
      .join(' ');
    return `M ${firstX} ${PLOT_BOTTOM} ${segs} L ${lastX} ${PLOT_BOTTOM} Z`;
  }, [candles, xForIndex, yForVal]);

  const ma5Points = useMemo(
    () =>
      candles
        .map((c, idx) => `${xForIndex(idx).toFixed(1)},${yForVal(c.ma5).toFixed(1)}`)
        .join(' '),
    [candles, xForIndex, yForVal]
  );

  function updateHoverFromClientX(clientX) {
    if (!svgRef.current || !candles.length) return;
    const rect = svgRef.current.getBoundingClientRect();
    const scaleX = CHART_WIDTH / Math.max(1, rect.width);
    const svgX = (clientX - rect.left) * scaleX;
    if (svgX < PLOT_LEFT || svgX > PLOT_RIGHT) {
      setHoverIdx(null);
      return;
    }
    const rawIdx = Math.floor((svgX - PLOT_LEFT) / slotW);
    const clamped = Math.max(0, Math.min(candles.length - 1, rawIdx));
    setHoverIdx(clamped);
  }

  const latestCandle = candles[candles.length - 1];
  const latestY = latestCandle ? yForVal(latestCandle.close) : PLOT_BOTTOM;
  const isPeriodPositive = series.periodDelta >= 0;

  // X-axis label stride so labels never collide
  const labelStride = Math.max(1, Math.ceil(candles.length / 7));

  return (
    <section className="panel tv-chart-panel" aria-label="Biểu đồ biến động tài sản kiểu TradingView">
      {/* Header: Scope selector + Current Value + Close button (if modal) */}
      <div className="tv-header">
        <div className="tv-title-group">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <span className="badge badge-terracotta">TRADING TERMINAL</span>
            <select
              id="tv-scope-select"
              aria-label="Chọn phạm vi tài khoản theo dõi"
              className="select tv-scope-select"
              value={activeScope}
              onChange={(e) => setScope(e.target.value)}
            >
              {groupedScopes.map(([group, items]) => (
                <optgroup key={group} label={group}>
                  {items.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>
          <div className="tv-price-row">
            <span className="tv-price-value money-num" id="tv-current-value">
              {formatVND(series.currentBalance, { masked })}
            </span>
            <span
              className={`badge money-num ${isPeriodPositive ? 'badge-in' : 'badge-out'}`}
              id="tv-period-delta"
            >
              {masked
                ? '••••'
                : `${series.periodDelta >= 0 ? '+' : ''}${formatVND(series.periodDelta, { compact: true })} (${
                    series.periodDeltaPct >= 0 ? '+' : ''
                  }${series.periodDeltaPct}%)`}
            </span>
          </div>
        </div>

        <div className="tv-toolbar">
          <div className="segmented" role="group" aria-label="Loại biểu đồ">
            <button
              type="button"
              id="tv-mode-candle"
              className={chartType === 'candle' ? 'active' : ''}
              onClick={() => setChartType('candle')}
            >
              Nến (OHLC)
            </button>
            <button
              type="button"
              id="tv-mode-line"
              className={chartType === 'line' ? 'active' : ''}
              onClick={() => setChartType('line')}
            >
              Đường
            </button>
          </div>

          <div className="segmented" role="group" aria-label="Khung thời gian">
            {['1D', '1W', '1M'].map((tf) => (
              <button
                key={tf}
                type="button"
                id={`tv-tf-${tf}`}
                className={timeframe === tf ? 'active' : ''}
                onClick={() => {
                  setTimeframe(tf);
                  setHoverIdx(null);
                }}
              >
                {tf}
              </button>
            ))}
          </div>

          <button
            type="button"
            id="tv-toggle-ma5"
            className={`btn btn-sm ${showMA5 ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setShowMA5((v) => !v)}
          >
            MA5
          </button>

          {onAskAiInspect && (
            <button
              type="button"
              id="chart-ask-ai-btn"
              className="btn btn-secondary btn-sm"
              title="Hỏi Trợ lý AI tìm nguyên nhân gây nến tăng/giảm đột biến & xóa nếu sai"
              onClick={() => {
                const target =
                  inspectedCandle && inspectedCandle.change !== 0
                    ? inspectedCandle
                    : [...candles].sort((a, b) => Math.abs(b.change) - Math.abs(a.change))[0];
                if (target && target.change !== 0) {
                  const amtStr = formatVND(target.change, { showSign: true });
                  onAskAiInspect(`Tìm nguyên nhân cây ${amtStr} và cho phép xóa nếu nhầm`);
                } else {
                  onAskAiInspect('Tìm biến động lớn nhất trên biểu đồ');
                }
              }}
            >
              Soi nến AI
            </button>
          )}

          {onClose && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
              Đóng
            </button>
          )}
        </div>
      </div>

      {/* Quick 1-Tap Scope Switcher Strip */}
      {showScopePills && (
        <div className="tv-scope-pills" role="tablist" aria-label="Chuyển nhanh tài khoản">
          {scopes.map((sc) => (
            <button
              key={sc.id}
              type="button"
              role="tab"
              aria-selected={activeScope === sc.id}
              className={`tv-scope-pill ${activeScope === sc.id ? 'active' : ''}`}
              onClick={() => setScope(sc.id)}
            >
              {sc.label}
            </button>
          ))}
        </div>
      )}

      {/* TradingView-style OHLC Live Inspector HUD */}
      {inspectedCandle && (
        <div className="tv-ohlc-bar money-num" id="tv-ohlc-hud">
          <span className="tv-ohlc-title">
            {activeScopeMeta?.label} • <strong>{inspectedCandle.label}</strong>
          </span>
          <span>
            O: <strong>{formatVND(inspectedCandle.open, { compact: true, masked })}</strong>
          </span>
          <span>
            H: <strong>{formatVND(inspectedCandle.high, { compact: true, masked })}</strong>
          </span>
          <span>
            L: <strong>{formatVND(inspectedCandle.low, { compact: true, masked })}</strong>
          </span>
          <span>
            C:{' '}
            <strong className={inspectedCandle.change >= 0 ? 'text-in' : 'text-out'}>
              {formatVND(inspectedCandle.close, { compact: true, masked })}
            </strong>
          </span>
          <span className={inspectedCandle.change >= 0 ? 'text-in' : 'text-out'}>
            Δ:{' '}
            {masked
              ? '••••'
              : `${inspectedCandle.change >= 0 ? '+' : ''}${formatVND(inspectedCandle.change, {
                  compact: true,
                })} (${inspectedCandle.changePct >= 0 ? '+' : ''}${inspectedCandle.changePct}%)`}
          </span>
          {showMA5 && (
            <span className="text-amber">
              MA5: {formatVND(inspectedCandle.ma5, { compact: true, masked })}
            </span>
          )}
        </div>
      )}

      {/* Main SVG Plot Canvas */}
      <div className="tv-canvas-wrap">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
          className="tv-svg"
          role="img"
          aria-label={`Biểu đồ ${chartType === 'candle' ? 'nến' : 'đường'} cho ${activeScopeMeta?.label || 'Tài sản'}`}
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
            <linearGradient id="tvAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--accent-primary)" stopOpacity="0.28" />
              <stop offset="100%" stopColor="var(--accent-primary)" stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {/* Plot Border Box */}
          <rect
            x={PLOT_LEFT}
            y={PLOT_TOP}
            width={PLOT_WIDTH}
            height={PLOT_HEIGHT}
            fill="none"
            stroke="var(--border-subtle)"
            strokeWidth="1"
          />

          {/* Horizontal Price Gridlines + Right Price Scale */}
          {yTicks.map((t, i) => (
            <g key={i}>
              <line
                x1={PLOT_LEFT}
                y1={t.y}
                x2={PLOT_RIGHT}
                y2={t.y}
                stroke="var(--border-subtle)"
                strokeWidth="0.8"
                strokeDasharray="3 3"
              />
              <text
                x={PLOT_RIGHT + 8}
                y={t.y + 4}
                fontSize="12"
                fill="var(--text-tertiary)"
                className="money-num"
              >
                {formatVND(t.val, { compact: true, masked })}
              </text>
            </g>
          ))}

          {/* Vertical Gridlines & X-Axis Labels */}
          {candles.map((c, idx) => {
            if (idx % labelStride !== 0 && idx !== candles.length - 1) return null;
            const cx = xForIndex(idx);
            return (
              <g key={c.key}>
                <line
                  x1={cx}
                  y1={PLOT_TOP}
                  x2={cx}
                  y2={PLOT_BOTTOM}
                  stroke="var(--border-subtle)"
                  strokeWidth="0.6"
                  strokeDasharray="2 4"
                />
                <text
                  x={cx}
                  y={PLOT_BOTTOM + 20}
                  textAnchor="middle"
                  fontSize="11.5"
                  fill="var(--text-tertiary)"
                  className="money-num"
                >
                  {c.label}
                </text>
              </g>
            );
          })}

          {/* Current Price Dashed Reference Line */}
          {latestCandle && (
            <line
              x1={PLOT_LEFT}
              y1={latestY}
              x2={PLOT_RIGHT}
              y2={latestY}
              stroke="var(--accent-primary)"
              strokeWidth="1"
              strokeDasharray="4 4"
              opacity="0.7"
            />
          )}

          {/* Line / Area Chart Mode */}
          {chartType === 'line' && candles.length > 0 && (
            <g>
              <path d={areaPath} fill="url(#tvAreaGrad)" />
              <polyline
                fill="none"
                stroke="var(--accent-primary)"
                strokeWidth="2.2"
                strokeLinejoin="miter"
                points={linePoints}
              />
              {candles.map((c, idx) => {
                if (c.eventCount === 0 && idx !== candles.length - 1 && idx !== hoverIdx) {
                  return null;
                }
                const cx = xForIndex(idx);
                const cy = yForVal(c.close);
                return (
                  <rect
                    key={c.key}
                    x={cx - 3}
                    y={cy - 3}
                    width="6"
                    height="6"
                    fill={c.change >= 0 ? 'var(--semantic-in)' : 'var(--semantic-out)'}
                    stroke="var(--bg-surface)"
                    strokeWidth="1"
                  />
                );
              })}
            </g>
          )}

          {/* OHLC Candlestick Mode */}
          {chartType === 'candle' &&
            candles.map((c, idx) => {
              const cx = xForIndex(idx);
              const yOpen = yForVal(c.open);
              const yClose = yForVal(c.close);
              const yHigh = yForVal(c.high);
              const yLow = yForVal(c.low);
              const isBull = c.close >= c.open;
              const isFlat = c.close === c.open && c.high === c.low;
              const color = isFlat
                ? 'var(--text-tertiary)'
                : isBull
                ? 'var(--semantic-in)'
                : 'var(--semantic-out)';
              const top = Math.min(yOpen, yClose);
              const h = Math.max(2.5, Math.abs(yClose - yOpen));
              const isSelected = idx === hoverIdx;

              return (
                <g key={c.key}>
                  {isSelected && (
                    <rect
                      x={cx - slotW / 2}
                      y={PLOT_TOP}
                      width={slotW}
                      height={PLOT_HEIGHT}
                      fill="var(--accent-primary-soft)"
                      opacity="0.45"
                    />
                  )}
                  <line
                    x1={cx}
                    y1={yHigh}
                    x2={cx}
                    y2={yLow}
                    stroke={color}
                    strokeWidth="1.5"
                  />
                  <rect
                    x={cx - bodyW / 2}
                    y={top}
                    width={bodyW}
                    height={h}
                    fill={color}
                    stroke={color}
                    strokeWidth="1"
                  />
                </g>
              );
            })}

          {/* MA(5) Overlay Line */}
          {showMA5 && candles.length > 1 && (
            <polyline
              fill="none"
              stroke="var(--accent-amber)"
              strokeWidth="1.6"
              strokeDasharray="5 3"
              points={ma5Points}
            />
          )}

          {/* Interactive Crosshair */}
          {hoverIdx !== null && inspectedCandle && (
            <g pointerEvents="none">
              <line
                x1={xForIndex(hoverIdx)}
                y1={PLOT_TOP}
                x2={xForIndex(hoverIdx)}
                y2={PLOT_BOTTOM}
                stroke="var(--text-secondary)"
                strokeWidth="1"
                strokeDasharray="3 3"
              />
              <line
                x1={PLOT_LEFT}
                y1={yForVal(inspectedCandle.close)}
                x2={PLOT_RIGHT}
                y2={yForVal(inspectedCandle.close)}
                stroke="var(--text-secondary)"
                strokeWidth="1"
                strokeDasharray="3 3"
              />
              <rect
                x={PLOT_RIGHT + 2}
                y={Math.max(PLOT_TOP, Math.min(PLOT_BOTTOM - 20, yForVal(inspectedCandle.close) - 10))}
                width="104"
                height="20"
                fill="var(--text-primary)"
              />
              <text
                x={PLOT_RIGHT + 8}
                y={Math.max(PLOT_TOP + 14, Math.min(PLOT_BOTTOM - 5, yForVal(inspectedCandle.close) + 4))}
                fontSize="11.5"
                fontWeight="700"
                fill="var(--bg-surface)"
                className="money-num"
              >
                {formatVND(inspectedCandle.close, { compact: true, masked })}
              </text>
            </g>
          )}

          {/* Latest Price Tag on Right Axis (TradingView signature) */}
          {latestCandle && hoverIdx === null && (
            <g>
              <rect
                x={PLOT_RIGHT + 2}
                y={Math.max(PLOT_TOP, Math.min(PLOT_BOTTOM - 20, latestY - 10))}
                width="104"
                height="20"
                fill="var(--accent-primary)"
              />
              <text
                x={PLOT_RIGHT + 8}
                y={Math.max(PLOT_TOP + 14, Math.min(PLOT_BOTTOM - 5, latestY + 4))}
                fontSize="11.5"
                fontWeight="700"
                fill="#FFFFFF"
                className="money-num"
              >
                {formatVND(latestCandle.close, { compact: true, masked })}
              </text>
            </g>
          )}
        </svg>
      </div>

      <div className="tv-footnote">
        <span>
          Di chuột hoặc chạm kéo trên biểu đồ để soi giá Mở / Cao / Thấp / Đóng (OHLC).
          Số dư có sẵn đầu kỳ được tính là mốc nền, chỉ dòng tiền thực tế &amp; định giá thị trường tạo nến biến động.
        </span>
        <span className="money-num" style={{ whiteSpace: 'nowrap' }}>
          Biên độ: {formatVND(minY, { compact: true, masked })} – {formatVND(maxY, { compact: true, masked })}
        </span>
      </div>
    </section>
  );
}
