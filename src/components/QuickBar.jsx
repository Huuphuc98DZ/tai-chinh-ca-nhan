import { useMemo, useState } from 'react';
import { formatVND, parseQuickCommand } from '../core/quickParser.js';
import { IconPlus } from './Icons.jsx';

export default function QuickBar({ state, onQuickRecord, onOpenDetailModal }) {
  const [text, setText] = useState('');
  const [flashMsg, setFlashMsg] = useState('');

  const parsed = useMemo(() => parseQuickCommand(text, state), [text, state]);

  function handleSubmit(e) {
    e.preventDefault();
    if (!parsed) return;
    onQuickRecord(parsed);
    setFlashMsg(
      `Đã ghi: ${parsed.kind === 'income' ? '+' : '-'}${formatVND(parsed.amount)} (${parsed.categoryName} • ${parsed.walletName})`
    );
    setText('');
    setTimeout(() => setFlashMsg(''), 3200);
  }

  function handleChipClick(tpl) {
    onQuickRecord({
      kind: tpl.kind,
      amount: tpl.amount,
      categoryId: tpl.categoryId,
      walletId: tpl.walletId,
      note: tpl.note,
    });
    setFlashMsg(`Đã ghi nhanh: ${tpl.label}`);
    setTimeout(() => setFlashMsg(''), 2500);
  }

  return (
    <section className="quick-bar-container" aria-label="Nhập nhanh giao dịch">
      <form className="quick-bar-form" onSubmit={handleSubmit}>
        <span className="badge badge-terracotta" style={{ flexShrink: 0 }}>
          Gõ nhanh 3s
        </span>
        <input
          id="quick-command-input"
          type="text"
          className="quick-bar-input"
          placeholder='Ví dụ: "cafe 35k momo", "ăn trưa 50k tiền mặt", "+lương 25tr vcb"...'
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        {parsed ? (
          <button id="quick-command-submit" type="submit" className="btn btn-primary btn-sm">
            Lưu ngay
          </button>
        ) : (
          <button
            id="open-quick-modal-btn"
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => onOpenDetailModal()}
          >
            <IconPlus size={14} /> Nhập chi tiết
          </button>
        )}
      </form>

      {parsed && (
        <div className="quick-preview-strip">
          <span className={`badge ${parsed.kind === 'income' ? 'badge-in' : 'badge-out'}`}>
            {parsed.kind === 'income' ? 'Dòng tiền VÀO' : 'Dòng tiền RA'}
          </span>
          <strong className="money-num">{formatVND(parsed.amount)}</strong>
          <span>•</span>
          <span>{parsed.categoryName}</span>
          <span>•</span>
          <span>Nguồn: {parsed.walletName}</span>
          <span>•</span>
          <span>Ghi chú: &ldquo;{parsed.note}&rdquo;</span>
        </div>
      )}

      {!parsed && flashMsg && (
        <div className="quick-preview-strip">
          <span className="badge badge-in">{flashMsg}</span>
        </div>
      )}

      <div className="quick-chips-row">
        <span style={{ fontSize: '0.74rem', color: 'var(--text-tertiary)', whiteSpace: 'nowrap' }}>
          1 chạm:
        </span>
        {(state.quickTemplates || []).map((tpl) => (
          <button
            key={tpl.id}
            id={`quick-chip-${tpl.id}`}
            type="button"
            className="chip-btn"
            onClick={() => handleChipClick(tpl)}
          >
            + {tpl.label}
          </button>
        ))}
      </div>
    </section>
  );
}
