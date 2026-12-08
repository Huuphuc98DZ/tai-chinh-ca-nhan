import { useState } from 'react';
import { getTodayISO } from '../core/financeEngine.js';
import { formatVND, parseShorthandAmount } from '../core/quickParser.js';
import { IconChart, IconTrash } from './Icons.jsx';

const WALLET_TYPE_LABELS = {
  bank: 'Ngân hàng',
  ewallet: 'Ví điện tử',
  cash: 'Tiền mặt',
  credit: 'Thẻ tín dụng',
};

export default function WalletsCardsView({
  state,
  overview,
  masked,
  onUpsertWallet,
  onAddTransaction,
  onAddInstallment,
  onPayInstallment,
  onDeleteInstallment,
  onInspectChart,
  onOpenOpeningModal,
}) {
  const liquidWallets = (state.wallets || []).filter((w) => w.type !== 'credit');
  const creditCards = (state.wallets || []).filter((w) => w.type === 'credit');

  // Edit / New Wallet form
  const [showWalletForm, setShowWalletForm] = useState(false);
  const [editId, setEditId] = useState('');
  const [wName, setWName] = useState('');
  const [wType, setWType] = useState('bank');
  const [wBalance, setWBalance] = useState('');
  const [wAliases, setWAliases] = useState('');
  const [wLimit, setWLimit] = useState('50tr');
  const [wDebt, setWDebt] = useState('0');
  const [wStatementDay, setWStatementDay] = useState('20');
  const [wDueDay, setWDueDay] = useState('5');
  const [wIsOpening, setWIsOpening] = useState(true);

  // Internal transfer / Credit card statement payment
  const [transferMode, setTransferMode] = useState('transfer'); // 'transfer' | 'card_payment'
  const [fromWallet, setFromWallet] = useState(liquidWallets[0]?.id || '');
  const [toWallet, setToWallet] = useState(liquidWallets[1]?.id || creditCards[0]?.id || '');
  const [transferAmt, setTransferAmt] = useState('');
  const [transferNote, setTransferNote] = useState('');

  // Installment form
  const [instTitle, setInstTitle] = useState('');
  const [instCardId, setInstCardId] = useState(creditCards[0]?.id || '');
  const [instTotal, setInstTotal] = useState('');
  const [instMonths, setInstMonths] = useState('6');
  const [instMonthly, setInstMonthly] = useState('');

  function openEditWallet(w) {
    setEditId(w.id);
    setWName(w.name);
    setWType(w.type);
    setWBalance(String(w.balance || 0));
    setWAliases((w.aliases || []).join(', '));
    setWLimit(String(w.creditLimit || 50000000));
    setWDebt(String(w.currentDebt || 0));
    setWStatementDay(String(w.statementDay || 20));
    setWDueDay(String(w.dueDay || 5));
    const currentMetric = w.type === 'credit' ? Number(w.currentDebt) || 0 : Number(w.balance) || 0;
    setWIsOpening(currentMetric === 0 && (w.history || []).length === 0);
    setShowWalletForm(true);
  }

  function openNewWallet(defaultType = 'bank') {
    setEditId('');
    setWName('');
    setWType(defaultType);
    setWBalance('0');
    setWAliases('');
    setWLimit('50tr');
    setWDebt('0');
    setWStatementDay('20');
    setWDueDay('5');
    setWIsOpening(true);
    setShowWalletForm(true);
  }

  function handleSaveWallet(e) {
    e.preventDefault();
    if (!wName.trim()) return;
    onUpsertWallet({
      id: editId || undefined,
      name: wName.trim(),
      type: wType,
      aliasesText: wAliases,
      balance: parseShorthandAmount(wBalance) ?? 0,
      creditLimit: parseShorthandAmount(wLimit) ?? 0,
      currentDebt: parseShorthandAmount(wDebt) ?? 0,
      statementDay: Number(wStatementDay) || 20,
      dueDay: Number(wDueDay) || 5,
      isOpening: wIsOpening,
    });
    setShowWalletForm(false);
  }

  function handleTransferSubmit(e) {
    e.preventDefault();
    const amt = parseShorthandAmount(transferAmt);
    if (!amt || amt <= 0 || !fromWallet || !toWallet || fromWallet === toWallet) return;
    onAddTransaction({
      kind: transferMode,
      amount: amt,
      walletId: fromWallet,
      toWalletId: toWallet,
      date: getTodayISO(),
      note:
        transferNote.trim() ||
        (transferMode === 'card_payment' ? 'Thanh toán sao kê thẻ tín dụng' : 'Chuyển tiền nội bộ giữa các ví'),
    });
    setTransferAmt('');
    setTransferNote('');
  }

  function handleCreateInstallment(e) {
    e.preventDefault();
    const total = parseShorthandAmount(instTotal);
    if (!instTitle.trim() || !total || total <= 0 || !instCardId) return;
    const months = Math.max(1, Number(instMonths) || 6);
    const monthly = parseShorthandAmount(instMonthly) || Math.round(total / months);
    onAddInstallment({
      title: instTitle.trim(),
      walletId: instCardId,
      totalAmount: total,
      totalMonths: months,
      monthlyAmount: monthly,
    });
    setInstTitle('');
    setInstTotal('');
    setInstMonthly('');
  }

  return (
    <div>
      {/* Liquid Wallets & Internal Transfer */}
      <div className="grid-2">
        <section className="panel">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Ngân Hàng, Ví Điện Tử &amp; Tiền Mặt</h2>
              <p className="panel-subtitle">
                Tổng thanh khoản tức thì:{' '}
                <strong className="money-num text-in">
                  {formatVND(overview.liquidCash, { masked })}
                </strong>
              </p>
            </div>
            <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={onOpenOpeningModal}
              >
                Số dư đầu kỳ
              </button>
              <button
                type="button"
                id="add-wallet-btn"
                className="btn btn-secondary btn-sm"
                onClick={() => openNewWallet('bank')}
              >
                + Thêm ví / TK
              </button>
            </div>
          </div>

          <div className="divide-list">
            {liquidWallets.map((w) => (
              <div className="list-row" key={w.id}>
                <div className="row-main">
                  <div className="row-title">{w.name}</div>
                  <div className="row-meta">
                    <span className="badge badge-neutral">{WALLET_TYPE_LABELS[w.type]}</span>
                    {(w.aliases || []).length > 0 && (
                      <span>Gõ tắt: {(w.aliases || []).slice(0, 3).join(', ')}</span>
                    )}
                  </div>
                </div>
                <div className="row-right" style={{ flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                  <strong className="money-num">{formatVND(w.balance, { masked })}</strong>
                  <button
                    type="button"
                    id={`chart-wallet-${w.id}`}
                    className="btn btn-secondary btn-sm"
                    title={`Xem biểu đồ biến động riêng của ${w.name}`}
                    onClick={() => onInspectChart?.(`wallet:${w.id}`)}
                  >
                    <IconChart size={14} /> Biểu đồ
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => openEditWallet(w)}
                  >
                    Chỉnh số dư
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="panel">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Luân Chuyển Nội Bộ &amp; Thanh Toán Sao Kê</h2>
              <p className="panel-subtitle">
                Không bị tính trùng vào Chi tiêu hay Thu nhập tháng
              </p>
            </div>
          </div>

          <div className="segmented" style={{ marginBottom: '0.9rem' }}>
            <button
              type="button"
              className={transferMode === 'transfer' ? 'active' : ''}
              onClick={() => {
                setTransferMode('transfer');
                setToWallet(liquidWallets[1]?.id || liquidWallets[0]?.id || '');
              }}
            >
              Chuyển giữa các Ví
            </button>
            <button
              type="button"
              className={transferMode === 'card_payment' ? 'active' : ''}
              onClick={() => {
                setTransferMode('card_payment');
                if (creditCards[0]) setToWallet(creditCards[0].id);
              }}
            >
              Thanh toán Sao kê Thẻ
            </button>
          </div>

          <form onSubmit={handleTransferSubmit} className="form-grid">
            <div className="form-field">
              <label htmlFor="tr-from-select">Từ tài khoản / ví</label>
              <select
                id="tr-from-select"
                className="select"
                value={fromWallet}
                onChange={(e) => setFromWallet(e.target.value)}
              >
                {liquidWallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name} ({formatVND(w.balance, { compact: true, masked })})
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label htmlFor="tr-to-select">
                {transferMode === 'card_payment' ? 'Thẻ tín dụng cần trả' : 'Đến tài khoản / ví'}
              </label>
              <select
                id="tr-to-select"
                className="select"
                value={toWallet}
                onChange={(e) => setToWallet(e.target.value)}
              >
                {(transferMode === 'card_payment' ? creditCards : liquidWallets).map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}{' '}
                    {w.type === 'credit'
                      ? `(Nợ: ${formatVND(w.currentDebt, { compact: true, masked })})`
                      : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label htmlFor="tr-amount-input">Số tiền (VND)</label>
              <input
                id="tr-amount-input"
                type="text"
                className="input"
                placeholder="Ví dụ: 5tr hoặc 1tr250"
                value={transferAmt}
                onChange={(e) => setTransferAmt(e.target.value)}
              />
            </div>

            <div className="form-field">
              <label htmlFor="tr-note-input">Ghi chú</label>
              <input
                id="tr-note-input"
                type="text"
                className="input"
                placeholder="Nội dung chuyển..."
                value={transferNote}
                onChange={(e) => setTransferNote(e.target.value)}
              />
            </div>

            <div className="form-field full">
              <button id="tr-submit-btn" type="submit" className="btn btn-primary">
                {transferMode === 'card_payment'
                  ? 'Xác nhận Thanh toán Sao kê Thẻ'
                  : 'Thực hiện Chuyển khoản Nội bộ'}
              </button>
            </div>
          </form>
        </section>
      </div>

      {/* Credit Cards & Monthly Installments */}
      <div className="grid-2">
        <section className="panel">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Thẻ Tín Dụng (Credit Cards)</h2>
              <p className="panel-subtitle">
                Tổng dư nợ hiện tại:{' '}
                <strong className="money-num text-out">
                  {formatVND(overview.creditCardDebt, { masked })}
                </strong>{' '}
                / Hạn mức {formatVND(overview.totalCreditLimit, { masked, compact: true })}
              </p>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => openNewWallet('credit')}
            >
              + Thêm thẻ
            </button>
          </div>

          {creditCards.length === 0 ? (
            <div className="empty-state">Chưa cấu hình thẻ tín dụng nào.</div>
          ) : (
            <div className="divide-list">
              {creditCards.map((card) => {
                const limit = Number(card.creditLimit) || 1;
                const debt = Number(card.currentDebt) || 0;
                const pct = Math.min(100, Number(((debt / limit) * 100).toFixed(1)));
                return (
                  <div
                    className="list-row"
                    key={card.id}
                    style={{ flexDirection: 'column', alignItems: 'stretch', gap: '0.45rem' }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                      <div>
                        <div className="row-title">{card.name}</div>
                        <div className="row-meta">
                          <span className="badge badge-amber">Chốt sao kê ngày {card.statementDay}</span>
                          <span className="badge badge-rose">Hạn thanh toán ngày {card.dueDay}</span>
                        </div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <div className="money-num text-out" style={{ fontWeight: 700 }}>
                          Dư nợ: {formatVND(debt, { masked })}
                        </div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>
                          Còn khả dụng: {formatVND(Math.max(0, limit - debt), { masked })}
                        </div>
                      </div>
                    </div>

                    <div className="progress-track">
                      <div
                        className={`progress-fill ${pct >= 80 ? 'over' : pct >= 50 ? 'warning' : ''}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.45rem', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        id={`chart-wallet-${card.id}`}
                        className="btn btn-secondary btn-sm"
                        onClick={() => onInspectChart?.(`wallet:${card.id}`)}
                      >
                        <IconChart size={14} /> Biểu đồ dư nợ
                      </button>
                      {debt > 0 && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => {
                            setTransferMode('card_payment');
                            setToWallet(card.id);
                            setTransferAmt(String(debt));
                          }}
                        >
                          Điền lệnh tất toán
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => openEditWallet(card)}
                      >
                        Cấu hình thẻ
                      </button>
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
              <h2 className="panel-title">Theo Dõi Khoản Trả Góp Qua Thẻ</h2>
              <p className="panel-subtitle">Quản lý số kỳ còn lại và hạch toán từng tháng</p>
            </div>
          </div>

          {(state.installments || []).length > 0 && (
            <div className="divide-list" style={{ marginBottom: '1rem' }}>
              {(state.installments || []).map((inst) => {
                const paidThisCycle = (inst.paidCycles || []).includes(overview.window.cycleKey);
                const done = inst.paidMonths >= inst.totalMonths;
                return (
                  <div className="list-row" key={inst.id}>
                    <div className="row-main">
                      <div className="row-title">{inst.title}</div>
                      <div className="row-meta">
                        <span className={`badge ${done ? 'badge-in' : 'badge-terracotta'}`}>
                          Đã trả {inst.paidMonths}/{inst.totalMonths} kỳ
                        </span>
                        <span>Tổng gốc {formatVND(inst.totalAmount, { compact: true, masked })}</span>
                      </div>
                    </div>
                    <div className="row-right">
                      <strong className="money-num">
                        {formatVND(inst.monthlyAmount, { masked })}/th
                      </strong>
                      {!done && !paidThisCycle && (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => onPayInstallment(inst.id)}
                        >
                          Ghi kỳ này
                        </button>
                      )}
                      <button
                        type="button"
                        className="icon-btn"
                        style={{ width: 30, height: 30 }}
                        onClick={() => onDeleteInstallment(inst.id)}
                        title="Xóa khoản trả góp"
                      >
                        <IconTrash size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <form onSubmit={handleCreateInstallment} className="form-grid">
            <div className="form-field full">
              <label htmlFor="inst-title-input">Thêm khoản mua trả góp mới</label>
              <input
                id="inst-title-input"
                type="text"
                className="input"
                placeholder="Ví dụ: Điện thoại / Laptop / Thiết bị làm việc..."
                value={instTitle}
                onChange={(e) => setInstTitle(e.target.value)}
              />
            </div>
            <div className="form-field">
              <label htmlFor="inst-total-input">Tổng giá trị trả góp</label>
              <input
                id="inst-total-input"
                type="text"
                className="input"
                placeholder="Ví dụ: 18tr"
                value={instTotal}
                onChange={(e) => setInstTotal(e.target.value)}
              />
            </div>
            <div className="form-field">
              <label htmlFor="inst-months-input">Số tháng trả góp</label>
              <select
                id="inst-months-input"
                className="select"
                value={instMonths}
                onChange={(e) => setInstMonths(e.target.value)}
              >
                <option value="3">3 tháng</option>
                <option value="6">6 tháng</option>
                <option value="9">9 tháng</option>
                <option value="12">12 tháng</option>
                <option value="24">24 tháng</option>
              </select>
            </div>
            <div className="form-field">
              <label htmlFor="inst-card-select">Thẻ tín dụng</label>
              <select
                id="inst-card-select"
                className="select"
                value={instCardId}
                onChange={(e) => setInstCardId(e.target.value)}
              >
                {creditCards.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="form-field">
              <label htmlFor="inst-monthly-input">Mỗi tháng trả (để trống tự chia)</label>
              <input
                id="inst-monthly-input"
                type="text"
                className="input"
                placeholder="Tự chia đều nếu để trống"
                value={instMonthly}
                onChange={(e) => setInstMonthly(e.target.value)}
              />
            </div>
            <div className="form-field full">
              <button type="submit" className="btn btn-secondary">
                + Lưu kế hoạch trả góp
              </button>
            </div>
          </form>
        </section>
      </div>

      {/* Add / Edit Wallet Modal */}
      {showWalletForm && (
        <div className="modal-backdrop" onClick={() => setShowWalletForm(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="panel-header">
              <h2 className="panel-title">
                {editId ? 'Cập Nhật Nguồn Tiền / Thẻ' : 'Thêm Nguồn Tiền / Thẻ Mới'}
              </h2>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setShowWalletForm(false)}
              >
                Đóng
              </button>
            </div>
            <form onSubmit={handleSaveWallet} className="form-grid">
              <div className="form-field full">
                <label htmlFor="wallet-name-input">Tên tài khoản / Ví / Thẻ</label>
                <input
                  id="wallet-name-input"
                  type="text"
                  className="input"
                  placeholder="Ví dụ: Vietcombank Lương, MoMo, Thẻ VIB..."
                  value={wName}
                  onChange={(e) => setWName(e.target.value)}
                />
              </div>
              <div className="form-field">
                <label htmlFor="wallet-type-select">Phân loại</label>
                <select
                  id="wallet-type-select"
                  className="select"
                  value={wType}
                  onChange={(e) => setWType(e.target.value)}
                >
                  <option value="bank">Tài khoản Ngân hàng</option>
                  <option value="ewallet">Ví điện tử</option>
                  <option value="cash">Tiền mặt</option>
                  <option value="credit">Thẻ tín dụng (Credit Card)</option>
                </select>
              </div>
              <div className="form-field">
                <label htmlFor="wallet-alias-input">Từ khóa gõ nhanh (phân cách dấu phẩy)</label>
                <input
                  id="wallet-alias-input"
                  type="text"
                  className="input"
                  placeholder="vd: vcb, momo, vib"
                  value={wAliases}
                  onChange={(e) => setWAliases(e.target.value)}
                />
              </div>

              {wType !== 'credit' ? (
                <div className="form-field full">
                  <label htmlFor="wallet-balance-input">Số dư thực tế hiện tại (VND)</label>
                  <input
                    id="wallet-balance-input"
                    type="text"
                    className="input"
                    placeholder="Ví dụ: 15tr5 hoặc 2.500.000"
                    value={wBalance}
                    onChange={(e) => setWBalance(e.target.value)}
                  />
                </div>
              ) : (
                <>
                  <div className="form-field">
                    <label htmlFor="wallet-limit-input">Hạn mức thẻ (VND)</label>
                    <input
                      id="wallet-limit-input"
                      type="text"
                      className="input"
                      value={wLimit}
                      onChange={(e) => setWLimit(e.target.value)}
                    />
                  </div>
                  <div className="form-field">
                    <label htmlFor="wallet-debt-input">Dư nợ hiện tại (VND)</label>
                    <input
                      id="wallet-debt-input"
                      type="text"
                      className="input"
                      value={wDebt}
                      onChange={(e) => setWDebt(e.target.value)}
                    />
                  </div>
                  <div className="form-field">
                    <label htmlFor="wallet-stday-input">Ngày chốt sao kê hàng tháng</label>
                    <input
                      id="wallet-stday-input"
                      type="number"
                      min={1}
                      max={28}
                      className="input"
                      value={wStatementDay}
                      onChange={(e) => setWStatementDay(e.target.value)}
                    />
                  </div>
                  <div className="form-field">
                    <label htmlFor="wallet-dueday-input">Ngày đến hạn thanh toán</label>
                    <input
                      id="wallet-dueday-input"
                      type="number"
                      min={1}
                      max={28}
                      className="input"
                      value={wDueDay}
                      onChange={(e) => setWDueDay(e.target.value)}
                    />
                  </div>
                </>
              )}

              <div className="form-field full">
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '0.5rem',
                    padding: '0.55rem 0.65rem',
                    border: '1px solid var(--border-subtle)',
                    background: 'var(--bg-muted)',
                    fontWeight: 500,
                    fontSize: '0.78rem',
                    cursor: 'pointer',
                  }}
                >
                  <input
                    id="wallet-opening-checkbox"
                    type="checkbox"
                    checked={wIsOpening}
                    onChange={(e) => setWIsOpening(e.target.checked)}
                    style={{ marginTop: 2 }}
                  />
                  <span>
                    <strong>Số dư có sẵn đầu kỳ:</strong> Ghi nhận làm mốc nền tài sản sẵn có (KHÔNG tính vào dòng tiền thu/chi tháng này và không tạo bước nhảy giả trên biểu đồ).
                  </span>
                </label>
              </div>

              <div className="form-field full">
                <button id="wallet-save-btn" type="submit" className="btn btn-primary" style={{ width: '100%' }}>
                  Lưu cấu hình nguồn tiền
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
