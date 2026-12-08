import { useState } from 'react';
import { getTodayISO } from '../core/financeEngine.js';
import { formatVND, parseShorthandAmount } from '../core/quickParser.js';

export default function OpeningBalanceModal({ state, onClose, onSaveOpeningBalances }) {
  const liquidWallets = (state.wallets || []).filter((w) => w.type !== 'credit');
  const creditCards = (state.wallets || []).filter((w) => w.type === 'credit');
  const investments = state.investments || [];

  const [walletValues, setWalletValues] = useState(() => {
    const init = {};
    for (const w of state.wallets || []) {
      init[w.id] = String(w.type === 'credit' ? w.currentDebt || '' : w.balance || '');
    }
    return init;
  });

  const [invValues, setInvValues] = useState(() => {
    const init = {};
    for (const inv of investments) {
      init[inv.id] = {
        principal: String(inv.netPrincipal || ''),
        currentValue: String(inv.currentValue || ''),
      };
    }
    return init;
  });

  const [snapDate, setSnapDate] = useState(getTodayISO());

  // Compute live preview of total opening net worth
  const previewLiquid = liquidWallets.reduce(
    (s, w) => s + (parseShorthandAmount(walletValues[w.id]) ?? 0),
    0
  );
  const previewInv = investments.reduce((s, inv) => {
    const v = invValues[inv.id] || {};
    const cur =
      v.currentValue !== '' && v.currentValue !== undefined
        ? parseShorthandAmount(v.currentValue) ?? 0
        : parseShorthandAmount(v.principal) ?? 0;
    return s + cur;
  }, 0);
  const previewDebt = creditCards.reduce(
    (s, c) => s + (parseShorthandAmount(walletValues[c.id]) ?? 0),
    0
  );
  const previewNet = previewLiquid + previewInv - previewDebt;

  function handleSubmit(e) {
    e.preventDefault();
    const walletsPayload = (state.wallets || []).map((w) => {
      const parsed = parseShorthandAmount(walletValues[w.id]) ?? 0;
      return w.type === 'credit'
        ? { id: w.id, currentDebt: parsed }
        : { id: w.id, balance: parsed };
    });

    const invPayload = investments.map((inv) => {
      const entry = invValues[inv.id] || {};
      const principal = parseShorthandAmount(entry.principal) ?? 0;
      const currentValue =
        entry.currentValue !== '' && entry.currentValue !== undefined
          ? parseShorthandAmount(entry.currentValue) ?? principal
          : principal;
      return {
        id: inv.id,
        principal,
        currentValue,
      };
    });

    onSaveOpeningBalances({
      wallets: walletsPayload,
      investments: invPayload,
      date: snapDate,
    });
    onClose();
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card wide"
        role="dialog"
        aria-label="Khai báo số dư có sẵn đầu kỳ"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="panel-header">
          <div>
            <h2 className="panel-title">Khai Báo Tài Sản &amp; Tiết Kiệm Có Sẵn Từ Trước</h2>
            <p className="panel-subtitle">
              Nhập số dư sẵn có ban đầu — KHÔNG tính là dòng tiền thu nhập (inflow) tháng này
            </p>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            Đóng
          </button>
        </div>

        <div className="notice-box" style={{ marginBottom: '1rem' }}>
          <strong>Nguyên tắc kế toán chuẩn:</strong> Các khoản tiết kiệm sẵn có từ trước (Ví linh hoạt MoMo, Crypto, số dư Ngân hàng hiện tại...) sẽ được ghi nhận là{' '}
          <strong>Số dư có sẵn đầu kỳ</strong> — cộng thẳng vào <em>Tổng Tài Sản Ròng (Net Worth)</em>,{' '}
          <strong>KHÔNG cộng vào Dòng tiền vào tháng này</strong> và không làm nhảy vọt giả trên biểu đồ.
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
          {/* Section 1: Pre-existing Savings & Investments */}
          <div>
            <div className="section-kicker">1. Khoản Tiết Kiệm &amp; Đầu Tư Có Sẵn Từ Trước</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem', marginTop: '0.5rem' }}>
              {investments.map((inv) => (
                <div
                  key={inv.id}
                  style={{
                    padding: '0.75rem',
                    border: '1px solid var(--border-subtle)',
                    background: 'var(--bg-muted)',
                  }}
                >
                  <div style={{ fontWeight: 700, fontSize: '0.88rem', marginBottom: '0.45rem' }}>
                    {inv.name}
                  </div>
                  <div className="form-grid">
                    <div className="form-field">
                      <label htmlFor={`open-inv-p-${inv.id}`}>Số vốn gốc đã có sẵn (VND)</label>
                      <input
                        id={`open-inv-p-${inv.id}`}
                        type="text"
                        className="input money-num"
                        placeholder="Ví dụ: 35tr hoặc 0"
                        value={invValues[inv.id]?.principal ?? ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          setInvValues((prev) => ({
                            ...prev,
                            [inv.id]: {
                              principal: val,
                              currentValue:
                                prev[inv.id]?.currentValue === prev[inv.id]?.principal ||
                                !prev[inv.id]?.currentValue
                                  ? val
                                  : prev[inv.id]?.currentValue,
                            },
                          }));
                        }}
                      />
                    </div>
                    <div className="form-field">
                      <label htmlFor={`open-inv-v-${inv.id}`}>
                        Giá trị hiện tại (để trống nếu bằng vốn gốc)
                      </label>
                      <input
                        id={`open-inv-v-${inv.id}`}
                        type="text"
                        className="input money-num"
                        placeholder="Ví dụ: 36tr2"
                        value={invValues[inv.id]?.currentValue ?? ''}
                        onChange={(e) =>
                          setInvValues((prev) => ({
                            ...prev,
                            [inv.id]: {
                              ...prev[inv.id],
                              currentValue: e.target.value,
                            },
                          }))
                        }
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Section 2: Liquid Bank / E-Wallet / Cash */}
          <div>
            <div className="section-kicker">2. Số Dư Ngân Hàng, Ví Điện Tử &amp; Tiền Mặt Hiện Có</div>
            <div className="form-grid" style={{ marginTop: '0.5rem' }}>
              {liquidWallets.map((w) => (
                <div className="form-field" key={w.id}>
                  <label htmlFor={`open-w-${w.id}`}>{w.name}</label>
                  <input
                    id={`open-w-${w.id}`}
                    type="text"
                    className="input money-num"
                    placeholder="Ví dụ: 15tr hoặc 2tr5"
                    value={walletValues[w.id] ?? ''}
                    onChange={(e) =>
                      setWalletValues((prev) => ({ ...prev, [w.id]: e.target.value }))
                    }
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Section 3: Credit Cards */}
          {creditCards.length > 0 && (
            <div>
              <div className="section-kicker">3. Dư Nợ Thẻ Tín Dụng Hiện Có (Nếu có)</div>
              <div className="form-grid" style={{ marginTop: '0.5rem' }}>
                {creditCards.map((c) => (
                  <div className="form-field" key={c.id}>
                    <label htmlFor={`open-c-${c.id}`}>{c.name} (Dư nợ chưa trả)</label>
                    <input
                      id={`open-c-${c.id}`}
                      type="text"
                      className="input money-num"
                      placeholder="0"
                      value={walletValues[c.id] ?? ''}
                      onChange={(e) =>
                        setWalletValues((prev) => ({ ...prev, [c.id]: e.target.value }))
                      }
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Date & Live Summary */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '0.75rem',
              padding: '0.8rem',
              border: '1px solid var(--border-strong)',
              background: 'var(--bg-muted)',
            }}
          >
            <div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>
                Tài Sản Ròng đầu kỳ dự kiến (Thu nhập kỳ này vẫn giữ = 0 ₫)
              </div>
              <div className="money-num text-accent" style={{ fontSize: '1.15rem', fontWeight: 700 }}>
                {formatVND(previewNet)}
              </div>
            </div>
            <div className="form-field" style={{ minWidth: 150 }}>
              <label htmlFor="open-snap-date">Ngày chốt mốc đầu kỳ</label>
              <input
                id="open-snap-date"
                type="date"
                className="input"
                value={snapDate}
                onChange={(e) => setSnapDate(e.target.value)}
              />
            </div>
          </div>

          <div style={{ display: 'flex', gap: '0.6rem', justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Để sau
            </button>
            <button id="save-opening-balances-btn" type="submit" className="btn btn-primary">
              Lưu Số Dư Có Sẵn (Đầu Kỳ)
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
