import { useState } from 'react';
import { formatVND } from '../core/quickParser.js';

export default function AssetAllocationDonut({
  overview,
  masked = false,
  onSelectSlice,
  onOpenOpeningModal,
  onNavigate,
}) {
  const [mode, setMode] = useState('summary'); // 'summary' | 'detail'
  const [activeId, setActiveId] = useState(null);
  const summarySlices = overview?.assetAllocationSummary || [];
  const detailSlices = overview?.assetAllocation || [];
  const slices = mode === 'summary' ? summarySlices : detailSlices;
  const totalGross = slices.reduce((s, x) => s + x.valueVnd, 0);

  const activeSlice = slices.find((s) => s.id === activeId) || null;

  // SVG Donut ring geometry
  const size = 220;
  const cx = size / 2;
  const cy = size / 2;
  const radius = 82;
  const strokeWidth = 28;
  const circumference = 2 * Math.PI * radius;

  // Compute stroke-dasharray / stroke-dashoffset segments cleanly
  const segments = [];
  let accumRatio = 0;
  for (const sl of slices) {
    const ratio = totalGross > 0 ? sl.valueVnd / totalGross : 0;
    if (ratio <= 0) continue;
    const gap = slices.length > 1 ? 2.2 : 0;
    const rawLen = ratio * circumference;
    const visibleLen = Math.max(2, rawLen - gap);
    const offset = -accumRatio * circumference;
    segments.push({
      ...sl,
      dasharray: `${visibleLen.toFixed(2)} ${(circumference - visibleLen).toFixed(2)}`,
      dashoffset: offset.toFixed(2),
    });
    accumRatio += ratio;
  }

  return (
    <section className="panel allocation-panel" aria-label="Phân bổ tổng tài sản theo nhóm">
      <div className="panel-header">
        <div>
          <h2 className="panel-title">Cơ Cấu Phân Bổ Tổng Tài Sản (Vòng Tròn &amp; Tỷ Trọng)</h2>
          <p className="panel-subtitle">
            {mode === 'summary'
              ? 'Nhóm tổng hợp trực quan: Tổng ngân hàng, ví điện tử, tiền mặt, tiết kiệm, tổng Crypto & công nợ'
              : 'Chi tiết từng tài khoản ngân hàng, ví, quỹ tiết kiệm và từng đồng coin (BTC, ETH, USDT...)'}
          </p>
        </div>
        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <div className="segmented" role="group" aria-label="Chế độ xem vòng tròn tài sản">
            <button
              type="button"
              id="donut-mode-summary"
              className={mode === 'summary' ? 'active' : ''}
              onClick={() => {
                setMode('summary');
                setActiveId(null);
              }}
            >
              Tổng hợp
            </button>
            <button
              type="button"
              id="donut-mode-detail"
              className={mode === 'detail' ? 'active' : ''}
              onClick={() => {
                setMode('detail');
                setActiveId(null);
              }}
            >
              Chi tiết
            </button>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => onNavigate?.('crypto')}
          >
            Tab Crypto →
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onOpenOpeningModal}
          >
            + Số dư có sẵn
          </button>
        </div>
      </div>

      {slices.length === 0 ? (
        <div className="empty-state">
          Chưa có tài sản nào được ghi nhận. Hãy bấm <strong>Khai báo số dư có sẵn</strong> hoặc nhập tài sản trong mục <strong>Crypto / Ví &amp; Thẻ</strong> để hiển thị biểu đồ vòng tròn phân bổ.
        </div>
      ) : (
        <div className="donut-layout">
          {/* Left: Interactive SVG Donut Ring */}
          <div className="donut-ring-box">
            <svg
              viewBox={`0 0 ${size} ${size}`}
              className="donut-svg"
              role="img"
              aria-label="Biểu đồ vòng tròn phân bổ tài sản"
              onMouseLeave={() => setActiveId(null)}
            >
              {/* Base structural track */}
              <circle
                cx={cx}
                cy={cy}
                r={radius}
                fill="none"
                stroke="var(--bg-muted)"
                strokeWidth={strokeWidth}
              />

              {/* Segments rotated -90deg so 12 o'clock is start */}
              <g transform={`rotate(-90 ${cx} ${cy})`}>
                {segments.map((seg) => {
                  const isFocused = activeId === seg.id;
                  const dimmed = activeId !== null && !isFocused;
                  return (
                    <circle
                      key={seg.id}
                      cx={cx}
                      cy={cy}
                      r={radius}
                      fill="none"
                      stroke={seg.color}
                      strokeWidth={isFocused ? strokeWidth + 5 : strokeWidth}
                      strokeDasharray={seg.dasharray}
                      strokeDashoffset={seg.dashoffset}
                      opacity={dimmed ? 0.38 : 1}
                      style={{ cursor: 'pointer', transition: 'stroke-width 0.14s ease, opacity 0.14s ease' }}
                      onMouseEnter={() => setActiveId(seg.id)}
                      onClick={() => {
                        setActiveId((prev) => (prev === seg.id ? null : seg.id));
                        onSelectSlice?.(seg);
                      }}
                    />
                  );
                })}
              </g>
            </svg>

            {/* Center Readout Overlay */}
            <div className="donut-center-label">
              {activeSlice ? (
                <>
                  <span
                    className="donut-center-dot"
                    style={{ background: activeSlice.color }}
                  />
                  <div className="donut-center-title">{activeSlice.label}</div>
                  <div className="donut-center-val money-num">
                    {formatVND(activeSlice.valueVnd, { compact: true, masked })}
                  </div>
                  <div className="donut-center-pct money-num">
                    {activeSlice.percent}% tổng TS
                  </div>
                </>
              ) : (
                <>
                  <div className="donut-center-title">Tổng Tài Sản</div>
                  <div className="donut-center-val money-num" id="donut-total-assets">
                    {formatVND(totalGross, { compact: true, masked })}
                  </div>
                  <div className="donut-center-pct money-num">
                    {slices.length} {mode === 'summary' ? 'nhóm tài sản' : 'khoản tài sản'}
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Right: Color-Coded Asset Legend Table */}
          <div className="donut-legend-list" id="asset-allocation-legend">
            {slices.map((sl) => {
              const isFocused = activeId === sl.id;
              return (
                <button
                  key={sl.id}
                  type="button"
                  className={`donut-legend-row ${isFocused ? 'active' : ''}`}
                  onMouseEnter={() => setActiveId(sl.id)}
                  onMouseLeave={() => setActiveId(null)}
                  onClick={() => onSelectSlice?.(sl)}
                >
                  <span
                    className="legend-swatch-sq"
                    style={{ background: sl.color }}
                    aria-hidden="true"
                  />
                  <div className="legend-info">
                    <div className="legend-name">{sl.label}</div>
                    <div className="legend-sub money-num">{sl.sublabel}</div>
                  </div>
                  <div className="legend-nums">
                    <div className="money-num" style={{ fontWeight: 700, fontSize: '0.84rem' }}>
                      {formatVND(sl.valueVnd, { masked })}
                    </div>
                    <div className="legend-pct-bar">
                      <div className="progress-track" style={{ height: 4, width: 54 }}>
                        <div
                          className="progress-fill"
                          style={{
                            width: `${Math.min(100, sl.percent)}%`,
                            background: sl.color,
                          }}
                        />
                      </div>
                      <span className="money-num" style={{ fontSize: '0.73rem', fontWeight: 700 }}>
                        {sl.percent}%
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}

            {overview.totalLiabilities > 0 && (
              <div className="donut-liability-foot">
                <span>Trừ dư nợ thẻ &amp; phải trả:</span>
                <strong className="money-num text-out">
                  -{formatVND(overview.totalLiabilities, { masked })}
                </strong>
                <span>→ Tài sản ròng:</span>
                <strong className="money-num text-accent">
                  {formatVND(overview.netWorth, { masked })}
                </strong>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
