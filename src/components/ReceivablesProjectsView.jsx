import { useState } from 'react';
import { getTodayISO } from '../core/financeEngine.js';
import { formatVND, parseShorthandAmount } from '../core/quickParser.js';
import { IconPlus, IconReceivables, IconTrash } from './Icons.jsx';

const WORK_STATUS_META = {
  planned: { label: 'Dự kiến ký / Báo giá', cls: 'badge-neutral' },
  active: { label: 'Đang triển khai', cls: 'badge-terracotta' },
  completed: { label: 'Hoàn thành công việc', cls: 'badge-work-done' },
};

function getPaymentBadge(paymentStatus, percent, isPayable = false) {
  if (paymentStatus === 'paid') {
    return {
      text: isPayable ? 'Đã trả đủ 100%' : 'Đã thu đủ 100%',
      cls: 'badge-in',
    };
  }
  if (paymentStatus === 'partial') {
    return {
      text: isPayable ? `Đã trả 1 phần (${percent}%)` : `Đã thu 1 phần (${percent}%)`,
      cls: 'badge-amber',
    };
  }
  return {
    text: isPayable ? 'Chưa trả (0%)' : 'Chưa thu (0%)',
    cls: 'badge-out',
  };
}

export default function ReceivablesProjectsView({
  state,
  overview,
  masked = false,
  onUpsertProject,
  onDeleteProject,
  onRecordProjectPayment,
  onDeleteProjectPayment,
  onCreateDebt,
  onUpsertDebt,
  onDeleteDebt,
  onSettleDebt,
}) {
  const [sectionTab, setSectionTab] = useState('all'); // 'all' | 'projects' | 'debts'
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'unpaid' | 'partial' | 'paid'

  const liquidWallets = (state.wallets || []).filter((w) => w.type !== 'credit');
  const projects = overview.sideProjectsSummary || [];
  const debts = overview.debtsSummary || [];

  // Project create/edit modal state
  const [showPrjModal, setShowPrjModal] = useState(false);
  const [prjEditId, setPrjEditId] = useState('');
  const [prjName, setPrjName] = useState('');
  const [prjClient, setPrjClient] = useState('');
  const [prjStatus, setPrjStatus] = useState('active');
  const [prjWorkProgress, setPrjWorkProgress] = useState('50');
  const [prjValue, setPrjValue] = useState('');
  const [prjTaxMode, setPrjTaxMode] = useState('personal_net');
  const [prjTaxRate, setPrjTaxRate] = useState('10');
  const [prjInitialPaid, setPrjInitialPaid] = useState('');
  const [prjNote, setPrjNote] = useState('');

  // Project payment milestone modal
  const [payModalPrj, setPayModalPrj] = useState(null);
  const [payAmt, setPayAmt] = useState('');
  const [payPct, setPayPct] = useState('');
  const [payDate, setPayDate] = useState(getTodayISO());
  const [payWalletId, setPayWalletId] = useState(liquidWallets[0]?.id || 'existing');
  const [payNote, setPayNote] = useState('');

  // Debt create/edit modal state
  const [showDebtModal, setShowDebtModal] = useState(false);
  const [debtEditId, setDebtEditId] = useState('');
  const [debtType, setDebtType] = useState('receivable');
  const [debtPerson, setDebtPerson] = useState('');
  const [debtTitle, setDebtTitle] = useState('');
  const [debtAmt, setDebtAmt] = useState('');
  const [debtInitialSettled, setDebtInitialSettled] = useState('');
  const [debtWalletId, setDebtWalletId] = useState('existing');
  const [debtDueDate, setDebtDueDate] = useState('');
  const [debtNote, setDebtNote] = useState('');

  // Debt settlement modal state
  const [settleTarget, setSettleTarget] = useState(null);
  const [settleAmt, setSettleAmt] = useState('');
  const [settlePct, setSettlePct] = useState('');
  const [settleWalletId, setSettleWalletId] = useState(liquidWallets[0]?.id || 'existing');
  const [settleDate, setSettleDate] = useState(getTodayISO());
  const [settleNote, setSettleNote] = useState('');

  // Filter helpers
  const matchesFilter = (paymentStatus) => {
    if (statusFilter === 'all') return true;
    return paymentStatus === statusFilter;
  };

  const visibleProjects = projects.filter((p) => matchesFilter(p.metrics.paymentStatus));
  const visibleDebts = debts.filter((d) => matchesFilter(d.metrics.paymentStatus));

  const unpaidPrjCount = projects.filter((p) => p.metrics.paymentStatus === 'unpaid').length;
  const partialPrjCount = projects.filter((p) => p.metrics.paymentStatus === 'partial').length;
  const unpaidLoanCount = debts.filter(
    (d) => d.type === 'receivable' && d.metrics.paymentStatus === 'unpaid'
  ).length;
  const partialLoanCount = debts.filter(
    (d) => d.type === 'receivable' && d.metrics.paymentStatus === 'partial'
  ).length;

  function openProjectModal(prj = null) {
    if (prj) {
      setPrjEditId(prj.id);
      setPrjName(prj.name);
      setPrjClient(prj.client || '');
      setPrjStatus(prj.status || 'active');
      setPrjWorkProgress(String(prj.metrics?.workProgress ?? 50));
      setPrjValue(String(prj.expectedValue || 0));
      setPrjTaxMode(prj.taxMode || 'personal_net');
      setPrjTaxRate(String(prj.taxRate || 10));
      setPrjInitialPaid(prj.initialPaidAmount ? String(prj.initialPaidAmount) : '');
      setPrjNote(prj.note || '');
    } else {
      setPrjEditId('');
      setPrjName('');
      setPrjClient('');
      setPrjStatus('active');
      setPrjWorkProgress('50');
      setPrjValue('');
      setPrjTaxMode('personal_net');
      setPrjTaxRate('10');
      setPrjInitialPaid('');
      setPrjNote('');
    }
    setShowPrjModal(true);
  }

  function handleStatusChangeInModal(nextStatus) {
    setPrjStatus(nextStatus);
    if (nextStatus === 'completed') setPrjWorkProgress('100');
    else if (nextStatus === 'planned') setPrjWorkProgress('0');
    else if (prjWorkProgress === '0' || prjWorkProgress === '100') setPrjWorkProgress('50');
  }

  function getModalNetTarget() {
    const val = parseShorthandAmount(prjValue) ?? 0;
    if (prjTaxMode === 'corporate_tax') {
      const rate = Math.max(0, Math.min(100, Number(prjTaxRate) || 0));
      return Math.max(0, val - Math.round(val * (rate / 100)));
    }
    return val;
  }

  function handleSaveProject(e) {
    e.preventDefault();
    if (!prjName.trim()) return;
    const expectedValue = parseShorthandAmount(prjValue) ?? 0;
    const initialPaidAmount =
      prjInitialPaid.trim() !== '' ? parseShorthandAmount(prjInitialPaid) ?? 0 : 0;

    onUpsertProject({
      id: prjEditId || undefined,
      name: prjName.trim(),
      client: prjClient.trim(),
      status: prjStatus,
      workProgress: Math.max(0, Math.min(100, Number(prjWorkProgress) || 0)),
      expectedValue,
      taxMode: prjTaxMode,
      taxRate: Number(prjTaxRate) || 10,
      initialPaidAmount,
      note: prjNote,
    });
    setShowPrjModal(false);
  }

  function openPayProjectModal(prj) {
    setPayModalPrj(prj);
    setPayDate(getTodayISO());
    setPayAmt('');
    setPayPct('');
    setPayWalletId(liquidWallets[0]?.id || 'existing');
    setPayNote('');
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
  }

  function openDebtModal(debt = null) {
    if (debt) {
      setDebtEditId(debt.id);
      setDebtType(debt.type || 'receivable');
      setDebtPerson(debt.person || '');
      setDebtTitle(debt.title || '');
      setDebtAmt(String(debt.principal || 0));
      setDebtInitialSettled(debt.settledAmount ? String(debt.settledAmount) : '');
      setDebtWalletId('existing');
      setDebtDueDate(debt.dueDate || '');
      setDebtNote(debt.note || '');
    } else {
      setDebtEditId('');
      setDebtType('receivable');
      setDebtPerson('');
      setDebtTitle('');
      setDebtAmt('');
      setDebtInitialSettled('');
      setDebtWalletId('existing');
      setDebtDueDate('');
      setDebtNote('');
    }
    setShowDebtModal(true);
  }

  function handleSaveDebt(e) {
    e.preventDefault();
    const amt = parseShorthandAmount(debtAmt);
    if (!debtPerson.trim() || !amt || amt <= 0) return;
    const settled =
      debtInitialSettled.trim() !== '' ? parseShorthandAmount(debtInitialSettled) ?? 0 : 0;

    if (debtEditId) {
      onUpsertDebt({
        id: debtEditId,
        type: debtType,
        person: debtPerson.trim(),
        title: debtTitle.trim(),
        principal: amt,
        settledAmount: settled,
        dueDate: debtDueDate,
        note: debtNote,
      });
    } else {
      onCreateDebt({
        type: debtType,
        person: debtPerson.trim(),
        title: debtTitle.trim(),
        amount: amt,
        initialSettledAmount: settled,
        walletId: debtWalletId,
        dueDate: debtDueDate,
        note: debtNote,
      });
    }
    setShowDebtModal(false);
  }

  function openSettleDebtModal(debt) {
    setSettleTarget(debt);
    setSettleAmt(String(debt.metrics.remainingAmount));
    setSettlePct('');
    setSettleWalletId(liquidWallets[0]?.id || 'existing');
    setSettleDate(getTodayISO());
    setSettleNote('');
  }

  function handleSettleSubmit(e) {
    e.preventDefault();
    if (!settleTarget) return;
    const amt = parseShorthandAmount(settleAmt) || 0;
    const pct = Number(settlePct) || 0;
    if (amt <= 0 && pct <= 0) return;
    onSettleDebt({
      debtId: settleTarget.id,
      amount: amt,
      percentOfPrincipal: pct,
      walletId: settleWalletId,
      date: settleDate,
      note: settleNote,
    });
    setSettleTarget(null);
  }

  const totalPending = overview.totalPendingReceivables || 0;
  const collectPct = overview.receivablesCollectionPercent || 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.05rem' }}>
      {/* Unified Hero Banner: Total Uncollected Receivables (Projects + Loans) */}
      <section className="hero-panel" aria-label="Tổng quan Công nợ và Dự án chờ thu">
        <div>
          <div className="hero-eyebrow">Tổng Tiền Còn Chưa Thu (Dự Án + Cho Vay)</div>
          <div className="hero-networth money-num" id="receivables-total-pending">
            {formatVND(totalPending, { masked })}
          </div>
          <p style={{ fontSize: '0.8rem', color: 'var(--text-hero-muted)', marginTop: '0.4rem' }}>
            Tỷ lệ đã thu hồi tổng thể:{' '}
            <strong className="money-num" style={{ color: '#fff' }}>
              {collectPct}%
            </strong>{' '}
            ({formatVND(overview.totalReceivableScopeCollected || 0, { compact: true, masked })} /{' '}
            {formatVND(overview.totalReceivableScopeTarget || 0, { compact: true, masked })})
          </p>
          <div className="recv-hero-bar" style={{ marginTop: '0.55rem' }}>
            <div className="recv-hero-bar-fill" style={{ width: `${Math.min(100, collectPct)}%` }} />
          </div>

          <div style={{ display: 'flex', gap: '0.45rem', marginTop: '0.8rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              id="add-side-project-btn"
              className="btn btn-sm hero-action-btn"
              onClick={() => openProjectModal(null)}
            >
              <IconPlus size={14} /> Thêm dự án mới
            </button>
            <button
              type="button"
              id="open-add-debt-modal-btn"
              className="btn btn-sm hero-action-btn"
              onClick={() => openDebtModal(null)}
            >
              <IconReceivables size={14} /> + Ghi khoản Cho vay / Đi vay
            </button>
          </div>
        </div>

        <div className="hero-breakdown">
          <div>
            <div className="hero-stat-label">Dự án còn chưa thu</div>
            <div className="hero-stat-val money-num" id="recv-projects-remaining">
              {formatVND(overview.sideProjectsReceivableTotal || 0, { masked })}
            </div>
            <span style={{ fontSize: '0.72rem', opacity: 0.85 }}>
              {unpaidPrjCount} chưa thu • {partialPrjCount} thu 1 phần
            </span>
          </div>
          <div>
            <div className="hero-stat-label">Cho vay còn chưa thu</div>
            <div className="hero-stat-val money-num" id="recv-loans-remaining">
              {formatVND(overview.receivableRemaining || 0, { masked })}
            </div>
            <span style={{ fontSize: '0.72rem', opacity: 0.85 }}>
              {unpaidLoanCount} chưa thu • {partialLoanCount} thu 1 phần
            </span>
          </div>
          <div>
            <div className="hero-stat-label">Tổng đã thu (Dự án + Vay)</div>
            <div className="hero-stat-val money-num">
              {formatVND(overview.totalReceivableScopeCollected || 0, { masked })}
            </div>
            <span style={{ fontSize: '0.72rem', opacity: 0.85 }}>
              Đã thực nhận về tài khoản / trước đó
            </span>
          </div>
          <div>
            <div className="hero-stat-label">Mình đang đi vay (Phải trả)</div>
            <div className="hero-stat-val money-num">
              {formatVND(overview.payableRemaining || 0, { masked })}
            </div>
            <span style={{ fontSize: '0.72rem', opacity: 0.85 }}>
              Trừ trực tiếp vào Tài sản ròng
            </span>
          </div>
        </div>
      </section>

      {/* Filter & Section Switch Strip */}
      <div className="recv-toolbar">
        <div className="segmented" role="tablist" aria-label="Nhóm công nợ">
          <button
            type="button"
            id="recv-tab-all"
            className={sectionTab === 'all' ? 'active' : ''}
            onClick={() => setSectionTab('all')}
          >
            Tất cả ({projects.length + debts.length})
          </button>
          <button
            type="button"
            id="recv-tab-projects"
            className={sectionTab === 'projects' ? 'active' : ''}
            onClick={() => setSectionTab('projects')}
          >
            Dự án ({projects.length})
          </button>
          <button
            type="button"
            id="recv-tab-debts"
            className={sectionTab === 'debts' ? 'active' : ''}
            onClick={() => setSectionTab('debts')}
          >
            Cho vay &amp; Đi vay ({debts.length})
          </button>
        </div>

        <div className="recv-status-filters" role="group" aria-label="Lọc trạng thái thanh toán">
          {[
            { id: 'all', label: 'Mọi trạng thái' },
            { id: 'unpaid', label: 'Chưa thu (0%)' },
            { id: 'partial', label: 'Thu 1 phần' },
            { id: 'paid', label: 'Đã thu đủ 100%' },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              id={`recv-filter-${f.id}`}
              className={`ai-prompt-chip small ${statusFilter === f.id ? 'accent' : ''}`}
              onClick={() => setStatusFilter(f.id)}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* SECTION 1: SIDE PROJECTS WITH SEPARATE WORK PROGRESS & PAYMENT STATUS */}
      {(sectionTab === 'all' || sectionTab === 'projects') && (
        <section>
          <div className="recv-section-head">
            <div>
              <h2 className="panel-title">Dự Án Làm Thêm &amp; Tiến Độ Thanh Toán ({visibleProjects.length})</h2>
              <p className="panel-subtitle">
                Tách bạch rõ <strong>Mốc hoàn thành công việc</strong> và <strong>Trạng thái thanh toán (Chưa thu / Thu 1 phần / Đã thu đủ)</strong>
              </p>
            </div>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => openProjectModal(null)}
            >
              + Thêm dự án
            </button>
          </div>

          {visibleProjects.length === 0 ? (
            <div className="panel empty-state">
              {projects.length === 0 ? (
                <>
                  Chưa có dự án nào. Bấm <strong>+ Thêm dự án</strong> để theo dõi mốc công việc, tiến độ % và các đợt thanh toán.
                </>
              ) : (
                <>Không có dự án nào khớp bộ lọc trạng thái thanh toán đang chọn.</>
              )}
            </div>
          ) : (
            <div className="grid-2">
              {visibleProjects.map((prj) => {
                const m = prj.metrics;
                const workMeta = WORK_STATUS_META[prj.status] || WORK_STATUS_META.active;
                const payBadge = getPaymentBadge(m.paymentStatus, m.receivedPercent, false);
                const unpaidPct = Math.max(0, Number((100 - m.receivedPercent).toFixed(1)));

                return (
                  <article
                    className={`panel recv-card status-${m.paymentStatus}`}
                    key={prj.id}
                  >
                    <div className="panel-header" style={{ marginBottom: '0.65rem' }}>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <h3 className="panel-title" style={{ marginBottom: '0.35rem' }}>
                          {prj.name}
                        </h3>
                        <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', marginBottom: '0.3rem' }}>
                          {/* Badge 1: Payment Status (PROMINENT — never confused with work completion!) */}
                          <span className={`badge ${payBadge.cls}`}>{payBadge.text}</span>
                          {/* Badge 2: Work Milestone */}
                          <span className={`badge ${workMeta.cls}`}>
                            {workMeta.label} ({m.workProgress}%)
                          </span>
                        </div>
                        <p className="panel-subtitle">
                          {prj.client ? `Đối tác: ${prj.client} • ` : ''}
                          {m.isCorpTax
                            ? `Ký qua DN (Thuế ${m.taxRate}%: -${formatVND(m.estimatedTax, { compact: true, masked })})`
                            : 'Ký cá nhân — Giá Net (Thuế 0%)'}
                        </p>
                      </div>
                      <div style={{ display: 'flex', gap: '0.3rem', flexShrink: 0 }}>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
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

                    {/* 3-Column Financial Strip */}
                    <div className="recv-money-strip">
                      <div>
                        <div className="recv-mini-label">Giá Net thực nhận</div>
                        <div className="money-num recv-mini-val">
                          {formatVND(m.netReceivableTarget, { masked })}
                        </div>
                      </div>
                      <div>
                        <div className="recv-mini-label">Đã thanh toán ({m.receivedPercent}%)</div>
                        <div className="money-num recv-mini-val text-in">
                          {formatVND(m.receivedAmount, { masked })}
                        </div>
                      </div>
                      <div>
                        <div className="recv-mini-label">Còn chưa thu ({unpaidPct}%)</div>
                        <div
                          className={`money-num recv-mini-val ${
                            m.remainingAmount > 0 ? 'text-out' : 'text-in'
                          }`}
                        >
                          {formatVND(m.remainingAmount, { masked })}
                        </div>
                      </div>
                    </div>

                    {/* Dual Visual Progress Bars: Work Progress + Payment Progress */}
                    <div className="recv-dual-progress">
                      <div>
                        <div className="recv-prog-head">
                          <span>Tiến độ công việc</span>
                          <strong className="money-num">{m.workProgress}%</strong>
                        </div>
                        <div className="progress-track" style={{ height: 5 }}>
                          <div
                            className="progress-fill"
                            style={{
                              width: `${Math.min(100, m.workProgress)}%`,
                              background: 'var(--accent-primary)',
                            }}
                          />
                        </div>
                      </div>

                      <div>
                        <div className="recv-prog-head">
                          <span>Tiến độ thanh toán</span>
                          <strong
                            className={`money-num ${
                              m.paymentStatus === 'paid'
                                ? 'text-in'
                                : m.paymentStatus === 'partial'
                                ? 'text-amber'
                                : 'text-out'
                            }`}
                          >
                            Đã thu {m.receivedPercent}% • Chưa thu {unpaidPct}%
                          </strong>
                        </div>
                        <div className="recv-payment-track">
                          <div
                            className={`recv-payment-fill ${m.paymentStatus}`}
                            style={{ width: `${Math.min(100, m.receivedPercent)}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    {prj.note && (
                      <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', marginBottom: '0.65rem' }}>
                        Ghi chú: {prj.note}
                      </div>
                    )}

                    {/* Payment Actions & Milestones History */}
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '0.5rem',
                        flexWrap: 'wrap',
                        paddingTop: '0.55rem',
                        borderTop: '1px solid var(--border-subtle)',
                      }}
                    >
                      <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
                        Các đợt thanh toán ({(prj.payments || []).length} đợt
                        {m.initialPaidAmount > 0
                          ? ` + ${formatVND(m.initialPaidAmount, { compact: true, masked })} có sẵn`
                          : ''}
                        )
                      </span>
                      {m.remainingAmount > 0 ? (
                        <button
                          type="button"
                          id={`prj-receive-btn-${prj.id}`}
                          className="btn btn-primary btn-sm"
                          onClick={() => openPayProjectModal(prj)}
                        >
                          + Nhận tiền đợt
                        </button>
                      ) : (
                        <span className="badge badge-in">Đã thu đủ 100%</span>
                      )}
                    </div>

                    {(prj.payments || []).length > 0 && (
                      <div className="divide-list" style={{ marginTop: '0.45rem' }}>
                        {(prj.payments || []).map((pmt) => (
                          <div className="list-row" key={pmt.id} style={{ padding: '0.4rem 0' }}>
                            <div className="row-main">
                              <div style={{ fontSize: '0.81rem', fontWeight: 600 }}>{pmt.note}</div>
                              <div className="row-meta">
                                <span>{pmt.date}</span>
                                <span>•</span>
                                <span className="badge badge-in">{pmt.percentOfNet}% Net</span>
                              </div>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                              <strong className="money-num text-in" style={{ fontSize: '0.84rem' }}>
                                +{formatVND(pmt.amount, { masked })}
                              </strong>
                              {onDeleteProjectPayment && (
                                <button
                                  type="button"
                                  className="icon-btn"
                                  style={{ width: 26, height: 26 }}
                                  title="Xóa đợt thanh toán này"
                                  onClick={() => onDeleteProjectPayment(prj.id, pmt.id)}
                                >
                                  <IconTrash size={12} />
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* SECTION 2: PERSONAL LOANS & BORROWINGS (CHO VAY & ĐI VAY) */}
      {(sectionTab === 'all' || sectionTab === 'debts') && (
        <section>
          <div className="recv-section-head">
            <div>
              <h2 className="panel-title">Cho Vay &amp; Đi Vay Cá Nhân ({visibleDebts.length})</h2>
              <p className="panel-subtitle">
                Hiển thị rõ từng khoản <strong>Chưa thu (0%)</strong>, <strong>Đã thu 1 phần (%)</strong> và lịch sử trả dần nhiều đợt
              </p>
            </div>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => openDebtModal(null)}
            >
              + Thêm khoản vay
            </button>
          </div>

          {visibleDebts.length === 0 ? (
            <div className="panel empty-state">
              {debts.length === 0 ? (
                <>
                  Chưa có khoản Cho vay hay Đi vay nào. Bấm <strong>+ Thêm khoản vay</strong> để theo dõi tiến độ thu hồi từng phần.
                </>
              ) : (
                <>Không có khoản vay nào khớp bộ lọc trạng thái thanh toán đang chọn.</>
              )}
            </div>
          ) : (
            <div className="grid-2">
              {visibleDebts.map((d) => {
                const m = d.metrics;
                const isPayable = d.type === 'payable';
                const payBadge = getPaymentBadge(m.paymentStatus, m.settledPercent, isPayable);
                const unpaidPct = Math.max(0, Number((100 - m.settledPercent).toFixed(1)));

                return (
                  <article
                    className={`panel recv-card status-${m.paymentStatus}`}
                    key={d.id}
                  >
                    <div className="panel-header" style={{ marginBottom: '0.65rem' }}>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <h3 className="panel-title" style={{ marginBottom: '0.35rem' }}>
                          {d.person}
                          {d.title ? ` — ${d.title}` : ''}
                        </h3>
                        <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', marginBottom: '0.25rem' }}>
                          <span className={`badge ${payBadge.cls}`}>{payBadge.text}</span>
                          <span className={`badge ${isPayable ? 'badge-rose' : 'badge-terracotta'}`}>
                            {isPayable ? 'Mình đi vay (Phải trả)' : 'Cho vay (Phải thu)'}
                          </span>
                        </div>
                        <p className="panel-subtitle">
                          Ngày ghi: {d.date}
                          {d.dueDate ? ` • Hạn hẹn: ${d.dueDate}` : ''}
                        </p>
                      </div>
                      <div style={{ display: 'flex', gap: '0.3rem', flexShrink: 0 }}>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => openDebtModal(d)}
                        >
                          Sửa
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          style={{ width: 30, height: 30 }}
                          title="Xóa khoản công nợ này"
                          onClick={() => onDeleteDebt(d.id)}
                        >
                          <IconTrash size={14} />
                        </button>
                      </div>
                    </div>

                    {/* 3-Column Financial Strip */}
                    <div className="recv-money-strip">
                      <div>
                        <div className="recv-mini-label">Số tiền gốc</div>
                        <div className="money-num recv-mini-val">
                          {formatVND(m.principal, { masked })}
                        </div>
                      </div>
                      <div>
                        <div className="recv-mini-label">
                          {isPayable ? 'Đã trả' : 'Đã thu'} ({m.settledPercent}%)
                        </div>
                        <div className="money-num recv-mini-val text-in">
                          {formatVND(m.settledAmount, { masked })}
                        </div>
                      </div>
                      <div>
                        <div className="recv-mini-label">
                          {isPayable ? 'Còn phải trả' : 'Còn chưa thu'} ({unpaidPct}%)
                        </div>
                        <div
                          className={`money-num recv-mini-val ${
                            m.remainingAmount > 0 ? 'text-out' : 'text-in'
                          }`}
                        >
                          {formatVND(m.remainingAmount, { masked })}
                        </div>
                      </div>
                    </div>

                    {/* Visual Repayment Progress Bar */}
                    <div style={{ marginBottom: '0.75rem' }}>
                      <div className="recv-prog-head">
                        <span>{isPayable ? 'Tiến độ trả nợ' : 'Tiến độ thu hồi nợ'}</span>
                        <strong
                          className={`money-num ${
                            m.paymentStatus === 'paid'
                              ? 'text-in'
                              : m.paymentStatus === 'partial'
                              ? 'text-amber'
                              : 'text-out'
                          }`}
                        >
                          {isPayable ? 'Đã trả' : 'Đã thu'} {m.settledPercent}% • Còn {unpaidPct}%
                        </strong>
                      </div>
                      <div className="recv-payment-track">
                        <div
                          className={`recv-payment-fill ${m.paymentStatus}`}
                          style={{ width: `${Math.min(100, m.settledPercent)}%` }}
                        />
                      </div>
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '0.5rem',
                        flexWrap: 'wrap',
                        paddingTop: '0.55rem',
                        borderTop: '1px solid var(--border-subtle)',
                      }}
                    >
                      <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
                        Lịch sử thu / trả ({(d.history || []).length} lần)
                      </span>
                      {m.remainingAmount > 0 ? (
                        <button
                          type="button"
                          id={`debt-settle-btn-${d.id}`}
                          className="btn btn-primary btn-sm"
                          onClick={() => openSettleDebtModal(d)}
                        >
                          {isPayable ? '+ Trả nợ 1 phần / Hết' : '+ Thu nợ 1 phần / Hết'}
                        </button>
                      ) : (
                        <span className="badge badge-in">Đã tất toán 100%</span>
                      )}
                    </div>

                    {(d.history || []).length > 0 && (
                      <div className="divide-list" style={{ marginTop: '0.45rem' }}>
                        {(d.history || []).map((h) => (
                          <div className="list-row" key={h.id} style={{ padding: '0.38rem 0' }}>
                            <div className="row-main">
                              <div style={{ fontSize: '0.8rem', fontWeight: 600 }}>
                                {h.note || (isPayable ? 'Đợt trả nợ' : 'Đợt thu hồi nợ')}
                              </div>
                              <div className="row-meta">
                                <span>{h.date}</span>
                              </div>
                            </div>
                            <strong className="money-num text-in" style={{ fontSize: '0.83rem' }}>
                              +{formatVND(h.amount, { masked })}
                            </strong>
                          </div>
                        ))}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* MODAL 1: CREATE / EDIT SIDE PROJECT (WITH WORK PROGRESS + INITIAL PAID) */}
      {showPrjModal && (
        <div className="modal-backdrop" onClick={() => setShowPrjModal(false)}>
          <div className="modal-card wide" onClick={(e) => e.stopPropagation()}>
            <div className="panel-header">
              <div>
                <h2 className="panel-title">
                  {prjEditId ? 'Cập Nhật Dự Án & Tiến Độ Thanh Toán' : 'Thêm Dự Án Làm Thêm Mới'}
                </h2>
                <p className="panel-subtitle">
                  Quản lý tách biệt mốc hoàn thành công việc (%) và phần tiền đã thanh toán
                </p>
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowPrjModal(false)}>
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
                  placeholder="Ví dụ: Thiết kế / Triển khai dự án A..."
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
                <label htmlFor="prj-status-select">Mốc hoàn thành công việc</label>
                <select
                  id="prj-status-select"
                  className="select"
                  value={prjStatus}
                  onChange={(e) => handleStatusChangeInModal(e.target.value)}
                >
                  <option value="planned">Dự kiến ký / Đang báo giá</option>
                  <option value="active">Đang triển khai</option>
                  <option value="completed">Đã hoàn thành công việc</option>
                </select>
              </div>

              <div className="form-field full">
                <label htmlFor="prj-work-progress-input">
                  Tiến độ hoàn thành công việc hiện tại: <strong className="money-num">{prjWorkProgress}%</strong>
                </label>
                <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                  <input
                    id="prj-work-progress-input"
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    style={{ flex: 1, minWidth: 160 }}
                    value={prjWorkProgress}
                    onChange={(e) => setPrjWorkProgress(e.target.value)}
                  />
                  {[0, 25, 50, 75, 100].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      className={`ai-prompt-chip small ${Number(prjWorkProgress) === pct ? 'accent' : ''}`}
                      onClick={() => setPrjWorkProgress(String(pct))}
                    >
                      {pct}%
                    </button>
                  ))}
                </div>
              </div>

              <div className="form-field">
                <label htmlFor="prj-value-input">Giá trị dự kiến ký (VND)</label>
                <input
                  id="prj-value-input"
                  type="text"
                  className="input money-num"
                  placeholder="Ví dụ: 10tr hoặc 25.000.000"
                  value={prjValue}
                  onChange={(e) => setPrjValue(e.target.value)}
                />
              </div>

              <div className="form-field">
                <label htmlFor="prj-initial-paid-input">
                  Phần đã thanh toán sẵn từ trước (VND)
                </label>
                <input
                  id="prj-initial-paid-input"
                  type="text"
                  className="input money-num"
                  placeholder="Để trống nếu chưa thu (0 ₫)"
                  value={prjInitialPaid}
                  onChange={(e) => setPrjInitialPaid(e.target.value)}
                />
                <div style={{ display: 'flex', gap: '0.3rem', marginTop: '0.35rem', flexWrap: 'wrap' }}>
                  {[0, 30, 50, 100].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      className="ai-prompt-chip small"
                      onClick={() => {
                        const target = getModalNetTarget();
                        setPrjInitialPaid(pct === 0 ? '' : String(Math.round((target * pct) / 100)));
                      }}
                    >
                      {pct === 0 ? 'Chưa thu 0%' : `Đã thu ${pct}%`}
                    </button>
                  ))}
                </div>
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
                    Ký qua Doanh nghiệp (Có thuế %)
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
                    className="input money-num"
                    value={prjTaxRate}
                    onChange={(e) => setPrjTaxRate(e.target.value)}
                  />
                </div>
              )}

              <div className="form-field full">
                <label htmlFor="prj-note-input">Ghi chú tiến độ / điều kiện thanh toán</label>
                <input
                  id="prj-note-input"
                  type="text"
                  className="input"
                  placeholder="Ví dụ: Đã bàn giao hồ sơ, hẹn thanh toán cuối tháng..."
                  value={prjNote}
                  onChange={(e) => setPrjNote(e.target.value)}
                />
              </div>

              <div className="form-field full modal-sticky-actions">
                <button type="button" className="btn btn-secondary" onClick={() => setShowPrjModal(false)}>
                  Hủy
                </button>
                <button id="prj-save-btn" type="submit" className="btn btn-primary">
                  Lưu thông tin dự án
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: RECORD SIDE PROJECT PAYMENT MILESTONE */}
      {payModalPrj && (
        <div className="modal-backdrop" onClick={() => setPayModalPrj(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="panel-header">
              <div>
                <h2 className="panel-title">Ghi Nhận Đợt Thanh Toán — {payModalPrj.name}</h2>
                <p className="panel-subtitle">
                  Còn chưa thu:{' '}
                  <strong className="money-num text-out">
                    {formatVND(payModalPrj.metrics.remainingAmount, { masked })}
                  </strong>{' '}
                  / Tổng Net {formatVND(payModalPrj.metrics.netReceivableTarget, { masked })}
                </p>
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPayModalPrj(null)}>
                Đóng
              </button>
            </div>

            <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', marginBottom: '0.85rem' }}>
              {[30, 50, 70].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  className="ai-prompt-chip small"
                  onClick={() => {
                    const calc = Math.round((payModalPrj.metrics.netReceivableTarget * pct) / 100);
                    setPayAmt(String(calc));
                    setPayPct(String(pct));
                    setPayNote(`Thu đợt ${pct}% giá trị dự án`);
                  }}
                >
                  Chọn {pct}%
                </button>
              ))}
              <button
                type="button"
                className="ai-prompt-chip small accent"
                onClick={() => {
                  setPayAmt(String(payModalPrj.metrics.remainingAmount));
                  setPayPct('');
                  setPayNote('Thu nốt phần còn lại (Hoàn tất 100%)');
                }}
              >
                Thu nốt phần còn lại ({formatVND(payModalPrj.metrics.remainingAmount, { compact: true })})
              </button>
            </div>

            <form onSubmit={handleProjectPaymentSubmit} className="form-grid">
              <div className="form-field">
                <label htmlFor="pmt-amount-input">Số tiền thực nhận (VND)</label>
                <input
                  id="pmt-amount-input"
                  type="text"
                  className="input money-num"
                  placeholder="Ví dụ: 5tr hoặc nhập %"
                  value={payAmt}
                  onChange={(e) => setPayAmt(e.target.value)}
                />
              </div>
              <div className="form-field">
                <label htmlFor="pmt-pct-input">Hoặc theo % giá trị Net</label>
                <input
                  id="pmt-pct-input"
                  type="number"
                  min={1}
                  max={100}
                  className="input money-num"
                  placeholder="Ví dụ: 50 (%)"
                  value={payPct}
                  onChange={(e) => setPayPct(e.target.value)}
                />
              </div>
              <div className="form-field">
                <label htmlFor="pmt-date-input">Ngày nhận tiền</label>
                <input
                  id="pmt-date-input"
                  type="date"
                  className="input money-num"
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
                  <option value="existing">Đã nhận từ trước (Chỉ cập nhật tiến độ, không cộng thêm vào ví)</option>
                </select>
              </div>
              <div className="form-field full">
                <label htmlFor="pmt-note-input">Nội dung đợt thanh toán</label>
                <input
                  id="pmt-note-input"
                  type="text"
                  className="input"
                  placeholder="Ví dụ: Đợt 1 - Tạm ứng 50% / Đợt 2 - Quyết toán..."
                  value={payNote}
                  onChange={(e) => setPayNote(e.target.value)}
                />
              </div>
              <div className="form-field full modal-sticky-actions">
                <button type="button" className="btn btn-secondary" onClick={() => setPayModalPrj(null)}>
                  Hủy
                </button>
                <button id="pmt-submit-btn" type="submit" className="btn btn-primary">
                  Xác nhận Cập Nhật Đợt Thu
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: CREATE / EDIT DEBT (CHO VAY / ĐI VAY) */}
      {showDebtModal && (
        <div className="modal-backdrop" onClick={() => setShowDebtModal(false)}>
          <div className="modal-card wide" onClick={(e) => e.stopPropagation()}>
            <div className="panel-header">
              <div>
                <h2 className="panel-title">
                  {debtEditId ? 'Cập Nhật Khoản Công Nợ' : 'Ghi Nhận Khoản Cho Vay / Đi Vay'}
                </h2>
                <p className="panel-subtitle">
                  Hỗ trợ ghi rõ khoản chưa thu (0%) hoặc đã thu/trả 1 phần (ví dụ 50%)
                </p>
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowDebtModal(false)}>
                Đóng
              </button>
            </div>

            <form onSubmit={handleSaveDebt} className="form-grid">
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
                <label htmlFor="debt-amount-input">Tổng số tiền gốc (VND)</label>
                <input
                  id="debt-amount-input"
                  type="text"
                  className="input money-num"
                  placeholder="Ví dụ: 10tr hoặc 5.000.000"
                  value={debtAmt}
                  onChange={(e) => setDebtAmt(e.target.value)}
                />
              </div>

              <div className="form-field">
                <label htmlFor="debt-settled-input">
                  {debtType === 'receivable' ? 'Phần đã thu được từ trước (VND)' : 'Phần đã trả từ trước (VND)'}
                </label>
                <input
                  id="debt-settled-input"
                  type="text"
                  className="input money-num"
                  placeholder="Để trống nếu chưa thu/trả (0 ₫)"
                  value={debtInitialSettled}
                  onChange={(e) => setDebtInitialSettled(e.target.value)}
                />
                <div style={{ display: 'flex', gap: '0.3rem', marginTop: '0.35rem', flexWrap: 'wrap' }}>
                  {[0, 25, 50].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      className="ai-prompt-chip small"
                      onClick={() => {
                        const base = parseShorthandAmount(debtAmt) ?? 0;
                        setDebtInitialSettled(pct === 0 ? '' : String(Math.round((base * pct) / 100)));
                      }}
                    >
                      {pct === 0 ? 'Chưa thu 0%' : `Đã thu ${pct}%`}
                    </button>
                  ))}
                </div>
              </div>

              {!debtEditId ? (
                <div className="form-field">
                  <label htmlFor="debt-wallet-select">Nguồn tiền trích / nhận</label>
                  <select
                    id="debt-wallet-select"
                    className="select"
                    value={debtWalletId}
                    onChange={(e) => setDebtWalletId(e.target.value)}
                  >
                    <option value="existing">Khoản nợ có sẵn từ trước (Không trừ/cộng ví hôm nay)</option>
                    {liquidWallets.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="form-field">
                  <label htmlFor="debt-due-input">Ngày hẹn thu / trả</label>
                  <input
                    id="debt-due-input"
                    type="date"
                    className="input money-num"
                    value={debtDueDate}
                    onChange={(e) => setDebtDueDate(e.target.value)}
                  />
                </div>
              )}

              {!debtEditId && (
                <div className="form-field">
                  <label htmlFor="debt-due-input">Ngày hẹn thu / trả (tùy chọn)</label>
                  <input
                    id="debt-due-input"
                    type="date"
                    className="input money-num"
                    value={debtDueDate}
                    onChange={(e) => setDebtDueDate(e.target.value)}
                  />
                </div>
              )}

              <div className="form-field">
                <label htmlFor="debt-title-input">Nội dung / Lý do vay</label>
                <input
                  id="debt-title-input"
                  type="text"
                  className="input"
                  placeholder="Ví dụ: Cho mượn ngắn hạn, ứng tiền..."
                  value={debtTitle}
                  onChange={(e) => setDebtTitle(e.target.value)}
                />
              </div>

              <div className="form-field full modal-sticky-actions">
                <button type="button" className="btn btn-secondary" onClick={() => setShowDebtModal(false)}>
                  Hủy
                </button>
                <button id="debt-submit-btn" type="submit" className="btn btn-primary">
                  {debtEditId ? 'Lưu cập nhật công nợ' : 'Lưu vào Sổ Công Nợ'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 4: SETTLE DEBT (PARTIAL OR FULL) */}
      {settleTarget && (
        <div className="modal-backdrop" onClick={() => setSettleTarget(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="panel-header">
              <div>
                <h2 className="panel-title">
                  {settleTarget.type === 'receivable' ? 'Thu Hồi Nợ' : 'Trả Khoản Vay'} —{' '}
                  {settleTarget.person}
                </h2>
                <p className="panel-subtitle">
                  Còn lại:{' '}
                  <strong className="money-num text-out">
                    {formatVND(settleTarget.metrics.remainingAmount, { masked })}
                  </strong>{' '}
                  / Gốc {formatVND(settleTarget.metrics.principal, { masked })}
                </p>
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSettleTarget(null)}>
                Đóng
              </button>
            </div>

            <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', marginBottom: '0.85rem' }}>
              {[25, 50].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  className="ai-prompt-chip small"
                  onClick={() => {
                    const calc = Math.min(
                      settleTarget.metrics.remainingAmount,
                      Math.round((settleTarget.metrics.principal * pct) / 100)
                    );
                    setSettleAmt(String(calc));
                    setSettlePct(String(pct));
                  }}
                >
                  {settleTarget.type === 'receivable' ? `Thu ${pct}%` : `Trả ${pct}%`}
                </button>
              ))}
              <button
                type="button"
                className="ai-prompt-chip small accent"
                onClick={() => {
                  setSettleAmt(String(settleTarget.metrics.remainingAmount));
                  setSettlePct('');
                }}
              >
                Tất toán hết 100% ({formatVND(settleTarget.metrics.remainingAmount, { compact: true })})
              </button>
            </div>

            <form onSubmit={handleSettleSubmit} className="form-grid">
              <div className="form-field">
                <label htmlFor="settle-amt-input">Số tiền thu / trả đợt này (VND)</label>
                <input
                  id="settle-amt-input"
                  type="text"
                  className="input money-num"
                  value={settleAmt}
                  onChange={(e) => setSettleAmt(e.target.value)}
                />
              </div>
              <div className="form-field">
                <label htmlFor="settle-date-input">Ngày thu / trả</label>
                <input
                  id="settle-date-input"
                  type="date"
                  className="input money-num"
                  value={settleDate}
                  onChange={(e) => setSettleDate(e.target.value)}
                />
              </div>
              <div className="form-field full">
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
                  <option value="existing">Đã thu / trả trước đó (Chỉ gạch nợ, không đổi số dư ví)</option>
                </select>
              </div>
              <div className="form-field full">
                <label htmlFor="settle-note-input">Ghi chú đợt gạch nợ</label>
                <input
                  id="settle-note-input"
                  type="text"
                  className="input"
                  placeholder="Ví dụ: Trả đợt 1 (50%)..."
                  value={settleNote}
                  onChange={(e) => setSettleNote(e.target.value)}
                />
              </div>
              <div className="form-field full modal-sticky-actions">
                <button type="button" className="btn btn-secondary" onClick={() => setSettleTarget(null)}>
                  Hủy
                </button>
                <button id="settle-submit-btn" type="submit" className="btn btn-primary">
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
