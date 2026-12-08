import { useMemo, useState } from 'react';
import { isDateInWindow } from '../core/financeEngine.js';
import { formatVND, normalizeVi, parseShorthandAmount } from '../core/quickParser.js';
import { exportTransactionsCSV } from '../core/storageAndSync.js';
import { IconTrash } from './Icons.jsx';

const KIND_LABELS = {
  income: { label: 'Thu nhập', badge: 'badge-in', sign: '+' },
  expense: { label: 'Chi tiêu', badge: 'badge-out', sign: '-' },
  transfer: { label: 'Chuyển nội bộ', badge: 'badge-neutral', sign: '' },
  card_payment: { label: 'Trả sao kê thẻ', badge: 'badge-amber', sign: '' },
  investment_in: { label: 'Nạp tích lũy', badge: 'badge-terracotta', sign: '' },
  investment_out: { label: 'Rút tích lũy', badge: 'badge-rose', sign: '' },
  debt_out: { label: 'Cho vay / Trả nợ', badge: 'badge-neutral', sign: '' },
  debt_in: { label: 'Thu nợ / Đi vay', badge: 'badge-in', sign: '' },
};

export default function CashflowView({
  state,
  overview,
  masked,
  onDeleteTransaction,
  onUpdateCategoryCap,
  onAddRecurringBill,
  onPayRecurringBill,
  onDeleteRecurringBill,
}) {
  const [subTab, setSubTab] = useState('ledger'); // 'ledger' | 'budgets' | 'bills'
  const [scope, setScope] = useState('cycle'); // 'cycle' | 'all'
  const [searchQuery, setSearchQuery] = useState('');
  const [kindFilter, setKindFilter] = useState('all');
  const [walletFilter, setWalletFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');

  // Category cap edit local draft
  const [editingCatId, setEditingCatId] = useState('');
  const [capInput, setCapInput] = useState('');

  // New recurring bill form
  const [billTitle, setBillTitle] = useState('');
  const [billAmount, setBillAmount] = useState('');
  const [billDueDay, setBillDueDay] = useState('5');
  const [billWalletId, setBillWalletId] = useState(state.wallets[0]?.id || '');
  const [billCatId, setBillCatId] = useState('cat_housing');

  const walletMap = useMemo(
    () => new Map((state.wallets || []).map((w) => [w.id, w.name])),
    [state.wallets]
  );
  const catMap = useMemo(
    () => new Map((state.categories || []).map((c) => [c.id, c.name])),
    [state.categories]
  );

  const filteredTx = useMemo(() => {
    const q = normalizeVi(searchQuery);
    return (state.transactions || []).filter((tx) => {
      if (scope === 'cycle' && !isDateInWindow(tx.date, overview.window)) {
        return false;
      }
      if (kindFilter !== 'all' && tx.kind !== kindFilter) {
        return false;
      }
      if (
        walletFilter !== 'all' &&
        tx.walletId !== walletFilter &&
        tx.toWalletId !== walletFilter
      ) {
        return false;
      }
      if (categoryFilter !== 'all' && tx.categoryId !== categoryFilter) {
        return false;
      }
      if (q) {
        const hay = normalizeVi(
          `${tx.note} ${catMap.get(tx.categoryId) || ''} ${walletMap.get(tx.walletId) || ''} ${tx.amount} ${tx.date}`
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    state.transactions,
    scope,
    overview.window,
    kindFilter,
    walletFilter,
    categoryFilter,
    searchQuery,
    catMap,
    walletMap,
  ]);

  const filteredTotals = useMemo(() => {
    let totalIn = 0;
    let totalOut = 0;
    for (const tx of filteredTx) {
      if (tx.kind === 'income') totalIn += Number(tx.amount) || 0;
      else if (tx.kind === 'expense') totalOut += Number(tx.amount) || 0;
    }
    return { totalIn, totalOut };
  }, [filteredTx]);

  function handleDownloadCSV() {
    const csv = exportTransactionsCSV(state, filteredTx);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `so-thu-chi-${overview.window.cycleKey}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleSaveCap(catId) {
    const parsed = parseShorthandAmount(capInput) ?? 0;
    onUpdateCategoryCap(catId, parsed);
    setEditingCatId('');
    setCapInput('');
  }

  function handleCreateBill(e) {
    e.preventDefault();
    const parsedAmt = parseShorthandAmount(billAmount);
    if (!billTitle.trim() || !parsedAmt || parsedAmt <= 0) return;
    onAddRecurringBill({
      title: billTitle.trim(),
      amount: parsedAmt,
      dueDay: Number(billDueDay) || 5,
      walletId: billWalletId,
      categoryId: billCatId,
    });
    setBillTitle('');
    setBillAmount('');
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1rem' }}>
        <div className="segmented">
          <button
            type="button"
            id="cashflow-tab-ledger"
            className={subTab === 'ledger' ? 'active' : ''}
            onClick={() => setSubTab('ledger')}
          >
            Sổ giao dịch ({filteredTx.length})
          </button>
          <button
            type="button"
            id="cashflow-tab-budgets"
            className={subTab === 'budgets' ? 'active' : ''}
            onClick={() => setSubTab('budgets')}
          >
            Hạn mức danh mục
          </button>
          <button
            type="button"
            id="cashflow-tab-bills"
            className={subTab === 'bills' ? 'active' : ''}
            onClick={() => setSubTab('bills')}
          >
            Chi cố định hàng tháng ({(state.recurringBills || []).length})
          </button>
        </div>

        {subTab === 'ledger' && (
          <button
            type="button"
            id="export-csv-btn"
            className="btn btn-secondary btn-sm"
            onClick={handleDownloadCSV}
          >
            Xuất Excel / CSV
          </button>
        )}
      </div>

      {subTab === 'ledger' && (
        <section className="panel">
          <div className="filter-bar">
            <input
              id="ledger-search-input"
              type="search"
              className="input"
              style={{ flex: '1 1 220px' }}
              placeholder="Tìm tức thì: nội dung, danh mục, số tiền, ngày..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            <select
              id="ledger-scope-filter"
              className="select"
              value={scope}
              onChange={(e) => setScope(e.target.value)}
            >
              <option value="cycle">Trong {overview.window.label}</option>
              <option value="all">Toàn bộ lịch sử</option>
            </select>
            <select
              id="ledger-kind-filter"
              className="select"
              value={kindFilter}
              onChange={(e) => setKindFilter(e.target.value)}
            >
              <option value="all">Mọi loại dòng tiền</option>
              <option value="expense">Chỉ Chi tiêu</option>
              <option value="income">Chỉ Thu nhập</option>
              <option value="transfer">Chuyển khoản nội bộ</option>
              <option value="card_payment">Thanh toán sao kê thẻ</option>
              <option value="investment_in">Nạp Đầu tư / Tiết kiệm</option>
              <option value="investment_out">Rút Đầu tư / Tiết kiệm</option>
              <option value="debt_out">Cho vay / Trả nợ</option>
              <option value="debt_in">Thu nợ / Đi vay</option>
            </select>
            <select
              id="ledger-wallet-filter"
              className="select"
              value={walletFilter}
              onChange={(e) => setWalletFilter(e.target.value)}
            >
              <option value="all">Tất cả Ví / Thẻ</option>
              {(state.wallets || []).map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
            <select
              id="ledger-category-filter"
              className="select"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="all">Tất cả Danh mục</option>
              {(state.categories || []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '0.6rem',
              padding: '0.6rem 0.8rem',
              background: 'var(--bg-muted)',
              border: '1px solid var(--border-subtle)',
              marginBottom: '0.75rem',
              fontSize: '0.82rem',
            }}
          >
            <span>
              Kết quả lọc: <strong>{filteredTx.length}</strong> bản ghi
            </span>
            <div style={{ display: 'flex', gap: '1rem' }}>
              <span>
                Tổng Thu lọc:{' '}
                <strong className="money-num text-in">
                  +{formatVND(filteredTotals.totalIn, { masked })}
                </strong>
              </span>
              <span>
                Tổng Chi lọc:{' '}
                <strong className="money-num text-out">
                  -{formatVND(filteredTotals.totalOut, { masked })}
                </strong>
              </span>
            </div>
          </div>

          {filteredTx.length === 0 ? (
            <div className="empty-state">
              Không tìm thấy giao dịch nào khớp với bộ lọc hiện tại.
            </div>
          ) : (
            <div className="divide-list">
              {filteredTx.map((tx) => {
                const info = KIND_LABELS[tx.kind] || KIND_LABELS.expense;
                return (
                  <div className="list-row" key={tx.id}>
                    <div className="row-main">
                      <div className="row-title">
                        {tx.note || catMap.get(tx.categoryId) || info.label}
                      </div>
                      <div className="row-meta">
                        <span className={`badge ${info.badge}`}>{info.label}</span>
                        <span>{tx.date}</span>
                        <span>•</span>
                        <span>
                          {walletMap.get(tx.walletId) || 'Ví'}
                          {tx.toWalletId ? ` → ${walletMap.get(tx.toWalletId) || ''}` : ''}
                        </span>
                        {tx.categoryId && (
                          <>
                            <span>•</span>
                            <span>{catMap.get(tx.categoryId)}</span>
                          </>
                        )}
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
                        {info.sign}
                        {formatVND(tx.amount, { masked })}
                      </strong>
                      <button
                        type="button"
                        id={`delete-tx-${tx.id}`}
                        className="icon-btn"
                        style={{ width: 30, height: 30 }}
                        title="Xóa & hoàn tác số dư giao dịch này"
                        onClick={() => onDeleteTransaction(tx.id)}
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
      )}

      {subTab === 'budgets' && (
        <section className="panel">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Thiết Lập Trần Ngân Sách Danh Mục ({overview.window.label})</h2>
              <p className="panel-subtitle">
                Cảnh báo Cam khi chạm 80% và cảnh báo Đỏ khi vượt 100% hạn mức tháng
              </p>
            </div>
          </div>

          <div className="divide-list">
            {overview.categoryBudgets.map((cat) => (
              <div
                className="list-row"
                key={cat.id}
                style={{ flexDirection: 'column', alignItems: 'stretch', gap: '0.45rem' }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <strong>{cat.name}</strong>
                    <span className="badge badge-neutral">
                      {cat.pillar === 'essential' ? 'Thiết yếu' : 'Linh hoạt'}
                    </span>
                    {cat.status === 'over' && <span className="badge badge-out">Vượt hạn mức</span>}
                    {cat.status === 'warning' && <span className="badge badge-amber">Sắp chạm trần ({cat.usagePercent}%)</span>}
                  </div>

                  {editingCatId === cat.id ? (
                    <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
                      <input
                        type="text"
                        className="input"
                        style={{ width: 130, padding: '0.32rem 0.55rem' }}
                        placeholder="Vd: 4tr hoặc 4500k"
                        value={capInput}
                        onChange={(e) => setCapInput(e.target.value)}
                      />
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => handleSaveCap(cat.id)}
                      >
                        Lưu
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => setEditingCatId('')}
                      >
                        Hủy
                      </button>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                      <span className="money-num" style={{ fontSize: '0.86rem' }}>
                        Đã chi <strong>{formatVND(cat.spent, { masked })}</strong> / Trần{' '}
                        <strong>{formatVND(cat.monthlyCap, { masked })}</strong>
                      </span>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => {
                          setEditingCatId(cat.id);
                          setCapInput(String(cat.monthlyCap));
                        }}
                      >
                        Sửa trần
                      </button>
                    </div>
                  )}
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
      )}

      {subTab === 'bills' && (
        <div className="grid-2">
          <section className="panel">
            <div className="panel-header">
              <div>
                <h2 className="panel-title">Danh Sách Chi Cố Định Hàng Tháng</h2>
                <p className="panel-subtitle">
                  Bấm 1 chạm để gạch hoàn thành và tự ghi giao dịch trừ ví trong {overview.window.label}
                </p>
              </div>
            </div>

            {(state.recurringBills || []).length === 0 ? (
              <div className="empty-state">
                Chưa có khoản chi cố định nào (ví dụ: Tiền thuê nhà, Điện nước, Internet, Phí quản lý...).
              </div>
            ) : (
              <div className="divide-list">
                {(state.recurringBills || []).map((bill) => {
                  const isPaid = (bill.paidCycles || []).includes(overview.window.cycleKey);
                  return (
                    <div className="list-row" key={bill.id}>
                      <div className="row-main">
                        <div className="row-title">{bill.title}</div>
                        <div className="row-meta">
                          <span>Ngày {bill.dueDay} hàng tháng</span>
                          <span>•</span>
                          <span>{walletMap.get(bill.walletId)}</span>
                          <span>•</span>
                          {isPaid ? (
                            <span className="badge badge-in">Đã trả kỳ này</span>
                          ) : (
                            <span className="badge badge-amber">Chưa trả</span>
                          )}
                        </div>
                      </div>
                      <div className="row-right">
                        <strong className="money-num">{formatVND(bill.amount, { masked })}</strong>
                        {!isPaid && (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => onPayRecurringBill(bill.id)}
                          >
                            Ghi đã trả
                          </button>
                        )}
                        <button
                          type="button"
                          className="icon-btn"
                          style={{ width: 30, height: 30 }}
                          onClick={() => onDeleteRecurringBill(bill.id)}
                          title="Xóa khoản định kỳ"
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

          <section className="panel">
            <div className="panel-header">
              <div>
                <h2 className="panel-title">Thêm Khoản Chi Cố Định Mới</h2>
                <p className="panel-subtitle">Tự động nhắc lại ở mỗi chu kỳ lương/tháng mới</p>
              </div>
            </div>

            <form onSubmit={handleCreateBill} className="form-grid">
              <div className="form-field full">
                <label htmlFor="bill-title-input">Tên hóa đơn / Khoản chi cố định</label>
                <input
                  id="bill-title-input"
                  type="text"
                  className="input"
                  placeholder="Ví dụ: Tiền nhà, Internet + Điện nước, Gói iCloud..."
                  value={billTitle}
                  onChange={(e) => setBillTitle(e.target.value)}
                />
              </div>
              <div className="form-field">
                <label htmlFor="bill-amount-input">Số tiền dự kiến (VND)</label>
                <input
                  id="bill-amount-input"
                  type="text"
                  className="input"
                  placeholder="Ví dụ: 4tr5 hoặc 350k"
                  value={billAmount}
                  onChange={(e) => setBillAmount(e.target.value)}
                />
              </div>
              <div className="form-field">
                <label htmlFor="bill-day-input">Ngày đến hạn hàng tháng</label>
                <input
                  id="bill-day-input"
                  type="number"
                  min={1}
                  max={31}
                  className="input"
                  value={billDueDay}
                  onChange={(e) => setBillDueDay(e.target.value)}
                />
              </div>
              <div className="form-field">
                <label htmlFor="bill-wallet-select">Nguồn tiền thanh toán</label>
                <select
                  id="bill-wallet-select"
                  className="select"
                  value={billWalletId}
                  onChange={(e) => setBillWalletId(e.target.value)}
                >
                  {(state.wallets || []).map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-field">
                <label htmlFor="bill-cat-select">Danh mục ngân sách</label>
                <select
                  id="bill-cat-select"
                  className="select"
                  value={billCatId}
                  onChange={(e) => setBillCatId(e.target.value)}
                >
                  {(state.categories || [])
                    .filter((c) => c.type === 'expense')
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </select>
              </div>
              <div className="form-field full">
                <button id="bill-submit-btn" type="submit" className="btn btn-primary">
                  + Lưu khoản chi cố định
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
