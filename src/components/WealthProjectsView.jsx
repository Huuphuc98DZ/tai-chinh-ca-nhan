import { useState } from 'react';
import { getTodayISO } from '../core/financeEngine.js';
import { formatVND, parseShorthandAmount } from '../core/quickParser.js';
import { IconChart, IconTrash } from './Icons.jsx';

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
  onUpsertProject,
  onDeleteProject,
  onRecordProjectPayment,
  onCreateDebt,
  onSettleDebt,
  onInspectChart,
  onOpenCryptoTab,
}) {
  const [tab, setTab] = useState('investments'); // 'investments' | 'projects' | 'debts'
  const liquidWallets = (state.wallets || []).filter((w) => w.type !== 'credit');

  // Investment modal state
  const [invModal, setInvModal] = useState(null); // { mode: 'in' | 'out' | 'val' | 'opening' | 'new', item }
  const [invAmt, setInvAmt] = useState('');
  const [invPrincipalOverride, setInvPrincipalOverride] = useState('');
  const [invWalletId, setInvWalletId] = useState(liquidWallets[0]?.id || '');
  const [invDate, setInvDate] = useState(getTodayISO());
  const [invNote, setInvNote] = useState('');
  const [newInvName, setNewInvName] = useState('');

  // Side Project form & payment modal
  const [showPrjForm, setShowPrjForm] = useState(false);
  const [prjEditId, setPrjEditId] = useState('');
  const [prjName, setPrjName] = useState('');
  const [prjClient, setPrjClient] = useState('');
  const [prjStatus, setPrjStatus] = useState('active');
  const [prjValue, setPrjValue] = useState('');
  const [prjTaxMode, setPrjTaxMode] = useState('personal_net');
  const [prjTaxRate, setPrjTaxRate] = useState('10');
  const [prjNote, setPrjNote] = useState('');

  const [payModalPrj, setPayModalPrj] = useState(null);
  const [payAmt, setPayAmt] = useState('');
  const [payPct, setPayPct] = useState('');
  const [payDate, setPayDate] = useState(getTodayISO());
  const [payWalletId, setPayWalletId] = useState(liquidWallets[0]?.id || '');
  const [payNote, setPayNote] = useState('');

  // Debt form & settle modal
  const [debtType, setDebtType] = useState('receivable');
  const [debtPerson, setDebtPerson] = useState('');
  const [debtTitle, setDebtTitle] = useState('');
  const [debtAmt, setDebtAmt] = useState('');
  const [debtWalletId, setDebtWalletId] = useState(liquidWallets[0]?.id || '');
  const [debtDueDate, setDebtDueDate] = useState('');

  const [settleTarget, setSettleTarget] = useState(null);
  const [settleAmt, setSettleAmt] = useState('');
  const [settleWalletId, setSettleWalletId] = useState(liquidWallets[0]?.id || '');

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

  function openProjectModal(prj = null) {
    if (prj) {
      setPrjEditId(prj.id);
      setPrjName(prj.name);
      setPrjClient(prj.client || '');
      setPrjStatus(prj.status || 'active');
      setPrjValue(String(prj.expectedValue || 0));
      setPrjTaxMode(prj.taxMode || 'personal_net');
      setPrjTaxRate(String(prj.taxRate || 10));
      setPrjNote(prj.note || '');
    } else {
      setPrjEditId('');
      setPrjName('');
      setPrjClient('');
      setPrjStatus('active');
      setPrjValue('');
      setPrjTaxMode('personal_net');
      setPrjTaxRate('10');
      setPrjNote('');
    }
    setShowPrjForm(true);
  }

  function handleSaveProject(e) {
    e.preventDefault();
    if (!prjName.trim()) return;
    onUpsertProject({
      id: prjEditId || undefined,
      name: prjName.trim(),
      client: prjClient.trim(),
      status: prjStatus,
      expectedValue: parseShorthandAmount(prjValue) ?? 0,
      taxMode: prjTaxMode,
      taxRate: Number(prjTaxRate) || 10,
      note: prjNote,
    });
    setShowPrjForm(false);
  }

  function handleProjectPaymentSubmit(e) {
    e.preventDefault();
    if (!payModalPrj) return;
    const amt = parseShorthandAmount(payAmt) || 0;
    const pct = Number(payPct) || 0;
    if (amt <= 0 && pct <= 0) return;
    onRecordProjectPayment({
      projectId: payModalPrj.id,
      amount: amt,
      percentOfNet: pct,
      walletId: payWalletId,
      date: payDate,
      note: payNote,
    });
    setPayModalPrj(null);
    setPayAmt('');
    setPayPct('');
    setPayNote('');
  }

  function handleCreateDebtSubmit(e) {
    e.preventDefault();
    const amt = parseShorthandAmount(debtAmt);
    if (!debtPerson.trim() || !amt || amt <= 0) return;
    onCreateDebt({
      type: debtType,
      person: debtPerson.trim(),
      title: debtTitle.trim(),
      amount: amt,
      walletId: debtWalletId,
      dueDate: debtDueDate,
    });
    setDebtPerson('');
    setDebtTitle('');
    setDebtAmt('');
    setDebtDueDate('');
  }

  function handleSettleSubmit(e) {
    e.preventDefault();
    if (!settleTarget) return;
    const amt = parseShorthandAmount(settleAmt);
    if (!amt || amt <= 0) return;
    onSettleDebt({
      debtId: settleTarget.id,
      amount: amt,
      walletId: settleWalletId,
      date: getTodayISO(),
    });
    setSettleTarget(null);
    setSettleAmt('');
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1.1rem' }}>
        <div className="segmented">
          <button
            type="button"
            id="wealth-tab-investments"
            className={tab === 'investments' ? 'active' : ''}
            onClick={() => setTab('investments')}
          >
            Đầu tư &amp; Tiết kiệm ({overview.investmentsSummary.length})
          </button>
          <button
            type="button"
            id="wealth-tab-projects"
            className={tab === 'projects' ? 'active' : ''}
            onClick={() => setTab('projects')}
          >
            Dự án làm thêm ngoài ({overview.sideProjectsSummary.length})
          </button>
          <button
            type="button"
            id="wealth-tab-debts"
            className={tab === 'debts' ? 'active' : ''}
            onClick={() => setTab('debts')}
          >
            Sổ Công Nợ ({(state.debts || []).length})
          </button>
        </div>

        {tab === 'investments' && (
          <button
            type="button"
            id="add-investment-channel-btn"
            className="btn btn-secondary btn-sm"
            onClick={() => openInvAction('new')}
          >
            + Thêm quỹ tích lũy
          </button>
        )}
        {tab === 'projects' && (
          <button
            type="button"
            id="add-side-project-btn"
            className="btn btn-primary btn-sm"
            onClick={() => openProjectModal(null)}
          >
            + Thêm dự án ngoài
          </button>
        )}
      </div>

      {/* TAB 1: PURE-VND INVESTMENTS & SAVINGS (MOMO FLEXIBLE + CRYPTO) */}
      {tab === 'investments' && (
        <div>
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
                Hiệu suất tổng: <strong>{overview.investmentRoiPercent >= 0 ? '+' : ''}{overview.investmentRoiPercent}%</strong>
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
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-tertiary)' }}>Lãi / Lỗ ({inv.roiPercent}%)</div>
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
                  <div className="divide-list" style={{ marginTop: '0.85rem', borderTop: '1px solid var(--border-subtle)', paddingTop: '0.45rem' }}>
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
        </div>
      )}

      {/* TAB 2: SIDE PROJECTS (DỰ ÁN LÀM THÊM BÊN NGOÀI CÔNG TY) */}
      {tab === 'projects' && (
        <div>
          {overview.sideProjectsSummary.length === 0 ? (
            <section className="panel empty-state">
              <p style={{ marginBottom: '0.75rem' }}>
                Chưa có dự án làm thêm nào. Bấm <strong>&ldquo;+ Thêm dự án ngoài&rdquo;</strong> để theo dõi giá dự kiến ký Net, tiến độ nhận tiền từng đợt (%) và ngày nhận!
              </p>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => openProjectModal(null)}
              >
                + Tạo dự án đầu tiên
              </button>
            </section>
          ) : (
            <div className="grid-2">
              {overview.sideProjectsSummary.map((prj) => {
                const m = prj.metrics;
                const statusBadge =
                  prj.status === 'completed'
                    ? { text: 'Đã hoàn tất thu 100%', cls: 'badge-in' }
                    : prj.status === 'planned'
                    ? { text: 'Dự kiến ký / Đàm phán', cls: 'badge-amber' }
                    : { text: 'Đang triển khai', cls: 'badge-terracotta' };

                return (
                  <section className="panel" key={prj.id}>
                    <div className="panel-header">
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                          <h2 className="panel-title">{prj.name}</h2>
                          <span className={`badge ${statusBadge.cls}`}>{statusBadge.text}</span>
                        </div>
                        <p className="panel-subtitle">
                          {prj.client ? `Đối tác: ${prj.client} • ` : ''}
                          {m.isCorpTax
                            ? `Dự trù ký qua DN (Thuế ${m.taxRate}%: -${formatVND(m.estimatedTax, { compact: true, masked })})`
                            : 'Ký cá nhân — Giá Net (Thuế 0%)'}
                        </p>
                      </div>
                      <div style={{ display: 'flex', gap: '0.35rem' }}>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => openProjectModal(prj)}
                        >
                          Sửa
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          style={{ width: 30, height: 30 }}
                          onClick={() => onDeleteProject(prj.id)}
                          title="Xóa dự án"
                        >
                          <IconTrash size={14} />
                        </button>
                      </div>
                    </div>

                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                        gap: '0.65rem',
                        padding: '0.8rem',
                        background: 'var(--bg-muted)',
                        border: '1px solid var(--border-subtle)',
                        marginBottom: '0.75rem',
                      }}
                    >
                      <div>
                        <div style={{ fontSize: '0.73rem', color: 'var(--text-tertiary)' }}>
                          Giá Net thực nhận
                        </div>
                        <div className="money-num" style={{ fontWeight: 700, fontSize: '0.92rem' }}>
                          {formatVND(m.netReceivableTarget, { masked })}
                        </div>
                      </div>
                      <div>
                        <div style={{ fontSize: '0.73rem', color: 'var(--text-tertiary)' }}>
                          Đã nhận ({m.receivedPercent}%)
                        </div>
                        <div className="money-num text-in" style={{ fontWeight: 700, fontSize: '0.92rem' }}>
                          {formatVND(m.receivedAmount, { masked })}
                        </div>
                      </div>
                      <div>
                        <div style={{ fontSize: '0.73rem', color: 'var(--text-tertiary)' }}>
                          Còn phải thu
                        </div>
                        <div className="money-num text-amber" style={{ fontWeight: 700, fontSize: '0.92rem' }}>
                          {formatVND(m.remainingAmount, { masked })}
                        </div>
                      </div>
                    </div>

                    <div className="progress-track" style={{ marginBottom: '0.85rem' }}>
                      <div
                        className="progress-fill safe"
                        style={{ width: `${Math.min(100, m.receivedPercent)}%` }}
                      />
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                      <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
                        Lịch sử các đợt nhận tiền ({(prj.payments || []).length} đợt)
                      </span>
                      <button
                        type="button"
                        id={`prj-receive-btn-${prj.id}`}
                        className="btn btn-primary btn-sm"
                        onClick={() => {
                          setPayModalPrj(prj);
                          setPayDate(getTodayISO());
                          setPayAmt('');
                          setPayPct('');
                          setPayNote('');
                        }}
                      >
                        + Nhận tiền đợt
                      </button>
                    </div>

                    {(prj.payments || []).length > 0 && (
                      <div className="divide-list">
                        {(prj.payments || []).map((pmt) => (
                          <div className="list-row" key={pmt.id} style={{ padding: '0.45rem 0' }}>
                            <div className="row-main">
                              <div style={{ fontSize: '0.83rem', fontWeight: 600 }}>{pmt.note}</div>
                              <div className="row-meta">
                                <span>Ngày nhận: {pmt.date}</span>
                                <span>•</span>
                                <span className="badge badge-in">{pmt.percentOfNet}% giá Net</span>
                              </div>
                            </div>
                            <strong className="money-num text-in" style={{ fontSize: '0.86rem' }}>
                              +{formatVND(pmt.amount, { masked })}
                            </strong>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: PERSONAL DEBT & RECEIVABLE BOOK (SỔ CÔNG NỢ) */}
      {tab === 'debts' && (
        <div className="grid-2">
          <section className="panel">
            <div className="panel-header">
              <div>
                <h2 className="panel-title">Danh Sách Công Nợ Cá Nhân</h2>
                <p className="panel-subtitle">
                  Phải thu:{' '}
                  <strong className="money-num text-in">
                    {formatVND(overview.receivableRemaining, { masked })}
                  </strong>{' '}
                  • Phải trả:{' '}
                  <strong className="money-num text-out">
                    {formatVND(overview.payableRemaining, { masked })}
                  </strong>
                </p>
              </div>
            </div>

            {(state.debts || []).length === 0 ? (
              <div className="empty-state">
                Chưa có khoản Cho vay hay Đi vay nào đang mở.
              </div>
            ) : (
              <div className="divide-list">
                {(state.debts || []).map((d) => {
                  const remain = Math.max(0, (d.principal || 0) - (d.settledAmount || 0));
                  const isDone = remain === 0;
                  return (
                    <div className="list-row" key={d.id}>
                      <div className="row-main">
                        <div className="row-title">
                          {d.person} {d.title ? `— ${d.title}` : ''}
                        </div>
                        <div className="row-meta">
                          <span
                            className={`badge ${
                              d.type === 'receivable' ? 'badge-terracotta' : 'badge-rose'
                            }`}
                          >
                            {d.type === 'receivable' ? 'Cho vay (Phải thu)' : 'Đi vay (Phải trả)'}
                          </span>
                          <span>Gốc: {formatVND(d.principal, { compact: true, masked })}</span>
                          {d.dueDate && <span>• Hạn: {d.dueDate}</span>}
                        </div>
                      </div>
                      <div className="row-right">
                        {isDone ? (
                          <span className="badge badge-in">Đã tất toán</span>
                        ) : (
                          <>
                            <strong className="money-num">
                              Còn {formatVND(remain, { masked })}
                            </strong>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => {
                                setSettleTarget(d);
                                setSettleAmt(String(remain));
                              }}
                            >
                              {d.type === 'receivable' ? 'Thu nợ' : 'Trả nợ'}
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="panel">
            <div className="panel-header">
              <div>
                <h2 className="panel-title">Ghi Nhận Khoản Cho Vay / Đi Vay</h2>
                <p className="panel-subtitle">
                  Tự động trừ/cộng số dư ví nhưng không làm sai lệch báo cáo Chi tiêu thật
                </p>
              </div>
            </div>

            <form onSubmit={handleCreateDebtSubmit} className="form-grid">
              <div className="form-field full">
                <div className="segmented">
                  <button
                    type="button"
                    className={debtType === 'receivable' ? 'active' : ''}
                    onClick={() => setDebtType('receivable')}
                  >
                    Cho người khác vay (Phải thu)
                  </button>
                  <button
                    type="button"
                    className={debtType === 'payable' ? 'active' : ''}
                    onClick={() => setDebtType('payable')}
                  >
                    Mình đi vay (Phải trả)
                  </button>
                </div>
              </div>
              <div className="form-field">
                <label htmlFor="debt-person-input">Người vay / Chủ nợ</label>
                <input
                  id="debt-person-input"
                  type="text"
                  className="input"
                  placeholder="Tên bạn bè / đối tác..."
                  value={debtPerson}
                  onChange={(e) => setDebtPerson(e.target.value)}
                />
              </div>
              <div className="form-field">
                <label htmlFor="debt-amount-input">Số tiền (VND)</label>
                <input
                  id="debt-amount-input"
                  type="text"
                  className="input"
                  placeholder="Ví dụ: 3tr hoặc 500k"
                  value={debtAmt}
                  onChange={(e) => setDebtAmt(e.target.value)}
                />
              </div>
              <div className="form-field">
                <label htmlFor="debt-wallet-select">Nguồn tiền trích / nhận</label>
                <select
                  id="debt-wallet-select"
                  className="select"
                  value={debtWalletId}
                  onChange={(e) => setDebtWalletId(e.target.value)}
                >
                  {liquidWallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                  <option value="existing">Khoản nợ cũ từ trước (Không trừ ví hiện tại)</option>
                </select>
              </div>
              <div className="form-field">
                <label htmlFor="debt-due-input">Ngày hẹn thu / trả (tùy chọn)</label>
                <input
                  id="debt-due-input"
                  type="date"
                  className="input"
                  value={debtDueDate}
                  onChange={(e) => setDebtDueDate(e.target.value)}
                />
              </div>
              <div className="form-field full">
                <label htmlFor="debt-title-input">Nội dung ghi chú</label>
                <input
                  id="debt-title-input"
                  type="text"
                  className="input"
                  placeholder="Ví dụ: Ứng tiền công việc, cho mượn ngắn hạn..."
                  value={debtTitle}
                  onChange={(e) => setDebtTitle(e.target.value)}
                />
              </div>
              <div className="form-field full">
                <button id="debt-submit-btn" type="submit" className="btn btn-primary">
                  Lưu vào Sổ Công Nợ
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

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

      {/* MODAL: SIDE PROJECT CREATE / EDIT */}
      {showPrjForm && (
        <div className="modal-backdrop" onClick={() => setShowPrjForm(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="panel-header">
              <h2 className="panel-title">
                {prjEditId ? 'Cập Nhật Dự Án Làm Thêm' : 'Thêm Dự Án Làm Thêm Bên Ngoài'}
              </h2>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowPrjForm(false)}>
                Đóng
              </button>
            </div>

            <form onSubmit={handleSaveProject} className="form-grid">
              <div className="form-field full">
                <label htmlFor="prj-name-input">Tên dự án</label>
                <input
                  id="prj-name-input"
                  type="text"
                  className="input"
                  placeholder="Ví dụ: Điều phối hồ sơ dự án khu công nghiệp..."
                  value={prjName}
                  onChange={(e) => setPrjName(e.target.value)}
                />
              </div>
              <div className="form-field">
                <label htmlFor="prj-client-input">Khách hàng / Đối tác</label>
                <input
                  id="prj-client-input"
                  type="text"
                  className="input"
                  placeholder="Tên đối tác..."
                  value={prjClient}
                  onChange={(e) => setPrjClient(e.target.value)}
                />
              </div>
              <div className="form-field">
                <label htmlFor="prj-status-select">Trạng thái</label>
                <select
                  id="prj-status-select"
                  className="select"
                  value={prjStatus}
                  onChange={(e) => setPrjStatus(e.target.value)}
                >
                  <option value="planned">Dự kiến ký / Đang báo giá</option>
                  <option value="active">Đang thực hiện</option>
                  <option value="completed">Đã hoàn thành</option>
                </select>
              </div>
              <div className="form-field full">
                <label htmlFor="prj-value-input">Giá trị dự kiến ký (VND)</label>
                <input
                  id="prj-value-input"
                  type="text"
                  className="input"
                  placeholder="Ví dụ: 25tr hoặc 40.000.000"
                  value={prjValue}
                  onChange={(e) => setPrjValue(e.target.value)}
                />
              </div>

              <div className="form-field full">
                <label>Hình thức ký &amp; Thuế</label>
                <div className="segmented">
                  <button
                    type="button"
                    className={prjTaxMode === 'personal_net' ? 'active' : ''}
                    onClick={() => setPrjTaxMode('personal_net')}
                  >
                    Cá nhân — Giá Net (Thuế 0%)
                  </button>
                  <button
                    type="button"
                    className={prjTaxMode === 'corporate_tax' ? 'active' : ''}
                    onClick={() => setPrjTaxMode('corporate_tax')}
                  >
                    Dự trù ký qua Doanh nghiệp (Có thuế %)
                  </button>
                </div>
              </div>

              {prjTaxMode === 'corporate_tax' && (
                <div className="form-field full">
                  <label htmlFor="prj-taxrate-input">Mức thuế dự trù khấu trừ (%)</label>
                  <input
                    id="prj-taxrate-input"
                    type="number"
                    min={0}
                    max={50}
                    step="0.5"
                    className="input"
                    value={prjTaxRate}
                    onChange={(e) => setPrjTaxRate(e.target.value)}
                  />
                </div>
              )}

              <div className="form-field full">
                <button id="prj-save-btn" type="submit" className="btn btn-primary" style={{ width: '100%' }}>
                  Lưu thông tin dự án
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: RECORD SIDE PROJECT PAYMENT MILESTONE */}
      {payModalPrj && (
        <div className="modal-backdrop" onClick={() => setPayModalPrj(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="panel-header">
              <h2 className="panel-title">Ghi Nhận Đợt Nhận Tiền — {payModalPrj.name}</h2>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPayModalPrj(null)}>
                Đóng
              </button>
            </div>

            <form onSubmit={handleProjectPaymentSubmit} className="form-grid">
              <div className="form-field">
                <label htmlFor="pmt-amount-input">Số tiền thực nhận đợt này (VND)</label>
                <input
                  id="pmt-amount-input"
                  type="text"
                  className="input"
                  placeholder="Ví dụ: 10tr (hoặc nhập % bên cạnh)"
                  value={payAmt}
                  onChange={(e) => setPayAmt(e.target.value)}
                />
              </div>
              <div className="form-field">
                <label htmlFor="pmt-pct-input">Hoặc tính theo % giá trị Net</label>
                <input
                  id="pmt-pct-input"
                  type="number"
                  min={1}
                  max={100}
                  className="input"
                  placeholder="Ví dụ: 30 (%)"
                  value={payPct}
                  onChange={(e) => setPayPct(e.target.value)}
                />
              </div>
              <div className="form-field">
                <label htmlFor="pmt-date-input">Ngày nhận tiền</label>
                <input
                  id="pmt-date-input"
                  type="date"
                  className="input"
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                />
              </div>
              <div className="form-field">
                <label htmlFor="pmt-wallet-select">Cộng vào Tài khoản / Ví</label>
                <select
                  id="pmt-wallet-select"
                  className="select"
                  value={payWalletId}
                  onChange={(e) => setPayWalletId(e.target.value)}
                >
                  {liquidWallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-field full">
                <label htmlFor="pmt-note-input">Nội dung đợt thanh toán</label>
                <input
                  id="pmt-note-input"
                  type="text"
                  className="input"
                  placeholder="Ví dụ: Đợt 1 - Tạm ứng khi ký / Đợt 2 - Bàn giao hồ sơ..."
                  value={payNote}
                  onChange={(e) => setPayNote(e.target.value)}
                />
              </div>
              <div className="form-field full">
                <button id="pmt-submit-btn" type="submit" className="btn btn-primary" style={{ width: '100%' }}>
                  Xác nhận Thu tiền &amp; Cộng vào Ngân hàng
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: SETTLE DEBT */}
      {settleTarget && (
        <div className="modal-backdrop" onClick={() => setSettleTarget(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="panel-header">
              <h2 className="panel-title">
                {settleTarget.type === 'receivable' ? 'Thu Hồi Nợ' : 'Thanh Toán Khoản Vay'} —{' '}
                {settleTarget.person}
              </h2>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSettleTarget(null)}>
                Đóng
              </button>
            </div>
            <form onSubmit={handleSettleSubmit} className="form-grid">
              <div className="form-field">
                <label htmlFor="settle-amt-input">Số tiền thu / trả lần này (VND)</label>
                <input
                  id="settle-amt-input"
                  type="text"
                  className="input"
                  value={settleAmt}
                  onChange={(e) => setSettleAmt(e.target.value)}
                />
              </div>
              <div className="form-field">
                <label htmlFor="settle-wallet-select">Tài khoản nhận / chi</label>
                <select
                  id="settle-wallet-select"
                  className="select"
                  value={settleWalletId}
                  onChange={(e) => setSettleWalletId(e.target.value)}
                >
                  {liquidWallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-field full">
                <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>
                  Xác nhận gạch nợ
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
