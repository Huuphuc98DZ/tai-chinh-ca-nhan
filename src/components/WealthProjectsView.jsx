import { useState } from 'react';
import { getTodayISO } from '../core/financeEngine.js';
import { formatVND, parseShorthandAmount } from '../core/quickParser.js';
import { IconChart, IconReceivables } from './Icons.jsx';

function Sparkline({ history }) {
  const points = [...(history || [])]
    .slice(0, 10)
    .reverse()
    .map((h) => Number(h.valueAfter) || 0);
  if (points.length < 2) return null;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = Math.max(1, max - min);
  const w = 130;
  const h = 34;
  const coords = points
    .map((val, idx) => {
      const x = (idx / (points.length - 1)) * (w - 8) + 4;
      const y = h - 5 - ((val - min) / span) * (h - 10);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <polyline
        fill="none"
        stroke="var(--accent-primary)"
        strokeWidth="2"
        strokeLinecap="square"
        strokeLinejoin="miter"
        points={coords}
      />
    </svg>
  );
}

export default function WealthProjectsView({
  state,
  overview,
  masked,
  onAddTransaction,
  onUpsertInvestment,
  onSetInvestmentOpening,
  onUpdateValuation,
  onInspectChart,
  onOpenCryptoTab,
  onOpenReceivablesTab,
}) {
  const liquidWallets = (state.wallets || []).filter((w) => w.type !== 'credit');

  // Investment modal state
  const [invModal, setInvModal] = useState(null); // { mode: 'in' | 'out' | 'val' | 'opening' | 'new', item }
  const [invAmt, setInvAmt] = useState('');
  const [invPrincipalOverride, setInvPrincipalOverride] = useState('');
  const [invWalletId, setInvWalletId] = useState(liquidWallets[0]?.id || '');
  const [invDate, setInvDate] = useState(getTodayISO());
  const [invNote, setInvNote] = useState('');
  const [newInvName, setNewInvName] = useState('');

  function openInvAction(mode, item = null) {
    setInvModal({ mode, item });
    setInvDate(getTodayISO());
    setInvNote('');
    setInvWalletId(liquidWallets[0]?.id || '');
    if (mode === 'val' && item) {
      setInvAmt(String(item.currentValue || 0));
      setInvPrincipalOverride(String(item.netPrincipal || 0));
    } else if (mode === 'opening' && item) {
      setInvPrincipalOverride(item.netPrincipal ? String(item.netPrincipal) : '');
      setInvAmt(item.currentValue ? String(item.currentValue) : '');
    } else {
      setInvAmt('');
      setInvPrincipalOverride('');
    }
    setNewInvName('');
  }

  function handleInvSubmit(e) {
    e.preventDefault();
    if (!invModal) return;

    if (invModal.mode === 'new') {
      if (!newInvName.trim()) return;
      const initAmt = parseShorthandAmount(invAmt) ?? 0;
      onUpsertInvestment({
        name: newInvName.trim(),
        note: invNote,
        netPrincipal: initAmt,
        currentValue: initAmt,
      });
      setInvModal(null);
      return;
    }

    if (invModal.mode === 'opening') {
      const cleanPrincipal = parseShorthandAmount(invPrincipalOverride) ?? 0;
      const cleanVal =
        invAmt.trim() !== '' ? parseShorthandAmount(invAmt) ?? cleanPrincipal : cleanPrincipal;
      onSetInvestmentOpening?.({
        investmentId: invModal.item.id,
        principal: cleanPrincipal,
        currentValue: cleanVal,
        date: invDate,
        note: invNote,
      });
      setInvModal(null);
      return;
    }

    const parsed = parseShorthandAmount(invAmt);
    if (invModal.mode === 'val') {
      const cleanVal = parsed ?? 0;
      const cleanPrincipal =
        invPrincipalOverride !== '' ? parseShorthandAmount(invPrincipalOverride) : undefined;
      onUpdateValuation({
        investmentId: invModal.item.id,
        currentValue: cleanVal,
        netPrincipalOverride: cleanPrincipal,
        date: invDate,
        note: invNote,
      });
      setInvModal(null);
      return;
    }

    if (!parsed || parsed <= 0 || !invWalletId) return;
    onAddTransaction({
      kind: invModal.mode === 'in' ? 'investment_in' : 'investment_out',
      amount: parsed,
      walletId: invWalletId,
      linkedEntityId: invModal.item.id,
      date: invDate,
      note:
        invNote.trim() ||
        (invModal.mode === 'in'
          ? `Nạp vào ${invModal.item.name}`
          : `Rút từ ${invModal.item.name}`),
    });
    setInvModal(null);
  }

  return (
    <div>
      {/* Shortcut banner pointing to dedicated Công Nợ & Dự Án tab */}
      {onOpenReceivablesTab && (
        <div
          className="notice-box accent"
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.6rem',
            flexWrap: 'wrap',
            marginBottom: '1rem',
          }}
        >
          <span style={{ fontSize: '0.82rem' }}>
            <strong>Dự án làm thêm &amp; Cho vay / Đi vay</strong> đã được tách sang tab riêng{' '}
            <strong>Công Nợ &amp; Dự Án</strong> (chờ thu:{' '}
            <strong className="money-num">
              {formatVND(overview.totalPendingReceivables || 0, { masked })}
            </strong>
            ).
          </span>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={onOpenReceivablesTab}
          >
            <IconReceivables size={14} /> Mở Tab Công Nợ &amp; Dự Án →
          </button>
        </div>
      )}

      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '0.75rem',
          marginBottom: '1rem',
        }}
      >
        <div>
          <h2 className="panel-title">Danh Mục Tiết Kiệm &amp; Đầu Tư ({overview.investmentsSummary.length})</h2>
          <p className="panel-subtitle">
            Theo dõi vốn gốc ròng, giá trị thực tế và khai báo khoản tiết kiệm có sẵn (đầu kỳ)
          </p>
        </div>
        <button
          type="button"
          id="add-investment-channel-btn"
          className="btn btn-primary btn-sm"
          onClick={() => openInvAction('new')}
        >
          + Thêm quỹ tích lũy
        </button>
      </div>

      <section className="grid-3">
        <article className="panel">
          <div className="metric-label">Tổng Vốn Ròng Đang Bỏ Vào</div>
          <div className="metric-value money-num">
            {formatVND(overview.investmentNetPrincipal, { masked })}
          </div>
          <div className="metric-foot">Tổng tiền VND chuyển vào trừ phần đã rút</div>
        </article>
        <article className="panel">
          <div className="metric-label">Tổng Giá Trị Thực Tế Hiện Tại</div>
          <div className="metric-value money-num text-accent">
            {formatVND(overview.investmentTotalValue, { masked })}
          </div>
          <div className="metric-foot">Cộng trực tiếp vào Tài sản ròng (Net Worth)</div>
        </article>
        <article className="panel">
          <div className="metric-label">Tổng Lãi / Lỗ Tạm Tính (PnL)</div>
          <div
            className={`metric-value money-num ${
              overview.investmentTotalPnL >= 0 ? 'text-in' : 'text-out'
            }`}
          >
            {formatVND(overview.investmentTotalPnL, { masked, showSign: true })}
          </div>
          <div className="metric-foot">
            Hiệu suất tổng:{' '}
            <strong>
              {overview.investmentRoiPercent >= 0 ? '+' : ''}
              {overview.investmentRoiPercent}%
            </strong>
          </div>
        </article>
      </section>

      <div className="grid-2">
        {overview.investmentsSummary.map((inv) => (
          <section className="panel" key={inv.id}>
            <div className="panel-header">
              <div>
                <h2 className="panel-title">{inv.name}</h2>
                <p className="panel-subtitle">{inv.note || 'Theo dõi thuần dòng tiền VND'}</p>
              </div>
              <Sparkline history={inv.history} />
            </div>

            {inv.id === 'inv_crypto' && onOpenCryptoTab && (
              <div
                className="notice-box accent"
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '0.5rem',
                  flexWrap: 'wrap',
                  marginBottom: '0.8rem',
                }}
              >
                <span style={{ fontSize: '0.78rem' }}>
                  {overview.cryptoMetrics?.hasHoldings
                    ? 'Danh mục Crypto đang tự động cập nhật giá trực tiếp 5 sàn CEX ở Tab Crypto riêng.'
                    : 'Muốn quản lý từng Coin (BTC, ETH, SOL, USDT...), biểu đồ nến CEX & quét ảnh chụp lệnh sàn?'}
                </span>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={onOpenCryptoTab}
                >
                  Mở Tab Crypto (5 CEX) →
                </button>
              </div>
            )}

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                gap: '0.75rem',
                padding: '0.8rem',
                background: 'var(--bg-muted)',
                border: '1px solid var(--border-subtle)',
                marginBottom: '0.95rem',
              }}
            >
              <div>
                <div style={{ fontSize: '0.74rem', color: 'var(--text-tertiary)' }}>Vốn gốc ròng</div>
                <div className="money-num" style={{ fontWeight: 700, fontSize: '0.95rem', marginTop: 2 }}>
                  {formatVND(inv.netPrincipal, { masked })}
                </div>
              </div>
              <div>
                <div style={{ fontSize: '0.74rem', color: 'var(--text-tertiary)' }}>Giá trị hiện tại</div>
                <div className="money-num text-accent" style={{ fontWeight: 700, fontSize: '0.95rem', marginTop: 2 }}>
                  {formatVND(inv.currentValue, { masked })}
                </div>
              </div>
              <div>
                <div style={{ fontSize: '0.74rem', color: 'var(--text-tertiary)' }}>
                  Lãi / Lỗ ({inv.roiPercent}%)
                </div>
                <div
                  className={`money-num ${inv.pnl >= 0 ? 'text-in' : 'text-out'}`}
                  style={{ fontWeight: 700, fontSize: '0.95rem', marginTop: 2 }}
                >
                  {formatVND(inv.pnl, { masked, showSign: true })}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                id={`inv-opening-${inv.id}`}
                className="btn btn-secondary btn-sm"
                onClick={() => openInvAction('opening', inv)}
              >
                Số dư có sẵn (Đầu kỳ)
              </button>
              <button
                type="button"
                id={`inv-deposit-${inv.id}`}
                className="btn btn-primary btn-sm"
                onClick={() => openInvAction('in', inv)}
              >
                + Nạp từ Ví
              </button>
              <button
                type="button"
                id={`inv-withdraw-${inv.id}`}
                className="btn btn-secondary btn-sm"
                onClick={() => openInvAction('out', inv)}
              >
                Rút về Ví
              </button>
              <button
                type="button"
                id={`inv-val-${inv.id}`}
                className="btn btn-secondary btn-sm"
                onClick={() => openInvAction('val', inv)}
              >
                Cập nhật giá trị
              </button>
              <button
                type="button"
                id={`chart-inv-${inv.id}`}
                className="btn btn-secondary btn-sm"
                title={`Xem biểu đồ nến & đường riêng của ${inv.name}`}
                onClick={() => onInspectChart?.(`inv:${inv.id}`)}
              >
                <IconChart size={14} /> Biểu đồ
              </button>
            </div>

            {(inv.history || []).length > 0 && (
              <div
                className="divide-list"
                style={{
                  marginTop: '0.85rem',
                  borderTop: '1px solid var(--border-subtle)',
                  paddingTop: '0.45rem',
                }}
              >
                {(inv.history || []).slice(0, 3).map((h) => (
                  <div className="list-row" key={h.id} style={{ padding: '0.42rem 0' }}>
                    <div className="row-main">
                      <div style={{ fontSize: '0.8rem', fontWeight: 500 }}>{h.note}</div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)' }}>{h.date}</div>
                    </div>
                    <div className="money-num" style={{ fontSize: '0.8rem', fontWeight: 600 }}>
                      {formatVND(h.valueAfter, { masked })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        ))}
      </div>

      {/* MODAL: INVESTMENT ACTION */}
      {invModal && (
        <div className="modal-backdrop" onClick={() => setInvModal(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="panel-header">
              <h2 className="panel-title">
                {invModal.mode === 'new'
                  ? 'Thêm Quỹ Tiết Kiệm / Kênh Đầu Tư Mới'
                  : invModal.mode === 'opening'
                  ? `Khai Báo Số Dư Có Sẵn — ${invModal.item.name}`
                  : invModal.mode === 'val'
                  ? `Cập Nhật Giá Trị — ${invModal.item.name}`
                  : invModal.mode === 'in'
                  ? `Nạp Tiền Vào ${invModal.item.name}`
                  : `Rút Tiền Từ ${invModal.item.name}`}
              </h2>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setInvModal(null)}>
                Đóng
              </button>
            </div>

            {invModal.mode === 'opening' && (
              <div className="notice-box" style={{ marginBottom: '0.85rem' }}>
                <strong>Khoản tiết kiệm / đầu tư có sẵn từ trước:</strong> Ghi nhận thẳng vào tài sản sẵn có (đầu kỳ) —{' '}
                <strong>KHÔNG</strong> trừ tiền từ ví ngân hàng và <strong>KHÔNG</strong> tính là dòng tiền thu nhập tháng này.
              </div>
            )}

            <form onSubmit={handleInvSubmit} className="form-grid">
              {invModal.mode === 'new' && (
                <div className="form-field full">
                  <label htmlFor="inv-new-name">Tên kênh đầu tư / tiết kiệm</label>
                  <input
                    id="inv-new-name"
                    type="text"
                    className="input"
                    placeholder="Ví dụ: Sổ tiết kiệm Ngân hàng, Quỹ dự phòng..."
                    value={newInvName}
                    onChange={(e) => setNewInvName(e.target.value)}
                  />
                </div>
              )}

              {invModal.mode === 'opening' ? (
                <>
                  <div className="form-field full">
                    <label htmlFor="inv-principal-input">
                      Số vốn gốc tiết kiệm / đầu tư đã có sẵn từ trước (VND)
                    </label>
                    <input
                      id="inv-principal-input"
                      type="text"
                      className="input money-num"
                      autoFocus
                      placeholder="Ví dụ: 35tr hoặc 40.000.000"
                      value={invPrincipalOverride}
                      onChange={(e) => setInvPrincipalOverride(e.target.value)}
                    />
                  </div>
                  <div className="form-field full">
                    <label htmlFor="inv-amount-input">
                      Giá trị hiện tại đang có (để trống nếu bằng vốn gốc)
                    </label>
                    <input
                      id="inv-amount-input"
                      type="text"
                      className="input money-num"
                      placeholder="Ví dụ: 36tr5 (nếu đã có sẵn lãi từ trước)"
                      value={invAmt}
                      onChange={(e) => setInvAmt(e.target.value)}
                    />
                  </div>
                </>
              ) : (
                <>
                  <div className="form-field full">
                    <label htmlFor="inv-amount-input">
                      {invModal.mode === 'val'
                        ? 'Tổng giá trị thực tế hiện tại đang có (VND)'
                        : invModal.mode === 'new'
                        ? 'Số vốn có sẵn từ trước (VND - đầu kỳ, không tính thu nhập tháng này)'
                        : 'Số tiền VND'}
                    </label>
                    <input
                      id="inv-amount-input"
                      type="text"
                      className="input money-num"
                      autoFocus
                      placeholder="Ví dụ: 35tr hoặc 35.400.000"
                      value={invAmt}
                      onChange={(e) => setInvAmt(e.target.value)}
                    />
                  </div>

                  {invModal.mode === 'val' && (
                    <div className="form-field full">
                      <label htmlFor="inv-principal-input">
                        Tổng vốn gốc ròng đã bỏ vào (giữ nguyên trừ khi cần hiệu chỉnh)
                      </label>
                      <input
                        id="inv-principal-input"
                        type="text"
                        className="input money-num"
                        value={invPrincipalOverride}
                        onChange={(e) => setInvPrincipalOverride(e.target.value)}
                      />
                    </div>
                  )}
                </>
              )}

              {(invModal.mode === 'in' || invModal.mode === 'out') && (
                <div className="form-field">
                  <label htmlFor="inv-wallet-select">
                    {invModal.mode === 'in' ? 'Trích từ tài khoản / ví' : 'Rút về tài khoản / ví'}
                  </label>
                  <select
                    id="inv-wallet-select"
                    className="select"
                    value={invWalletId}
                    onChange={(e) => setInvWalletId(e.target.value)}
                  >
                    {liquidWallets.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {invModal.mode !== 'new' && (
                <div className="form-field">
                  <label htmlFor="inv-date-input">Ngày ghi nhận</label>
                  <input
                    id="inv-date-input"
                    type="date"
                    className="input"
                    value={invDate}
                    onChange={(e) => setInvDate(e.target.value)}
                  />
                </div>
              )}

              <div className="form-field full">
                <label htmlFor="inv-note-input">Ghi chú</label>
                <input
                  id="inv-note-input"
                  type="text"
                  className="input"
                  placeholder={
                    invModal.mode === 'opening'
                      ? 'Ví dụ: Tiền tiết kiệm tích lũy trước tháng này'
                      : 'Ghi chú ngắn...'
                  }
                  value={invNote}
                  onChange={(e) => setInvNote(e.target.value)}
                />
              </div>

              <div className="form-field full">
                <button id="inv-modal-submit" type="submit" className="btn btn-primary" style={{ width: '100%' }}>
                  {invModal.mode === 'opening' ? 'Lưu Số Dư Có Sẵn (Đầu Kỳ)' : 'Lưu cập nhật'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
