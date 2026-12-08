import { useState } from 'react';
import { getTodayISO } from '../core/financeEngine.js';
import { formatVND, parseShorthandAmount } from '../core/quickParser.js';

const PRESETS = [
  { label: '35k', val: 35000 },
  { label: '50k', val: 50000 },
  { label: '100k', val: 100000 },
  { label: '200k', val: 200000 },
  { label: '500k', val: 500000 },
  { label: '1tr', val: 1000000 },
  { label: '5tr', val: 5000000 },
];

export default function QuickEntryModal({ state, initialKind = 'expense', onClose, onSubmit }) {
  const [kind, setKind] = useState(initialKind); // 'expense' | 'income' | 'transfer'
  const [amountStr, setAmountStr] = useState('');
  const [walletId, setWalletId] = useState(state.wallets[0]?.id || '');
  const [toWalletId, setToWalletId] = useState(state.wallets[1]?.id || '');
  const [categoryId, setCategoryId] = useState('cat_food');
  const [date, setDate] = useState(getTodayISO());
  const [note, setNote] = useState('');

  const matchingCategories = (state.categories || []).filter((c) =>
    kind === 'income' ? c.type === 'income' : c.type === 'expense'
  );

  const parsedPreview = parseShorthandAmount(amountStr) || 0;

  function handleKindSwitch(nextKind) {
    setKind(nextKind);
    const firstCat = (state.categories || []).find((c) =>
      nextKind === 'income' ? c.type === 'income' : c.type === 'expense'
    );
    if (firstCat) setCategoryId(firstCat.id);
  }

  function handleAppendTripleZero() {
    const rawDigits = amountStr.replace(/[^\d]/g, '');
    if (!rawDigits) return;
    setAmountStr(`${rawDigits}000`);
  }

  function handleFormSubmit(e) {
    e.preventDefault();
    const amt = parseShorthandAmount(amountStr);
    if (!amt || amt <= 0) return;
    onSubmit({
      kind,
      amount: amt,
      walletId,
      toWalletId: kind === 'transfer' ? toWalletId : '',
      categoryId: kind === 'transfer' ? '' : categoryId,
      date,
      note,
    });
    onClose();
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" role="dialog" aria-label="Ghi giao dịch mới" onClick={(e) => e.stopPropagation()}>
        <div className="panel-header">
          <h2 className="panel-title">Ghi Giao Dịch Mới</h2>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            Đóng
          </button>
        </div>

        <div className="segmented" style={{ width: '100%', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', marginBottom: '1rem' }}>
          <button
            type="button"
            id="modal-kind-expense"
            className={kind === 'expense' ? 'active' : ''}
            onClick={() => handleKindSwitch('expense')}
          >
            Chi tiêu (Out)
          </button>
          <button
            type="button"
            id="modal-kind-income"
            className={kind === 'income' ? 'active' : ''}
            onClick={() => handleKindSwitch('income')}
          >
            Thu nhập (In)
          </button>
          <button
            type="button"
            id="modal-kind-transfer"
            className={kind === 'transfer' ? 'active' : ''}
            onClick={() => handleKindSwitch('transfer')}
          >
            Chuyển ví
          </button>
        </div>

        <form onSubmit={handleFormSubmit} className="form-grid">
          <div className="form-field full">
            <label htmlFor="modal-amount-input">
              Số tiền VND{' '}
              {parsedPreview > 0 && (
                <strong className="money-num text-accent">({formatVND(parsedPreview)})</strong>
              )}
            </label>
            <input
              id="modal-amount-input"
              type="text"
              inputMode="decimal"
              autoFocus
              className="input money-num"
              style={{ fontSize: '1.15rem', fontWeight: 700 }}
              placeholder="Gõ 45k, 1tr5 hoặc 45000..."
              value={amountStr}
              onChange={(e) => setAmountStr(e.target.value)}
            />
            <div className="numpad-presets">
              <button type="button" className="preset-pill" onClick={handleAppendTripleZero}>
                +000
              </button>
              {PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  className="preset-pill"
                  onClick={() => setAmountStr(String(p.val))}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="form-field">
            <label htmlFor="modal-wallet-select">
              {kind === 'transfer' ? 'Từ ví / tài khoản' : 'Nguồn tiền / Thẻ'}
            </label>
            <select
              id="modal-wallet-select"
              className="select"
              value={walletId}
              onChange={(e) => setWalletId(e.target.value)}
            >
              {(state.wallets || []).map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </div>

          {kind === 'transfer' ? (
            <div className="form-field">
              <label htmlFor="modal-towallet-select">Đến ví / tài khoản</label>
              <select
                id="modal-towallet-select"
                className="select"
                value={toWalletId}
                onChange={(e) => setToWalletId(e.target.value)}
              >
                {(state.wallets || [])
                  .filter((w) => w.type !== 'credit')
                  .map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
              </select>
            </div>
          ) : (
            <div className="form-field">
              <label htmlFor="modal-cat-select">Danh mục</label>
              <select
                id="modal-cat-select"
                className="select"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
              >
                {matchingCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="form-field">
            <label htmlFor="modal-date-input">Ngày giao dịch</label>
            <input
              id="modal-date-input"
              type="date"
              className="input"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>

          <div className="form-field">
            <label htmlFor="modal-note-input">Ghi chú</label>
            <input
              id="modal-note-input"
              type="text"
              className="input"
              placeholder="Mô tả ngắn gọn..."
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>

          <div className="form-field full">
            <button id="modal-save-tx-btn" type="submit" className="btn btn-primary" style={{ width: '100%', padding: '0.72rem' }}>
              Lưu giao dịch
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
