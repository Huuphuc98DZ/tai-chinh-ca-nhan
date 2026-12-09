import { formatUsdt } from '../core/cryptoMarket.js';
import { formatVND } from '../core/quickParser.js';
import AssetAllocationDonut from './AssetAllocationDonut.jsx';
import { IconBot, IconChart, IconCrypto, IconReceivables } from './Icons.jsx';
import TradingChart from './TradingChart.jsx';

const KIND_BADGE = {
  income: { label: 'Thu', cls: 'badge-in', sign: '+' },
  expense: { label: 'Chi', cls: 'badge-out', sign: '-' },
  transfer: { label: 'Chuyển ví', cls: 'badge-neutral', sign: '' },
  card_payment: { label: 'Trả sao kê', cls: 'badge-amber', sign: '' },
  investment_in: { label: 'Nạp tích lũy', cls: 'badge-terracotta', sign: '' },
  investment_out: { label: 'Rút tích lũy', cls: 'badge-rose', sign: '' },
  debt_out: { label: 'Cho vay/Trả nợ', cls: 'badge-neutral', sign: '' },
  debt_in: { label: 'Thu nợ/Đi vay', cls: 'badge-in', sign: '' },
};

export default function DashboardView({
  state,
  overview,
  masked,
  marketCtx,
  chartScope,
  onChartScopeChange,
  onSelectAllocationSlice,
  onOpenOpeningModal,
  onDismissOpeningBanner,
  onPayBill,
  onPayInstallment,
  onNavigate,
  onOpenCardSettle,
  onAskAiInspect,
}) {
  const walletMap = new Map((state.wallets || []).map((w) => [w.id, w.name]));
  const catMap = new Map((state.categories || []).map((c) => [c.id, c.name]));

  const recentTx = (state.transactions || []).slice(0, 7);
  const activeCardsWithDebt = (state.wallets || []).filter(
    (w) => w.type === 'credit' && (Number(w.currentDebt) || 0) > 0
  );
  const showOpeningBanner =
    !state.settings?.openingSetupDismissed &&
    overview.netWorth === 0 &&
    (state.transactions || []).length === 0;

  return (
    <div>
      {/* First-run Opening Balances Banner (Pre-existing savings != current month inflow) */}
      {showOpeningBanner && (
        <section className="opening-banner" aria-label="Khai báo số dư có sẵn ban đầu">
          <div>
            <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>
              Bước đầu: Khai báo khoản Tiết kiệm &amp; Số dư Ngân hàng có sẵn từ trước
            </div>
            <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: 2 }}>
              Tiền đã tích lũy trước đó (Ví linh hoạt MoMo, Crypto, số dư ngân hàng...) nên khai báo là{' '}
              <strong>Số dư đầu kỳ</strong> để cộng vào Tài sản ròng mà <strong>KHÔNG</strong> bị tính là dòng tiền thu nhập tháng này.
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.45rem', flexShrink: 0, flexWrap: 'wrap' }}>
            <button
              type="button"
              id="open-opening-setup-btn"
              className="btn btn-primary btn-sm"
              onClick={onOpenOpeningModal}
            >
              Khai báo Số dư Có Sẵn
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={onDismissOpeningBanner}
            >
              Ẩn nhắc
            </button>
          </div>
        </section>
      )}

      {/* Hero Net Worth Architectural Panel */}
      <section className="hero-panel" aria-label="Tổng tài sản ròng">
        <div>
          <div className="hero-eyebrow">Tổng Tài Sản Ròng Thực Tế (Net Worth)</div>
          <div className="hero-networth money-num" id="hero-net-worth-value">
            {formatVND(overview.netWorth, { masked })}
          </div>
          <p style={{ fontSize: '0.8rem', color: 'var(--text-hero-muted)', marginTop: '0.42rem' }}>
            Bằng tổng Thanh khoản + Tiết kiệm + Crypto (5 sàn CEX) + Phải thu trừ Dư nợ thẻ &amp; Vay
          </p>
          <div style={{ display: 'flex', gap: '0.45rem', marginTop: '0.75rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              id="hero-opening-balance-btn"
              className="btn btn-sm hero-action-btn"
              onClick={onOpenOpeningModal}
            >
              + Khai báo số dư có sẵn
            </button>
            <button
              type="button"
              className="btn btn-sm hero-action-btn"
              onClick={() => onNavigate?.('crypto')}
            >
              <IconCrypto size={14} /> Danh mục Crypto (5 CEX)
            </button>
            <button
              type="button"
              id="hero-open-receivables-btn"
              className="btn btn-sm hero-action-btn"
              onClick={() => onNavigate?.('receivables')}
            >
              <IconReceivables size={14} /> Công Nợ &amp; Dự Án
            </button>
            <button
              type="button"
              id="hero-open-ai-btn"
              className="btn btn-sm hero-action-btn"
              onClick={() => onNavigate?.('assistant')}
            >
              <IconBot size={14} /> Trợ lý AI &amp; Quét ảnh
            </button>
            <button
              type="button"
              className="btn btn-sm hero-action-btn"
              onClick={() => onChartScopeChange?.('all_networth')}
            >
              <IconChart size={14} /> Biểu đồ Tổng thể
            </button>
          </div>
        </div>

        <div className="hero-breakdown">
          <div>
            <div className="hero-stat-label">Thanh khoản Ngân hàng &amp; Ví</div>
            <div className="hero-stat-val money-num">
              {formatVND(overview.liquidCash, { masked })}
            </div>
          </div>
          <div>
            <div className="hero-stat-label">Đầu tư &amp; Tiết kiệm (+Crypto CEX)</div>
            <div className="hero-stat-val money-num">
              {formatVND(overview.investmentTotalValue, { masked })}
              {overview.cryptoMetrics?.hasHoldings && !masked && (
                <span style={{ fontSize: '0.72rem', opacity: 0.85, display: 'block' }}>
                  Crypto: {formatUsdt(overview.cryptoMetrics.totalValueUsdt)} USDT
                </span>
              )}
            </div>
          </div>
          <div
            style={{ cursor: 'pointer' }}
            title="Bấm để mở tab Công Nợ & Dự Án"
            onClick={() => onNavigate?.('receivables')}
          >
            <div className="hero-stat-label">Phải thu Công nợ (+Dự án chờ thu)</div>
            <div className="hero-stat-val money-num">
              {formatVND(overview.receivableRemaining, { masked })}
              {overview.sideProjectsReceivableTotal > 0 && !masked && (
                <span style={{ fontSize: '0.73rem', opacity: 0.9, display: 'block' }}>
                  +{formatVND(overview.sideProjectsReceivableTotal, { compact: true })} dự án chưa thu
                </span>
              )}
            </div>
          </div>
          <div>
            <div className="hero-stat-label">Dư nợ Thẻ tín dụng &amp; Phải trả</div>
            <div className="hero-stat-val money-num">
              {formatVND(overview.totalLiabilities, { masked })}
            </div>
          </div>
        </div>
      </section>

      {/* Net Worth Donut Ring Allocation Panel (VND Bank/Cash, Savings, USDT, BTC, ETH...) */}
      <div style={{ marginBottom: '1.2rem' }}>
        <AssetAllocationDonut
          overview={overview}
          masked={masked}
          onSelectSlice={onSelectAllocationSlice}
          onOpenOpeningModal={onOpenOpeningModal}
          onNavigate={onNavigate}
        />
      </div>

      {/* Active Cycle Cashflow Summary */}
      <section className="grid-3" aria-label="Dòng tiền trong kỳ">
        <article className="panel">
          <div className="metric-label">Tổng Dòng Tiền VÀO ({overview.window.label})</div>
          <div className="metric-value money-num text-in" id="kpi-cycle-income">
            {formatVND(overview.cycleIncome, { masked, showSign: true })}
          </div>
          <div className="metric-foot">Kỳ tính: {overview.window.subLabel}</div>
        </article>

        <article className="panel">
          <div className="metric-label">Tổng Dòng Tiền RA ({overview.window.label})</div>
          <div className="metric-value money-num text-out" id="kpi-cycle-expense">
            {formatVND(overview.cycleExpense, { masked })}
          </div>
          <div className="metric-foot">
            Thiết yếu {formatVND(overview.pillars.essential.amount, { masked, compact: true })} • Linh hoạt{' '}
            {formatVND(overview.pillars.flexible.amount, { masked, compact: true })}
          </div>
        </article>

        <article className="panel">
          <div className="metric-label">Thặng Dư &amp; Tỷ Lệ Tích Lũy Kỳ Này</div>
          <div
            className={`metric-value money-num ${
              overview.cycleNetCashflow >= 0 ? 'text-accent' : 'text-out'
            }`}
            id="kpi-cycle-net"
          >
            {formatVND(overview.cycleNetCashflow, { masked, showSign: true })}
          </div>
          <div className="metric-foot">
            Tỷ lệ giữ lại: <strong>{overview.savingsRate}%</strong> • Đã rót đầu tư:{' '}
            {formatVND(overview.cycleNetInvested, { masked, compact: true })}
          </div>
        </article>
      </section>

      {/* TradingView-style Candlestick & Line Chart (Overall + Per-Account Tracking) */}
      <div style={{ marginBottom: '1.25rem' }}>
        <TradingChart
          state={state}
          masked={masked}
          marketCtx={marketCtx}
          scopeId={chartScope}
          onScopeChange={onChartScopeChange}
          onAskAiInspect={onAskAiInspect}
        />
      </div>

      {/* 3 Pillars Hybrid Budget & Actionable Upcoming Reminders */}
      <div className="grid-2">
        <section className="panel">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Cấu Trúc 3 Trụ Cột Ngân Sách</h2>
              <p className="panel-subtitle">Đối chiếu chi tiêu thực tế với tỷ lệ mục tiêu kỳ này</p>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => onNavigate('cashflow')}
            >
              Chi tiết hạn mức →
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.95rem' }}>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.83rem', marginBottom: '0.32rem' }}>
                <span>
                  <strong>1. Chi thiết yếu &amp; Cố định</strong>{' '}
                  <span style={{ color: 'var(--text-tertiary)' }}>
                    (Mục tiêu {overview.pillars.essential.target}%)
                  </span>
                </span>
                <span className="money-num">
                  {formatVND(overview.pillars.essential.amount, { masked })} ({overview.pillars.essential.percent}%)
                </span>
              </div>
              <div className="progress-track">
                <div
                  className={`progress-fill ${
                    overview.pillars.essential.percent > overview.pillars.essential.target
                      ? 'warning'
                      : ''
                  }`}
                  style={{ width: `${Math.min(100, overview.pillars.essential.percent)}%` }}
                />
              </div>
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.83rem', marginBottom: '0.32rem' }}>
                <span>
                  <strong>2. Chi linh hoạt &amp; Cá nhân</strong>{' '}
                  <span style={{ color: 'var(--text-tertiary)' }}>
                    (Mục tiêu {overview.pillars.flexible.target}%)
                  </span>
                </span>
                <span className="money-num">
                  {formatVND(overview.pillars.flexible.amount, { masked })} ({overview.pillars.flexible.percent}%)
                </span>
              </div>
              <div className="progress-track">
                <div
                  className={`progress-fill rose ${
                    overview.pillars.flexible.percent > overview.pillars.flexible.target ? 'over' : ''
                  }`}
                  style={{ width: `${Math.min(100, overview.pillars.flexible.percent)}%` }}
                />
              </div>
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.83rem', marginBottom: '0.32rem' }}>
                <span>
                  <strong>3. Tích lũy (Tiết kiệm &amp; Đầu tư)</strong>{' '}
                  <span style={{ color: 'var(--text-tertiary)' }}>
                    (Mục tiêu ≥ {overview.pillars.savings.target}%)
                  </span>
                </span>
                <span className="money-num text-in">
                  {formatVND(overview.pillars.savings.amount, { masked })} ({overview.pillars.savings.percent}%)
                </span>
              </div>
              <div className="progress-track">
                <div
                  className="progress-fill safe"
                  style={{ width: `${Math.min(100, overview.pillars.savings.percent)}%` }}
                />
              </div>
            </div>
          </div>
        </section>

        <section className="panel">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Nhắc Việc &amp; Dòng Tiền Cần Chú Ý</h2>
              <p className="panel-subtitle">Sao kê thẻ, trả góp, hóa đơn cố định &amp; dự án chờ thu</p>
            </div>
          </div>

          {activeCardsWithDebt.length === 0 &&
          overview.unpaidBills.length === 0 &&
          overview.dueInstallments.length === 0 &&
          overview.sideProjectsReceivableTotal === 0 ? (
            <div className="empty-state">
              Không có hóa đơn quá hạn hay dư nợ thẻ cần xử lý trong kỳ này.
            </div>
          ) : (
            <div className="divide-list">
              {activeCardsWithDebt.map((card) => (
                <div className="list-row" key={card.id}>
                  <div className="row-main">
                    <div className="row-title">{card.name}</div>
                    <div className="row-meta">
                      <span className="badge badge-amber">
                        Sao kê ngày {card.statementDay} • Hạn TT ngày {card.dueDay}
                      </span>
                    </div>
                  </div>
                  <div className="row-right">
                    <strong className="money-num text-out">
                      {formatVND(card.currentDebt, { masked })}
                    </strong>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => onOpenCardSettle(card.id)}
                    >
                      Trả sao kê
                    </button>
                  </div>
                </div>
              ))}

              {overview.dueInstallments.map((inst) => (
                <div className="list-row" key={inst.id}>
                  <div className="row-main">
                    <div className="row-title">Trả góp: {inst.title}</div>
                    <div className="row-meta">
                      <span>
                        Kỳ {inst.paidMonths + 1}/{inst.totalMonths}
                      </span>
                    </div>
                  </div>
                  <div className="row-right">
                    <span className="money-num">{formatVND(inst.monthlyAmount, { masked })}</span>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => onPayInstallment(inst.id)}
                    >
                      Ghi kỳ này
                    </button>
                  </div>
                </div>
              ))}

              {overview.unpaidBills.map((bill) => (
                <div className="list-row" key={bill.id}>
                  <div className="row-main">
                    <div className="row-title">{bill.title}</div>
                    <div className="row-meta">
                      <span>Định kỳ ngày {bill.dueDay} hàng tháng</span>
                    </div>
                  </div>
                  <div className="row-right">
                    <span className="money-num">{formatVND(bill.amount, { masked })}</span>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => onPayBill(bill.id)}
                    >
                      Đã trả
                    </button>
                  </div>
                </div>
              ))}

              {overview.sideProjectsReceivableTotal > 0 && (
                <div className="list-row">
                  <div className="row-main">
                    <div className="row-title">Dự án làm thêm ngoài đang chờ thu</div>
                    <div className="row-meta">
                      <span>
                        {overview.sideProjectsSummary.filter((p) => p.metrics.remainingAmount > 0).length} dự án còn công nợ phải thu
                      </span>
                    </div>
                  </div>
                  <div className="row-right">
                    <strong className="money-num text-in">
                      {formatVND(overview.sideProjectsReceivableTotal, { masked })}
                    </strong>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => onNavigate('wealth')}
                    >
                      Xem →
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Category Budget Alerts + Recent Activity */}
      <div className="grid-2">
        <section className="panel">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Tiến Độ Hạn Mức Danh Mục</h2>
              <p className="panel-subtitle">Cảnh báo sớm khi chạm mốc 80% và 100% trần tháng</p>
            </div>
          </div>
          <div className="divide-list">
            {overview.categoryBudgets
              .filter((c) => c.monthlyCap > 0 || c.spent > 0)
              .slice(0, 6)
              .map((cat) => (
                <div className="list-row" key={cat.id} style={{ flexDirection: 'column', alignItems: 'stretch', gap: '0.38rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.85rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                      <strong>{cat.name}</strong>
                      {cat.status === 'over' && <span className="badge badge-out">Vượt trần</span>}
                      {cat.status === 'warning' && <span className="badge badge-amber">Chạm {cat.usagePercent}%</span>}
                    </div>
                    <span className="money-num" style={{ fontSize: '0.82rem' }}>
                      {formatVND(cat.spent, { masked })} / {formatVND(cat.monthlyCap, { masked, compact: true })}
                    </span>
                  </div>
                  <div className="progress-track">
                    <div
                      className={`progress-fill ${cat.status}`}
                      style={{ width: `${Math.min(100, cat.usagePercent)}%` }}
                    />
                  </div>
                </div>
              ))}
          </div>
        </section>

        <section className="panel">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Dòng Tiền Phát Sinh Gần Nhất</h2>
              <p className="panel-subtitle">Truy xuất toàn bộ lịch sử tại mục Sổ Thu Chi</p>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => onNavigate('cashflow')}
            >
              Tất cả →
            </button>
          </div>

          {recentTx.length === 0 ? (
            <div className="empty-state">
              Chưa có giao dịch nào. Hãy thử gõ nhanh ở thanh phía trên (ví dụ: &ldquo;cafe 35k momo&rdquo;)!
            </div>
          ) : (
            <div className="divide-list">
              {recentTx.map((tx) => {
                const meta = KIND_BADGE[tx.kind] || KIND_BADGE.expense;
                return (
                  <div className="list-row" key={tx.id}>
                    <div className="row-main">
                      <div className="row-title">{tx.note || catMap.get(tx.categoryId) || meta.label}</div>
                      <div className="row-meta">
                        <span className={`badge ${meta.cls}`}>{meta.label}</span>
                        <span>{tx.date}</span>
                        <span>•</span>
                        <span>{walletMap.get(tx.walletId) || 'Ví'}</span>
                      </div>
                    </div>
                    <div className="row-right">
                      <strong
                        className={`money-num ${
                          tx.kind === 'income'
                            ? 'text-in'
                            : tx.kind === 'expense'
                            ? 'text-out'
                            : ''
                        }`}
                      >
                        {meta.sign}
                        {formatVND(tx.amount, { masked })}
                      </strong>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
