import { useEffect, useRef, useState } from 'react';
import {
  executeAssistantAction,
  parseFinancialImageText,
  runGeminiAssistant,
  runLocalAssistant,
} from '../core/assistantEngine.js';
import { POPULAR_COINS, formatUsdt } from '../core/cryptoMarket.js';
import { getTodayISO } from '../core/financeEngine.js';
import { formatVND } from '../core/quickParser.js';
import { IconBot, IconCamera, IconSend, IconSettings, IconTrash } from './Icons.jsx';

const EXCHANGES = ['Bitget', 'Binance', 'OKX', 'Gate.io', 'Coinbase', 'Bybit', 'Khác'];

function makeMsgId() {
  return `msg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function readAndCompressImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        // 1. Vision quality JPEG (up to 1200px wide) for OCR / Gemini Vision
        const vScale = Math.min(1, 1200 / Math.max(1, img.width));
        const vw = Math.max(1, Math.round(img.width * vScale));
        const vh = Math.max(1, Math.round(img.height * vScale));
        const vCanvas = document.createElement('canvas');
        vCanvas.width = vw;
        vCanvas.height = vh;
        vCanvas.getContext('2d').drawImage(img, 0, 0, vw, vh);
        const visionDataUrl = vCanvas.toDataURL('image/jpeg', 0.86);
        const base64 = visionDataUrl.split(',')[1] || '';

        // 2. Compact thumbnail (up to 480px wide) for chat preview & saved screenshot proof
        const tScale = Math.min(1, 480 / Math.max(1, img.width));
        const tw = Math.max(1, Math.round(img.width * tScale));
        const th = Math.max(1, Math.round(img.height * tScale));
        const tCanvas = document.createElement('canvas');
        tCanvas.width = tw;
        tCanvas.height = th;
        tCanvas.getContext('2d').drawImage(img, 0, 0, tw, th);
        let thumbDataUrl = '';
        try {
          thumbDataUrl = tCanvas.toDataURL('image/webp', 0.72);
        } catch {
          thumbDataUrl = tCanvas.toDataURL('image/jpeg', 0.72);
        }

        resolve({
          thumbDataUrl,
          visionDataUrl,
          base64,
          mimeType: 'image/jpeg',
          fileName: file.name || 'screenshot.jpg',
        });
      };
      img.onerror = reject;
      img.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function runBrowserOcr(imageSource, onProgress) {
  const tesseract = await import('tesseract.js');
  const worker = await tesseract.createWorker('eng', 1, {
    logger: (m) => {
      if (m.status === 'recognizing text' && typeof m.progress === 'number' && onProgress) {
        onProgress(Math.min(95, Math.round(25 + m.progress * 70)));
      }
    },
  });
  try {
    const result = await worker.recognize(imageSource);
    return result?.data?.text || '';
  } finally {
    await worker.terminate();
  }
}

/**
 * XSS-safe lightweight renderer supporting **bold**, *italic*, and line breaks.
 */
function FormattedReply({ text }) {
  const lines = String(text || '').split('\n');
  return (
    <div className="ai-reply-text">
      {lines.map((line, lineIdx) => {
        const segments = line.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
        return (
          <p key={lineIdx} style={{ margin: line.trim() ? '0 0 0.35rem' : '0 0 0.25rem' }}>
            {segments.map((seg, segIdx) => {
              if (seg.startsWith('**') && seg.endsWith('**') && seg.length > 4) {
                return <strong key={segIdx}>{seg.slice(2, -2)}</strong>;
              }
              if (seg.startsWith('*') && seg.endsWith('*') && seg.length > 2) {
                return <em key={segIdx}>{seg.slice(1, -1)}</em>;
              }
              return <span key={segIdx}>{seg}</span>;
            })}
          </p>
        );
      })}
    </div>
  );
}

function ActionCard({
  action,
  state,
  usdtVndRate,
  onConfirm,
  onDismiss,
  onUndo,
}) {
  const [draft, setDraft] = useState(() => ({ ...(action.payload || {}) }));
  const status = action.status || 'pending'; // 'pending' | 'executed' | 'undone' | 'dismissed'
  const wallets = state?.wallets || [];
  const categories = state?.categories || [];
  const investments = state?.investments || [];
  const cryptoCoins = state?.cryptoPortfolio?.coins || [];

  const availableSymbols = Array.from(
    new Set([
      ...cryptoCoins.map((c) => c.symbol),
      ...POPULAR_COINS.slice(0, 12).map((c) => c.symbol),
      draft.symbol || 'BTC',
    ])
  ).filter(Boolean);

  if (status === 'dismissed') {
    return (
      <div className="ai-action-card dismissed">
        <span style={{ fontSize: '0.76rem', color: 'var(--text-tertiary)' }}>
          Đã bỏ qua đề xuất: {action.title}
        </span>
      </div>
    );
  }

  if (status === 'executed') {
    return (
      <div className="ai-action-card executed">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
          <div>
            <div className="text-in" style={{ fontSize: '0.8rem', fontWeight: 700 }}>
              ✓ Đã thực hiện: {action.title}
            </div>
            <div style={{ fontSize: '0.73rem', color: 'var(--text-secondary)' }}>
              {action.executedNote || 'Số dư ví, Danh mục & Biểu đồ lịch sử đã tự động cập nhật.'}
            </div>
          </div>
          {action.canUndo && (
            <button
              type="button"
              className="btn btn-secondary btn-sm ai-undo-btn"
              onClick={() => onUndo(action.id)}
            >
              Hoàn tác (Undo)
            </button>
          )}
        </div>
      </div>
    );
  }

  if (status === 'undone') {
    return (
      <div className="ai-action-card dismissed">
        <span style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
          ↩ Đã hoàn tác hành động: <strong>{action.title}</strong> (dữ liệu trở về trạng thái trước đó).
        </span>
      </div>
    );
  }

  // Pending Editable Card: Add Cashflow / Bank / E-Wallet Transaction
  if (action.type === 'add_transaction') {
    const kind = draft.kind || 'expense';
    const filteredCategories = categories.filter((c) =>
      kind === 'income' ? c.type === 'income' : c.type === 'expense'
    );
    const numAmt = Math.round(Number(draft.amount) || 0);

    return (
      <div className="ai-action-card">
        <div className="ai-action-head">
          <div>
            <span className={`badge ${kind === 'income' ? 'badge-in' : kind === 'transfer' ? 'badge-neutral' : 'badge-out'}`}>
              {kind === 'income'
                ? 'THU NHẬP (+)'
                : kind === 'transfer'
                ? 'CHUYỂN KHOẢN'
                : kind === 'card_payment'
                ? 'TRẢ THẺ TÍN DỤNG'
                : kind === 'investment_in'
                ? 'NẠP TIẾT KIỆM / ĐẦU TƯ'
                : 'CHI TIÊU (-)'}
            </span>
            <strong style={{ marginLeft: '0.45rem', fontSize: '0.84rem' }}>{action.title}</strong>
          </div>
          {action.confidence === 'high' && <span className="badge badge-in">Tự phân loại</span>}
        </div>

        <div className="ai-action-grid">
          <div className="form-field">
            <label>Loại dòng tiền</label>
            <select
              className="select"
              value={kind}
              onChange={(e) => {
                const nextKind = e.target.value;
                const nextCat = categories.find((c) =>
                  nextKind === 'income' ? c.type === 'income' : c.type === 'expense'
                );
                setDraft((d) => ({
                  ...d,
                  kind: nextKind,
                  categoryId: nextKind === 'transfer' || nextKind === 'card_payment' ? '' : nextCat?.id || d.categoryId,
                }));
              }}
            >
              <option value="expense">Chi tiêu (Tiền ra)</option>
              <option value="income">Thu nhập (Tiền vào)</option>
              <option value="transfer">Chuyển khoản nội bộ</option>
              <option value="card_payment">Thanh toán thẻ tín dụng</option>
              <option value="investment_in">Nạp Tiết kiệm / Đầu tư</option>
            </select>
          </div>

          <div className="form-field">
            <label>Số tiền (VND)</label>
            <input
              type="number"
              className="input money-num ai-draft-amount"
              placeholder="Ví dụ: 65000"
              value={draft.amount ?? ''}
              onChange={(e) => setDraft((d) => ({ ...d, amount: e.target.value }))}
            />
          </div>

          <div className="form-field">
            <label>{kind === 'transfer' || kind === 'card_payment' ? 'Từ ví nguồn' : 'Tài khoản / Ví'}</label>
            <select
              className="select ai-draft-wallet"
              value={draft.walletId || ''}
              onChange={(e) => setDraft((d) => ({ ...d, walletId: e.target.value }))}
            >
              {wallets.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </div>

          {kind === 'transfer' || kind === 'card_payment' ? (
            <div className="form-field">
              <label>{kind === 'card_payment' ? 'Thẻ tín dụng được trả' : 'Đến ví nhận'}</label>
              <select
                className="select"
                value={draft.toWalletId || ''}
                onChange={(e) => setDraft((d) => ({ ...d, toWalletId: e.target.value }))}
              >
                <option value="">-- Chọn ví nhận --</option>
                {wallets
                  .filter((w) => w.id !== draft.walletId)
                  .map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
              </select>
            </div>
          ) : kind === 'investment_in' || kind === 'investment_out' ? (
            <div className="form-field">
              <label>Quỹ Tiết kiệm / Đầu tư</label>
              <select
                className="select"
                value={draft.linkedEntityId || investments[0]?.id || ''}
                onChange={(e) => setDraft((d) => ({ ...d, linkedEntityId: e.target.value }))}
              >
                {investments.map((inv) => (
                  <option key={inv.id} value={inv.id}>
                    {inv.name}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="form-field">
              <label>Hạng mục</label>
              <select
                className="select ai-draft-category"
                value={draft.categoryId || ''}
                onChange={(e) => setDraft((d) => ({ ...d, categoryId: e.target.value }))}
              >
                {filteredCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="form-field">
            <label>Ngày giao dịch</label>
            <input
              type="date"
              className="input money-num"
              value={draft.date || getTodayISO()}
              onChange={(e) => setDraft((d) => ({ ...d, date: e.target.value }))}
            />
          </div>

          <div className="form-field">
            <label>Ghi chú / Nội dung</label>
            <input
              type="text"
              className="input"
              value={draft.note || ''}
              onChange={(e) => setDraft((d) => ({ ...d, note: e.target.value }))}
            />
          </div>
        </div>

        <div className="ai-action-footer">
          <span className="money-num" style={{ fontSize: '0.82rem', fontWeight: 700 }}>
            {numAmt > 0 ? formatVND(numAmt) : 'Chưa nhập số tiền'}
          </span>
          <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => onDismiss(action.id)}>
              Bỏ qua
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm ai-confirm-btn"
              disabled={numAmt <= 0 || ((kind === 'transfer' || kind === 'card_payment') && !draft.toWalletId)}
              onClick={() => onConfirm(action.id, draft)}
            >
              ✓ Xác nhận Lưu &amp; Cập nhật ví
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Pending Editable Card: Add Crypto Trade
  if (action.type === 'add_crypto_trade') {
    const side = draft.side || 'buy';
    const qty = Number(draft.quantity) || 0;
    const price = draft.symbol === 'USDT' ? 1 : Number(draft.priceUsdt) || 0;
    const totalUsdt = qty * price;
    const totalVnd = Math.round(totalUsdt * (usdtVndRate || 26100));

    return (
      <div className="ai-action-card">
        <div className="ai-action-head">
          <div>
            <span className={`badge ${side === 'buy' ? 'badge-in' : 'badge-out'}`}>
              {side === 'buy' ? 'MUA CRYPTO' : 'BÁN CRYPTO'}
            </span>
            <strong style={{ marginLeft: '0.45rem', fontSize: '0.84rem' }}>
              {draft.symbol || 'BTC'} • {draft.exchange || 'Bitget'}
            </strong>
          </div>
          <span className="badge badge-terracotta">Danh mục 5 CEX</span>
        </div>

        <div className="ai-action-grid">
          <div className="form-field">
            <label>Loại lệnh</label>
            <select
              className="select"
              value={side}
              onChange={(e) => setDraft((d) => ({ ...d, side: e.target.value }))}
            >
              <option value="buy">MUA (BUY)</option>
              <option value="sell">BÁN (SELL)</option>
            </select>
          </div>

          <div className="form-field">
            <label>Đồng Coin</label>
            <select
              className="select money-num"
              value={draft.symbol || 'BTC'}
              onChange={(e) => setDraft((d) => ({ ...d, symbol: e.target.value }))}
            >
              {availableSymbols.map((sym) => (
                <option key={sym} value={sym}>
                  {sym}
                </option>
              ))}
            </select>
          </div>

          <div className="form-field">
            <label>Số lượng khớp</label>
            <input
              type="number"
              step="any"
              className="input money-num"
              placeholder="0.05"
              value={draft.quantity ?? ''}
              onChange={(e) => setDraft((d) => ({ ...d, quantity: e.target.value }))}
            />
          </div>

          <div className="form-field">
            <label>Giá khớp (USDT)</label>
            <input
              type="number"
              step="any"
              className="input money-num"
              disabled={draft.symbol === 'USDT'}
              placeholder="48000"
              value={draft.symbol === 'USDT' ? '1' : draft.priceUsdt ?? ''}
              onChange={(e) => setDraft((d) => ({ ...d, priceUsdt: e.target.value }))}
            />
          </div>

          <div className="form-field">
            <label>Sàn giao dịch</label>
            <select
              className="select"
              value={draft.exchange || 'Bitget'}
              onChange={(e) => setDraft((d) => ({ ...d, exchange: e.target.value }))}
            >
              {EXCHANGES.map((ex) => (
                <option key={ex} value={ex}>
                  {ex}
                </option>
              ))}
            </select>
          </div>

          <div className="form-field">
            <label>Ngày khớp lệnh</label>
            <input
              type="date"
              className="input money-num"
              value={draft.date || getTodayISO()}
              onChange={(e) => setDraft((d) => ({ ...d, date: e.target.value }))}
            />
          </div>
        </div>

        <div className="ai-action-footer">
          <div className="money-num" style={{ fontSize: '0.78rem', fontWeight: 700 }}>
            {totalUsdt > 0 ? `${formatUsdt(totalUsdt)} USDT (≈ ${formatVND(totalVnd)})` : 'Nhập SL & Giá khớp'}
          </div>
          <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => onDismiss(action.id)}>
              Bỏ qua
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm ai-confirm-btn"
              disabled={qty <= 0 || price <= 0}
              onClick={() => onConfirm(action.id, { ...draft, priceUsdt: price, quantity: qty })}
            >
              ✓ Lưu lệnh Crypto &amp; Biểu đồ
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Pending Forensic Delete / Update Card
  return (
    <div className={`ai-action-card ${action.destructive ? 'destructive' : ''}`}>
      <div className="ai-action-head">
        <div>
          <span className={`badge ${action.destructive ? 'badge-out' : 'badge-amber'}`}>
            {action.type === 'delete_wallet_history'
              ? 'CHỈNH SỐ DƯ VÍ'
              : action.type === 'delete_investment_history'
              ? 'ĐỊNH GIÁ ĐẦU TƯ'
              : action.type === 'delete_crypto_trade'
              ? 'LỆNH CRYPTO'
              : action.type === 'update_transaction'
              ? 'CẬP NHẬT GIAO DỊCH'
              : 'SỔ THU CHI'}
          </span>
          <strong style={{ marginLeft: '0.45rem', fontSize: '0.84rem' }}>{action.title}</strong>
        </div>
      </div>

      <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '0.3rem' }}>
        {action.summary}
      </div>
      {action.impactLabel && (
        <div
          className="money-num"
          style={{
            marginTop: '0.4rem',
            padding: '0.4rem 0.55rem',
            background: 'var(--bg-muted)',
            border: '1px solid var(--border-subtle)',
            fontSize: '0.75rem',
            fontWeight: 600,
          }}
        >
          {action.impactLabel}
        </div>
      )}

      <div className="ai-action-footer" style={{ marginTop: '0.6rem' }}>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => onDismiss(action.id)}>
          Bỏ qua
        </button>
        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
          {action.altAction && (
            <button
              type="button"
              className="btn btn-secondary btn-sm ai-alt-confirm-btn"
              onClick={() => onConfirm(action.id, { ...draft, ...action.altAction.payloadOverride })}
            >
              {action.altAction.label}
            </button>
          )}
          <button
            type="button"
            className={`btn btn-sm ai-confirm-btn ${action.destructive ? 'btn-danger-solid' : 'btn-primary'}`}
            onClick={() => onConfirm(action.id, draft)}
          >
            {action.destructive
              ? action.type === 'delete_wallet_history'
                ? 'Xóa & Hoàn lại số dư'
                : 'Xác nhận Xóa ngay'
              : '✓ Xác nhận thực hiện'}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function AiAssistantPanel({
  state,
  overview,
  marketCtx,
  messages,
  setMessages,
  onCommitState,
  onRestoreSnapshot,
  onUpdateAiConfig,
  onNavigate,
}) {
  const aiConfig = state?.settings?.aiConfig || {
    enabled: false,
    provider: 'gemini',
    apiKey: '',
    model: 'gemini-2.5-flash',
  };

  const [inputText, setInputText] = useState('');
  const [attachedImage, setAttachedImage] = useState(null); // { thumbDataUrl, visionDataUrl, base64, mimeType, fileName }
  const [busy, setBusy] = useState(false);
  const [busyLabel, setBusyLabel] = useState('');
  const [showAiSettings, setShowAiSettings] = useState(false);
  const [keyDraft, setKeyDraft] = useState(aiConfig.apiKey || '');
  const [modelDraft, setModelDraft] = useState(aiConfig.model || 'gemini-2.5-flash');
  const [enabledDraft, setEnabledDraft] = useState(Boolean(aiConfig.enabled));
  const [showKeyPlain, setShowKeyPlain] = useState(false);
  const [settingsSavedMsg, setSettingsSavedMsg] = useState('');
  const [dragActive, setDragActive] = useState(false);

  // Store pre-execution snapshots in memory for instant 1-tap Undo
  const undoSnapshotsRef = useRef(new Map());
  const chatBottomRef = useRef(null);
  const fileInputRef = useRef(null);

  const usdtVndRate =
    overview?.cryptoMetrics?.usdtVndRate || marketCtx?.liveUsdtVndRate || 26100;

  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, busy]);

  async function handleSelectImageFile(file) {
    if (!file || !file.type.startsWith('image/')) return;
    try {
      const processed = await readAndCompressImage(file);
      setAttachedImage(processed);
    } catch {
      // Ignore corrupt files silently
    }
  }

  // Allow Ctrl+V image paste anywhere inside the AI Assistant screen
  useEffect(() => {
    const onPaste = (e) => {
      const items = e.clipboardData?.items || [];
      for (const item of items) {
        if (item.type && item.type.startsWith('image/')) {
          const f = item.getAsFile();
          if (f) {
            e.preventDefault();
            handleSelectImageFile(f);
            break;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, []);

  function findLatestPendingActions() {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      const m = messages[i];
      if (m.role === 'assistant' && Array.isArray(m.actions)) {
        const pending = m.actions.filter((a) => (a.status || 'pending') === 'pending');
        if (pending.length > 0) return pending;
      }
    }
    return [];
  }

  function handleConfirmAction(actionId, finalPayload) {
    let targetAction = null;
    for (const m of messages) {
      const found = (m.actions || []).find((a) => a.id === actionId);
      if (found) {
        targetAction = found;
        break;
      }
    }
    if (!targetAction || (targetAction.status || 'pending') !== 'pending') return;

    const mergedPayload = {
      ...(targetAction.payload || {}),
      ...(finalPayload || {}),
    };

    // Snapshot exact state before applying so Undo works reliably
    const snapshotBefore = state;
    undoSnapshotsRef.current.set(actionId, snapshotBefore);

    try {
      onCommitState((prev) => executeAssistantAction(prev, targetAction, mergedPayload));
      const executedNote =
        targetAction.type === 'delete_transaction'
          ? 'Đã xóa giao dịch khỏi Sổ Thu Chi, hoàn lại số dư ví & cập nhật biểu đồ.'
          : targetAction.type === 'delete_wallet_history'
          ? mergedPayload.revertBalance
            ? 'Đã xóa bản ghi chỉnh số dư & hoàn lại số dư ví + cập nhật biểu đồ.'
            : 'Đã gỡ cột nến bất thường trên biểu đồ (giữ nguyên số dư hiện tại của ví).'
          : targetAction.type === 'delete_investment_history'
          ? 'Đã xóa mốc định giá đầu tư & cập nhật lại biểu đồ.'
          : targetAction.type === 'delete_crypto_trade'
          ? 'Đã xóa lệnh Crypto & tính lại danh mục + biểu đồ lịch sử từ quá khứ.'
          : targetAction.type === 'add_crypto_trade'
          ? `Đã lưu lệnh ${mergedPayload.side === 'buy' ? 'MUA' : 'BÁN'} ${mergedPayload.symbol} vào Danh mục Crypto.`
          : 'Đã ghi giao dịch & tự động cập nhật dòng tiền vào ví đã chọn.';

      setMessages((prev) =>
        prev.map((m) => ({
          ...m,
          actions: (m.actions || []).map((a) =>
            a.id === actionId
              ? {
                  ...a,
                  payload: mergedPayload,
                  status: 'executed',
                  canUndo: true,
                  executedNote,
                }
              : a
          ),
        }))
      );
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: makeMsgId(),
          role: 'assistant',
          engine: 'local',
          text: `Không thể thực hiện hành động (**${err?.message || 'Dữ liệu chưa hợp lệ'}**). Bạn kiểm tra lại số tiền hoặc ví nguồn/đích nhé.`,
          actions: [],
        },
      ]);
    }
  }

  function handleDismissAction(actionId) {
    setMessages((prev) =>
      prev.map((m) => ({
        ...m,
        actions: (m.actions || []).map((a) =>
          a.id === actionId ? { ...a, status: 'dismissed' } : a
        ),
      }))
    );
  }

  function handleUndoAction(actionId) {
    const snap = undoSnapshotsRef.current.get(actionId);
    if (!snap) return;
    onRestoreSnapshot(snap);
    undoSnapshotsRef.current.delete(actionId);
    setMessages((prev) =>
      prev.map((m) => ({
        ...m,
        actions: (m.actions || []).map((a) =>
          a.id === actionId ? { ...a, status: 'undone', canUndo: false } : a
        ),
      }))
    );
  }

  async function handleSend(overrideText = null) {
    const textToSend = String(overrideText !== null ? overrideText : inputText).trim();
    const imgToSend = overrideText !== null ? null : attachedImage;
    if (!textToSend && !imgToSend) return;
    if (busy) return;

    const userMsg = {
      id: makeMsgId(),
      role: 'user',
      text: textToSend || '(Đã gửi ảnh chụp giao dịch / lệnh sàn để AI phân tích)',
      imageThumb: imgToSend?.thumbDataUrl || '',
    };

    const pendingActions = findLatestPendingActions();
    setMessages((prev) => [...prev, userMsg]);
    setInputText('');
    setAttachedImage(null);
    setBusy(true);

    try {
      const useGemini = Boolean(aiConfig.enabled && aiConfig.apiKey?.trim());
      let response = null;
      let fallbackNotice = '';

      // Path 1: Multimodal Gemini AI if user enabled & provided encrypted API key
      if (useGemini) {
        setBusyLabel(
          imgToSend
            ? 'Gemini Vision đang đọc ảnh & phân loại giao dịch...'
            : 'Gemini AI đang phân tích sổ tài chính...'
        );
        try {
          response = await runGeminiAssistant({
            text: textToSend,
            imageBase64: imgToSend?.base64 || '',
            imageMimeType: imgToSend?.mimeType || 'image/jpeg',
            state,
            overview,
            marketCtx,
            aiConfig,
          });
          // Attach compressed screenshot thumbnail to crypto trade actions if image present
          if (imgToSend?.thumbDataUrl && response?.actions?.length) {
            response.actions = response.actions.map((a) =>
              a.type === 'add_crypto_trade'
                ? { ...a, payload: { ...a.payload, screenshotThumb: imgToSend.thumbDataUrl } }
                : a
            );
          }
        } catch (err) {
          fallbackNotice = `*(Gemini API tạm không phản hồi: ${err?.message?.slice(0, 48) || 'lỗi mạng'} — đã tự chuyển sang Trợ lý Nội bộ)*\n\n`;
          response = null;
        }
      }

      // Path 2: Built-in Local Smart Assistant + Local Client-Side OCR (zero API key, 100% private)
      if (!response) {
        if (imgToSend) {
          setBusyLabel('Đang quét chữ từ ảnh chụp ngay trên trình duyệt (OCR nội bộ)...');
          let ocrText = '';
          let ocrFailed = false;
          try {
            ocrText = await runBrowserOcr(imgToSend.visionDataUrl, (pct) => {
              setBusyLabel(`Đang đọc nội dung ảnh giao dịch (${pct}%)...`);
            });
          } catch {
            ocrFailed = true;
          }

          if (ocrText.trim().length >= 4) {
            response = runLocalAssistant({
              text: textToSend,
              ocrText,
              state,
              overview,
              marketCtx,
              pendingActions,
            });
            // Attach thumbnail to crypto trade actions
            if (imgToSend.thumbDataUrl && response?.actions?.length) {
              response.actions = response.actions.map((a) =>
                a.type === 'add_crypto_trade'
                  ? { ...a, payload: { ...a.payload, screenshotThumb: imgToSend.thumbDataUrl } }
                  : a
              );
            }
          } else {
            // Clean offline/unreadable OCR fallback: give BOTH Transaction & Crypto quick editable card with the image attached!
            const hinted = textToSend
              ? parseFinancialImageText(textToSend, state, marketCtx, textToSend)
              : null;
            const defaultWallet =
              state?.wallets?.find((w) => w.type !== 'credit') || state?.wallets?.[0];
            const defaultCat = state?.categories?.find((c) => c.type === 'expense');

            if (hinted && hinted.actions?.length) {
              response = {
                engine: 'local',
                reply: `${ocrFailed ? 'Trình duyệt hiện đang ngoại tuyến OCR, nhưng tôi đã đính kèm ảnh và điền sẵn theo mô tả của bạn.' : 'Ảnh chụp hơi mờ không đọc rõ chữ, tôi đã điền sẵn theo mô tả của bạn.'} Bạn đối chiếu ảnh trên và bấm **Xác nhận Lưu** (hoặc nhập Gemini API Key miễn phí trong *Cài đặt AI* để đọc mọi ảnh tự động):`,
                actions: hinted.actions.map((a) =>
                  a.type === 'add_crypto_trade'
                    ? { ...a, payload: { ...a.payload, screenshotThumb: imgToSend.thumbDataUrl } }
                    : a
                ),
                quickReplies: ['Chuyển sang form Lệnh Crypto'],
              };
            } else {
              response = {
                engine: 'local',
                reply: `${ocrFailed ? 'Đã nhận ảnh chụp (trình duyệt đang ngoại tuyến nên chưa tải được gói OCR).' : 'Đã nhận ảnh chụp nhưng văn bản trong ảnh chưa đủ rõ để tách số tự động.'} Bạn có thể đối chiếu ảnh ngay trên và nhập nhanh vào thẻ **Thu Chi** hoặc **Lệnh Crypto** bên dưới *(hoặc bật **Gemini Vision AI** trong Cài đặt AI để đọc mọi ảnh chụp ngân hàng/sàn siêu chuẩn)*:`,
                actions: [
                  {
                    id: `act_fb_tx_${Date.now().toString(36)}`,
                    type: 'add_transaction',
                    title: 'Ghi Giao dịch Ngân hàng / Ví từ ảnh',
                    summary: 'Nhập số tiền & chọn ví từ ảnh chụp',
                    confidence: 'medium',
                    payload: {
                      kind: 'expense',
                      amount: '',
                      walletId: defaultWallet?.id || '',
                      toWalletId: '',
                      categoryId: defaultCat?.id || '',
                      date: getTodayISO(),
                      note: textToSend || 'Giao dịch từ ảnh chụp',
                    },
                  },
                  {
                    id: `act_fb_ct_${Date.now().toString(36)}`,
                    type: 'add_crypto_trade',
                    title: 'Hoặc ghi Lệnh Mua / Bán Crypto từ ảnh',
                    summary: 'Lưu kèm ảnh chụp lệnh vào danh mục 5 CEX',
                    confidence: 'medium',
                    payload: {
                      symbol: 'BTC',
                      side: 'buy',
                      quantity: '',
                      priceUsdt: '',
                      feeUsdt: 0,
                      exchange: 'Bitget',
                      date: getTodayISO(),
                      time: '12:00',
                      deductUsdt: false,
                      note: textToSend || 'Lệnh Crypto từ ảnh chụp',
                      screenshotThumb: imgToSend.thumbDataUrl,
                    },
                  },
                ],
              };
            }
          }
        } else {
          setBusyLabel('Đang phân tích câu lệnh & rà soát sổ tài chính...');
          response = runLocalAssistant({
            text: textToSend,
            state,
            overview,
            marketCtx,
            pendingActions,
          });
        }
      }

      if (response?.autoExecuteActionId) {
        handleConfirmAction(response.autoExecuteActionId);
        setMessages((prev) => [
          ...prev,
          {
            id: makeMsgId(),
            role: 'assistant',
            engine: response.engine || 'local',
            text: `${fallbackNotice}Đã thực hiện theo xác nhận của bạn! Bạn có thể bấm **Hoàn tác (Undo)** ở thẻ phía trên nếu cần khôi phục.`,
            actions: [],
            quickReplies: ['Tổng tài sản hiện tại', 'Số dư các ví'],
          },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: makeMsgId(),
            role: 'assistant',
            engine: response?.engine || 'local',
            text: `${fallbackNotice}${response?.reply || 'Đã xử lý xong.'}`,
            ocrText: response?.ocrText || '',
            actions: (response?.actions || []).map((a) => ({ ...a, status: 'pending' })),
            quickReplies: response?.quickReplies || [],
          },
        ]);
      }
    } finally {
      setBusy(false);
      setBusyLabel('');
    }
  }

  function handleSaveAiSettings(e) {
    e.preventDefault();
    const cleanKey = keyDraft.trim();
    const nextCfg = {
      provider: 'gemini',
      apiKey: cleanKey,
      model: modelDraft || 'gemini-2.5-flash',
      enabled: Boolean(enabledDraft && cleanKey),
    };
    onUpdateAiConfig(nextCfg);
    setSettingsSavedMsg(
      nextCfg.enabled
        ? 'Đã lưu & mã hóa Gemini API Key trong Sổ E2EE (tự đồng bộ qua các thiết bị của bạn)!'
        : 'Đã chuyển về chế độ AI Nội bộ 100% riêng tư trên máy.'
    );
    setTimeout(() => setSettingsSavedMsg(''), 3500);
  }

  return (
    <div
      className={`ai-workspace ${dragActive ? 'drag-over' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragActive(true);
      }}
      onDragLeave={() => setDragActive(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragActive(false);
        const f = e.dataTransfer?.files?.[0];
        if (f) handleSelectImageFile(f);
      }}
    >
      {/* Architectural Header Bar */}
      <section className="panel" style={{ padding: '0.95rem 1.1rem' }}>
        <div className="panel-header" style={{ marginBottom: showAiSettings ? '0.85rem' : 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.7rem' }}>
            <div className="ai-header-badge">
              <IconBot size={20} />
            </div>
            <div>
              <h2 className="panel-title">Trợ Lý Chatbot Tài Chính — Ảnh, Văn Bản &amp; Lệnh</h2>
              <p className="panel-subtitle">
                Gửi ảnh chuyển khoản ngân hàng / MoMo / lệnh sàn Crypto để tự phân loại vào ví, hoặc yêu cầu tìm &amp; xóa cây nến bất thường trong quá khứ
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <span className={`badge ${aiConfig.enabled && aiConfig.apiKey ? 'badge-in' : 'badge-terracotta'}`}>
              {aiConfig.enabled && aiConfig.apiKey ? `Gemini Vision (${aiConfig.model})` : 'AI Nội Bộ • 100% Riêng Tư'}
            </span>
            <button
              type="button"
              id="ai-settings-toggle-btn"
              className={`btn btn-sm ${showAiSettings ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => {
                setKeyDraft(aiConfig.apiKey || '');
                setModelDraft(aiConfig.model || 'gemini-2.5-flash');
                setEnabledDraft(Boolean(aiConfig.enabled));
                setShowAiSettings((v) => !v);
              }}
            >
              <IconSettings size={14} /> Cài đặt AI
            </button>
            <button
              type="button"
              id="ai-clear-chat-btn"
              className="btn btn-ghost btn-sm"
              title="Làm mới cuộc trò chuyện"
              onClick={() =>
                setMessages((prev) => prev.slice(0, 1))
              }
            >
              <IconTrash size={14} /> Làm mới
            </button>
          </div>
        </div>

        {/* Optional Encrypted BYO Gemini Vision API Drawer */}
        {showAiSettings && (
          <form className="ai-settings-drawer" onSubmit={handleSaveAiSettings}>
            <div style={{ fontSize: '0.82rem', fontWeight: 700, marginBottom: '0.3rem' }}>
              Nâng cấp đọc ảnh hóa đơn &amp; ngôn ngữ tự nhiên với Gemini Vision (Tùy chọn)
            </div>
            <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '0.75rem' }}>
              Mặc định <strong>AI Nội Bộ</strong> chạy hoàn toàn trên máy bạn (miễn phí, không cần khóa API). Nếu muốn AI đọc chuẩn mọi ảnh chụp biên lai mờ, app ngân hàng tiếng Việt, ảnh lệnh Bitget/Binance phức tạp hoặc câu lệnh dài, bạn có thể nhập <strong>Gemini API Key miễn phí</strong> từ Google AI Studio — khóa được <strong>mã hóa AES-256-GCM</strong> ngay trong Sổ của bạn.
            </p>

            <div className="form-grid">
              <div className="form-field full">
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
                  <input
                    id="ai-enable-gemini-checkbox"
                    type="checkbox"
                    checked={enabledDraft}
                    onChange={(e) => setEnabledDraft(e.target.checked)}
                  />
                  <span>Bật chế độ Gemini Vision AI (khi tắt hoặc mất mạng sẽ tự về AI Nội Bộ)</span>
                </label>
              </div>

              <div className="form-field">
                <label htmlFor="ai-gemini-key-input">Gemini API Key cá nhân (từ aistudio.google.com)</label>
                <div style={{ display: 'flex', gap: '0.35rem' }}>
                  <input
                    id="ai-gemini-key-input"
                    type={showKeyPlain ? 'text' : 'password'}
                    className="input money-num"
                    placeholder="AIzaSy..."
                    value={keyDraft}
                    onChange={(e) => {
                      setKeyDraft(e.target.value);
                      if (e.target.value.trim()) setEnabledDraft(true);
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setShowKeyPlain((v) => !v)}
                  >
                    {showKeyPlain ? 'Ẩn' : 'Hiện'}
                  </button>
                </div>
              </div>

              <div className="form-field">
                <label htmlFor="ai-gemini-model-select">Mô hình Gemini</label>
                <select
                  id="ai-gemini-model-select"
                  className="select money-num"
                  value={modelDraft}
                  onChange={(e) => setModelDraft(e.target.value)}
                >
                  <option value="gemini-2.5-flash">gemini-2.5-flash (Nhanh, đọc ảnh cực tốt)</option>
                  <option value="gemini-2.0-flash">gemini-2.0-flash (Nhẹ, ổn định)</option>
                </select>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.6rem', marginTop: '0.75rem', flexWrap: 'wrap' }}>
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noreferrer"
                style={{ fontSize: '0.75rem', color: 'var(--accent-primary)', fontWeight: 600 }}
              >
                Lấy Gemini API Key miễn phí tại Google AI Studio →
              </a>
              <div style={{ display: 'flex', gap: '0.45rem' }}>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowAiSettings(false)}>
                  Đóng
                </button>
                <button type="submit" id="ai-save-settings-btn" className="btn btn-primary btn-sm">
                  Lưu cấu hình AI
                </button>
              </div>
            </div>

            {settingsSavedMsg && (
              <div className="badge badge-in" style={{ marginTop: '0.55rem' }}>
                {settingsSavedMsg}
              </div>
            )}
          </form>
        )}
      </section>

      {/* Quick Action Command Prompts */}
      <div className="ai-quick-prompts">
        {[
          'Tìm cây -25tr và xóa nguyên nhân',
          'Biến động lớn nhất trên biểu đồ',
          'Ăn trưa 65k bằng MoMo',
          'Mua 0.05 BTC giá 48000 trên Bitget',
          'Tổng tài sản & Crypto hiện tại',
        ].map((prompt) => (
          <button
            key={prompt}
            type="button"
            className="ai-prompt-chip"
            onClick={() => handleSend(prompt)}
          >
            {prompt}
          </button>
        ))}
        <button
          type="button"
          className="ai-prompt-chip accent"
          onClick={() => fileInputRef.current?.click()}
        >
          <IconCamera size={13} /> Tải ảnh giao dịch / lệnh sàn
        </button>
      </div>

      {/* Chat Messages Thread */}
      <section className="panel ai-chat-panel">
        <div className="ai-messages-scroll" id="ai-messages-list">
          {messages.map((msg) => (
            <div key={msg.id} className={`ai-msg-row ${msg.role}`}>
              <div className={`ai-bubble ${msg.role}`}>
                <div className="ai-bubble-meta">
                  <strong>{msg.role === 'user' ? 'Bạn' : 'Trợ lý Sổ Tài Chính'}</strong>
                  {msg.role === 'assistant' && msg.engine && (
                    <span className="ai-engine-tag">
                      {msg.engine === 'gemini' ? 'Gemini Vision' : 'AI Nội Bộ'}
                    </span>
                  )}
                </div>

                {msg.imageThumb && (
                  <img
                    src={msg.imageThumb}
                    alt="Ảnh bạn đã gửi"
                    className="ai-msg-img"
                  />
                )}

                <FormattedReply text={msg.text} />

                {msg.ocrText && (
                  <details style={{ marginTop: '0.35rem' }}>
                    <summary style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', cursor: 'pointer' }}>
                      Xem văn bản OCR quét được từ ảnh
                    </summary>
                    <pre className="ocr-raw-pre">{msg.ocrText.slice(0, 500)}</pre>
                  </details>
                )}

                {Array.isArray(msg.actions) && msg.actions.length > 0 && (
                  <div className="ai-actions-stack">
                    {msg.actions.map((act) => (
                      <ActionCard
                        key={act.id}
                        action={act}
                        state={state}
                        usdtVndRate={usdtVndRate}
                        onConfirm={handleConfirmAction}
                        onDismiss={handleDismissAction}
                        onUndo={handleUndoAction}
                      />
                    ))}
                  </div>
                )}

                {Array.isArray(msg.quickReplies) && msg.quickReplies.length > 0 && (
                  <div className="ai-inline-replies">
                    {msg.quickReplies.map((qr) => (
                      <button
                        key={qr}
                        type="button"
                        className="ai-prompt-chip small"
                        onClick={() => handleSend(qr)}
                      >
                        {qr}
                      </button>
                    ))}
                    {onNavigate && msg.actions?.some((a) => a.status === 'executed') && (
                      <button
                        type="button"
                        className="ai-prompt-chip small accent"
                        onClick={() => onNavigate('charts')}
                      >
                        Xem Biểu đồ TradingView →
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))}

          {busy && (
            <div className="ai-msg-row assistant">
              <div className="ai-bubble assistant">
                <div style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--accent-primary)' }}>
                  {busyLabel || 'Đang xử lý...'}
                </div>
              </div>
            </div>
          )}
          <div ref={chatBottomRef} />
        </div>

        {/* Sticky Multimodal Composer */}
        <div className="ai-composer-wrap">
          {attachedImage && (
            <div className="ai-attach-preview">
              <img src={attachedImage.thumbDataUrl} alt="Ảnh đính kèm" />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: '0.78rem', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {attachedImage.fileName}
                </div>
                <div style={{ fontSize: '0.71rem', color: 'var(--text-tertiary)' }}>
                  Sẵn sàng gửi — bạn có thể gõ thêm ghi chú (vd: &quot;trả bằng Techcombank&quot;) hoặc bấm Gửi ngay
                </div>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm text-out"
                onClick={() => setAttachedImage(null)}
              >
                Bỏ ảnh
              </button>
            </div>
          )}

          <form
            className="ai-composer-bar"
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
          >
            <input
              ref={fileInputRef}
              id="ai-image-upload-input"
              type="file"
              accept="image/*"
              style={{ display: 'none' }}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleSelectImageFile(f);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              id="ai-attach-image-btn"
              className="btn btn-secondary ai-icon-square-btn"
              title="Chọn hoặc chụp ảnh giao dịch / lệnh sàn (hoặc dán Ctrl+V)"
              onClick={() => fileInputRef.current?.click()}
            >
              <IconCamera size={18} />
              <span className="ai-btn-label">Ảnh</span>
            </button>

            <input
              id="ai-chat-input"
              type="text"
              className="input ai-chat-text-input"
              placeholder="Gõ lệnh (vd: tìm cây -25tr và xóa, ăn trưa 65k momo, mua 0.05 btc...) hoặc dán ảnh Ctrl+V"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
            />

            <button
              id="ai-send-btn"
              type="submit"
              className="btn btn-primary ai-icon-square-btn"
              disabled={busy || (!inputText.trim() && !attachedImage)}
            >
              <IconSend size={16} />
              <span className="ai-btn-label">Gửi</span>
            </button>
          </form>
        </div>
      </section>
    </div>
  );
}
