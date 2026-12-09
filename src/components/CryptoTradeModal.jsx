import { useEffect, useState } from 'react';
import { parseExchangeOrderText } from '../core/cryptoEngine.js';
import { POPULAR_COINS, formatUsdt } from '../core/cryptoMarket.js';
import { getTodayISO } from '../core/financeEngine.js';
import { formatVND } from '../core/quickParser.js';

const EXCHANGES = ['Bitget', 'Binance', 'OKX', 'Gate.io', 'Coinbase', 'Bybit', 'Khác'];

function compressImageToDataUrl(file, maxWidth = 520, quality = 0.72) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxWidth / Math.max(1, img.width));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        try {
          resolve(canvas.toDataURL('image/webp', quality));
        } catch {
          resolve(canvas.toDataURL('image/jpeg', quality));
        }
      };
      img.onerror = reject;
      img.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export default function CryptoTradeModal({
  coins = [],
  livePricesMap = {},
  usdtVndRate = 26100,
  initialSymbol = 'BTC',
  initialSide = 'buy',
  editingTrade = null,
  onClose,
  onSaveTrade,
}) {
  const isEdit = Boolean(editingTrade);
  const [symbol, setSymbol] = useState(editingTrade?.symbol || initialSymbol || 'BTC');
  const [customSymbol, setCustomSymbol] = useState('');
  const [side, setSide] = useState(editingTrade?.side || initialSide || 'buy');
  const [exchange, setExchange] = useState(editingTrade?.exchange || 'Bitget');
  const [quantity, setQuantity] = useState(editingTrade ? String(editingTrade.quantity) : '');
  const [priceUsdt, setPriceUsdt] = useState(() => {
    if (editingTrade) return String(editingTrade.priceUsdt);
    const live = livePricesMap[initialSymbol]?.avgPriceUsdt;
    return live ? String(Number(live.toFixed(4))) : '';
  });
  const [feeUsdt, setFeeUsdt] = useState(editingTrade ? String(editingTrade.feeUsdt || 0) : '0');
  const [date, setDate] = useState(editingTrade?.date || getTodayISO());
  const [time, setTime] = useState(editingTrade?.time || '12:00');
  const [deductUsdt, setDeductUsdt] = useState(Boolean(editingTrade?.deductUsdt));
  const [note, setNote] = useState(editingTrade?.note || '');
  const [screenshotThumb, setScreenshotThumb] = useState(editingTrade?.screenshotThumb || '');
  const [ocrRawText, setOcrRawText] = useState(editingTrade?.ocrRawText || '');
  const [ocrStatus, setOcrStatus] = useState(''); // '' | 'scanning' | 'done' | 'fallback'
  const [ocrProgress, setOcrProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');

  const availableSymbols = Array.from(
    new Set([
      ...coins.map((c) => c.symbol),
      ...POPULAR_COINS.slice(0, 12).map((c) => c.symbol),
      symbol,
    ])
  ).filter(Boolean);

  const effectiveSymbol =
    symbol === '__CUSTOM__'
      ? customSymbol.trim().toUpperCase().replace(/[^A-Z0-9]/g, '')
      : symbol;

  const numQty = Number(quantity) || 0;
  const numPrice = effectiveSymbol === 'USDT' ? 1 : Number(priceUsdt) || 0;
  const computedTotalUsdt = numQty * numPrice;
  const computedTotalVnd = Math.round(computedTotalUsdt * usdtVndRate);

  async function processScreenshotFile(file) {
    if (!file || !file.type.startsWith('image/')) return;
    setErrorMsg('');
    setOcrStatus('scanning');
    setOcrProgress(12);

    try {
      // 1. Compress crisp thumbnail immediately so user sees preview right away
      const thumb = await compressImageToDataUrl(file);
      setScreenshotThumb(thumb);
      setOcrProgress(28);

      // 2. Lazy-load client-side Tesseract OCR (100% private in browser, zero image upload!)
      let text = '';
      try {
        const tesseract = await import('tesseract.js');
        const worker = await tesseract.createWorker('eng', 1, {
          logger: (m) => {
            if (m.status === 'recognizing text' && typeof m.progress === 'number') {
              setOcrProgress(Math.min(96, Math.round(35 + m.progress * 60)));
            }
          },
        });
        const result = await worker.recognize(file);
        text = result?.data?.text || '';
        await worker.terminate();
      } catch {
        setOcrStatus('fallback');
        return;
      }

      setOcrRawText(text);
      const parsed = parseExchangeOrderText(text);
      if (parsed.exchange) setExchange(parsed.exchange);
      if (parsed.symbol) {
        if (availableSymbols.includes(parsed.symbol)) {
          setSymbol(parsed.symbol);
        } else {
          setSymbol('__CUSTOM__');
          setCustomSymbol(parsed.symbol);
        }
      }
      if (parsed.side) setSide(parsed.side);
      if (parsed.priceUsdt) setPriceUsdt(String(parsed.priceUsdt));
      if (parsed.quantity) setQuantity(String(parsed.quantity));
      if (parsed.feeUsdt) setFeeUsdt(String(parsed.feeUsdt));
      if (parsed.date) setDate(parsed.date);
      if (parsed.time) setTime(parsed.time);
      setOcrProgress(100);
      setOcrStatus('done');
    } catch {
      setOcrStatus('fallback');
    }
  }

  // Allow Ctrl+V direct screenshot paste anywhere while modal is open!
  useEffect(() => {
    const onPaste = (e) => {
      const items = e.clipboardData?.items || [];
      for (const item of items) {
        if (item.type && item.type.startsWith('image/')) {
          const f = item.getAsFile();
          if (f) {
            processScreenshotFile(f);
            break;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  });

  function handleSymbolChange(nextSym) {
    setSymbol(nextSym);
    if (!isEdit && nextSym !== '__CUSTOM__') {
      const live = nextSym === 'USDT' ? 1 : livePricesMap[nextSym]?.avgPriceUsdt;
      if (live) {
        setPriceUsdt(String(Number(live.toFixed(live < 1 ? 6 : 4))));
      }
    }
  }

  function handleSubmit(e) {
    e.preventDefault();
    setErrorMsg('');
    if (!effectiveSymbol) {
      setErrorMsg('Vui lòng chọn hoặc nhập mã Coin (ví dụ: BTC, ETH, SOL).');
      return;
    }
    if (numQty <= 0 || numPrice <= 0) {
      setErrorMsg('Số lượng và Giá khớp (USDT) cần lớn hơn 0.');
      return;
    }
    onSaveTrade({
      id: editingTrade?.id,
      symbol: effectiveSymbol,
      side,
      quantity: numQty,
      priceUsdt: numPrice,
      totalUsdt: computedTotalUsdt,
      feeUsdt: Math.max(0, Number(feeUsdt) || 0),
      exchange,
      date,
      time,
      deductUsdt,
      note:
        note.trim() ||
        `${side === 'buy' ? 'Mua' : 'Bán'} ${effectiveSymbol} trên ${exchange}`,
      screenshotThumb,
      ocrRawText,
    });
    onClose();
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card wide"
        role="dialog"
        aria-label={isEdit ? 'Cập nhật lệnh Crypto cũ' : 'Ghi lệnh Mua / Bán Crypto'}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="panel-header">
          <div>
            <h2 className="panel-title">
              {isEdit
                ? `Cập Nhật Lệnh ${editingTrade.symbol} (${editingTrade.date})`
                : 'Ghi Lệnh Mua / Bán Crypto (Hỗ Trợ Ảnh Chụp Sàn)'}
            </h2>
            <p className="panel-subtitle">
              {isEdit
                ? 'Sửa ngày, số lượng hoặc giá khớp sẽ lập tức cập nhật lại biểu đồ tài sản từ quá khứ'
                : 'Tải lên hoặc dán (Ctrl+V) ảnh chụp lệnh Bitget / Binance / OKX để tự đọc & lưu bằng chứng lệnh'}
            </p>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            Đóng
          </button>
        </div>

        {/* Screenshot Upload & Client-Side OCR Dropzone */}
        <div className="screenshot-scan-box" style={{ marginBottom: '0.95rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
            <div>
              <strong style={{ fontSize: '0.84rem' }}>
                Quét Ảnh Chụp Màn Hình Lệnh Sàn (Bitget, Binance, OKX, Gate...)
              </strong>
              <div style={{ fontSize: '0.74rem', color: 'var(--text-tertiary)' }}>
                Xử lý nhận diện chữ trực tiếp trên máy bạn (100% riêng tư, không gửi ảnh ra ngoài). Có thể bấm chọn ảnh hoặc dán <code>Ctrl+V</code>.
              </div>
            </div>
            <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
              {screenshotThumb ? 'Đổi ảnh lệnh' : '+ Tải ảnh chụp lệnh'}
              <input
                id="crypto-screenshot-input"
                type="file"
                accept="image/*"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) processScreenshotFile(f);
                  e.target.value = '';
                }}
              />
            </label>
          </div>

          {ocrStatus === 'scanning' && (
            <div style={{ marginTop: '0.6rem' }}>
              <div style={{ fontSize: '0.76rem', color: 'var(--accent-primary)', fontWeight: 600, marginBottom: 4 }}>
                Đang đọc thông số lệnh từ ảnh chụp ({ocrProgress}%)...
              </div>
              <div className="progress-track">
                <div className="progress-fill" style={{ width: `${ocrProgress}%` }} />
              </div>
            </div>
          )}

          {ocrStatus === 'done' && (
            <div className="badge badge-in" style={{ marginTop: '0.55rem' }}>
              Đã quét ảnh &amp; tự điền thông số lệnh — hãy kiểm tra nhanh bên dưới trước khi lưu!
            </div>
          )}

          {ocrStatus === 'fallback' && (
            <div className="badge badge-amber" style={{ marginTop: '0.55rem' }}>
              Đã đính kèm ảnh lệnh bên dưới — đối chiếu ảnh và nhập nhanh số liệu (trình duyệt đang ngoại tuyến OCR).
            </div>
          )}

          {screenshotThumb && (
            <div className="screenshot-preview-strip">
              <img
                src={screenshotThumb}
                alt="Ảnh chụp lệnh giao dịch"
                className="screenshot-thumb-img"
              />
              <div style={{ flex: 1, minWidth: 160 }}>
                <div style={{ fontSize: '0.76rem', fontWeight: 600 }}>
                  Ảnh lệnh đã được nén nhẹ và lưu mã hóa cùng giao dịch
                </div>
                {ocrRawText && (
                  <details style={{ marginTop: 4 }}>
                    <summary style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', cursor: 'pointer' }}>
                      Xem nội dung chữ OCR quét được
                    </summary>
                    <pre className="ocr-raw-pre">{ocrRawText.slice(0, 400)}</pre>
                  </details>
                )}
                <button
                  type="button"
                  className="btn btn-ghost btn-sm text-out"
                  style={{ marginTop: 4, paddingLeft: 0 }}
                  onClick={() => {
                    setScreenshotThumb('');
                    setOcrRawText('');
                    setOcrStatus('');
                  }}
                >
                  Gỡ ảnh đính kèm
                </button>
              </div>
            </div>
          )}
        </div>

        <form onSubmit={handleSubmit} className="form-grid">
          {/* Buy / Sell Segmented Switch */}
          <div className="form-field full">
            <label>Loại lệnh giao dịch</label>
            <div className="segmented" style={{ width: '100%', display: 'grid', gridTemplateColumns: '1fr 1fr' }}>
              <button
                type="button"
                id="trade-side-buy"
                className={side === 'buy' ? 'active text-in' : ''}
                onClick={() => setSide('buy')}
              >
                MUA (BUY / SPOT)
              </button>
              <button
                type="button"
                id="trade-side-sell"
                className={side === 'sell' ? 'active text-out' : ''}
                onClick={() => setSide('sell')}
              >
                BÁN (SELL / CHỐT LỜI)
              </button>
            </div>
          </div>

          <div className="form-field">
            <label htmlFor="trade-symbol-select">Đồng Coin</label>
            <select
              id="trade-symbol-select"
              className="select money-num"
              value={symbol}
              onChange={(e) => handleSymbolChange(e.target.value)}
            >
              {availableSymbols.map((sym) => (
                <option key={sym} value={sym}>
                  {sym}
                </option>
              ))}
              <option value="__CUSTOM__">+ Nhập mã Coin khác...</option>
            </select>
          </div>

          {symbol === '__CUSTOM__' ? (
            <div className="form-field">
              <label htmlFor="trade-custom-symbol">Mã Coin tùy chỉnh (vd: PEPE, SUI, BGB)</label>
              <input
                id="trade-custom-symbol"
                type="text"
                className="input money-num"
                placeholder="BGB"
                value={customSymbol}
                onChange={(e) => setCustomSymbol(e.target.value.toUpperCase())}
              />
            </div>
          ) : (
            <div className="form-field">
              <label htmlFor="trade-exchange-select">Sàn CEX thực hiện lệnh</label>
              <select
                id="trade-exchange-select"
                className="select"
                value={exchange}
                onChange={(e) => setExchange(e.target.value)}
              >
                {EXCHANGES.map((ex) => (
                  <option key={ex} value={ex}>
                    {ex}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="form-field">
            <label htmlFor="trade-qty-input">Số lượng khớp ({effectiveSymbol || 'Coin'})</label>
            <input
              id="trade-qty-input"
              type="number"
              step="any"
              className="input money-num"
              placeholder="Ví dụ: 0.05"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
            />
          </div>

          <div className="form-field">
            <label htmlFor="trade-price-input">
              Giá khớp (USDT)
              {livePricesMap[effectiveSymbol]?.avgPriceUsdt ? (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ padding: '0 0.35rem', marginLeft: 4, fontSize: '0.72rem' }}
                  onClick={() =>
                    setPriceUsdt(
                      String(Number(livePricesMap[effectiveSymbol].avgPriceUsdt.toFixed(4)))
                    )
                  }
                >
                  [Dùng giá 5 sàn]
                </button>
              ) : null}
            </label>
            <input
              id="trade-price-input"
              type="number"
              step="any"
              className="input money-num"
              disabled={effectiveSymbol === 'USDT'}
              placeholder="Ví dụ: 47500"
              value={effectiveSymbol === 'USDT' ? '1' : priceUsdt}
              onChange={(e) => setPriceUsdt(e.target.value)}
            />
          </div>

          <div className="form-field">
            <label htmlFor="trade-date-input">Ngày thực hiện lệnh (Quá khứ hoặc hôm nay)</label>
            <input
              id="trade-date-input"
              type="date"
              className="input money-num"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>

          <div className="form-field">
            <label htmlFor="trade-time-input">Giờ khớp lệnh &amp; Phí sàn (USDT)</label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem' }}>
              <input
                id="trade-time-input"
                type="time"
                className="input money-num"
                value={time}
                onChange={(e) => setTime(e.target.value)}
              />
              <input
                id="trade-fee-input"
                type="number"
                step="any"
                className="input money-num"
                placeholder="Phí USDT"
                value={feeUsdt}
                onChange={(e) => setFeeUsdt(e.target.value)}
              />
            </div>
          </div>

          {effectiveSymbol !== 'USDT' && (
            <div className="form-field full">
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  fontSize: '0.79rem',
                  cursor: 'pointer',
                  padding: '0.5rem 0.65rem',
                  background: 'var(--bg-muted)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <input
                  id="trade-deduct-usdt-checkbox"
                  type="checkbox"
                  checked={deductUsdt}
                  onChange={(e) => setDeductUsdt(e.target.checked)}
                />
                <span>
                  Tự động {side === 'buy' ? 'trừ' : 'cộng'} <strong>{formatUsdt(computedTotalUsdt)} USDT</strong> vào số dư USDT hiện có trong danh mục Crypto
                </span>
              </label>
            </div>
          )}

          <div className="form-field full">
            <label htmlFor="trade-note-input">Ghi chú lệnh</label>
            <input
              id="trade-note-input"
              type="text"
              className="input"
              placeholder="Ví dụ: DCA đợt 1 trên Bitget, chốt lời 30%..."
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>

          {/* Live Calculated Summary Bar */}
          <div
            className="form-field full"
            style={{
              padding: '0.72rem 0.85rem',
              border: '1px solid var(--border-strong)',
              background: 'var(--bg-muted)',
              display: 'flex',
              flexDirection: 'row',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '0.6rem',
            }}
          >
            <div>
              <div style={{ fontSize: '0.73rem', color: 'var(--text-tertiary)' }}>
                Tổng giá trị lệnh ước tính
              </div>
              <div className="money-num text-accent" style={{ fontSize: '1.08rem', fontWeight: 700 }}>
                {formatUsdt(computedTotalUsdt)} USDT
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: '0.73rem', color: 'var(--text-tertiary)' }}>
                Quy đổi VND (TB sàn)
              </div>
              <div className="money-num" style={{ fontSize: '0.96rem', fontWeight: 700 }}>
                ≈ {formatVND(computedTotalVnd)}
              </div>
            </div>
          </div>

          {errorMsg && (
            <div className="form-field full">
              <p className="text-out" style={{ fontSize: '0.82rem', fontWeight: 600 }}>
                {errorMsg}
              </p>
            </div>
          )}

          <div className="form-field full modal-sticky-actions">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Hủy
            </button>
            <button id="crypto-trade-save-btn" type="submit" className="btn btn-primary">
              {isEdit ? 'Cập Nhật Lệnh & Biểu Đồ' : 'Lưu Lệnh Giao Dịch'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
