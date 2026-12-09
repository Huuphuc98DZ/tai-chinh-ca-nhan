import { inspectChartEvents } from './chartEngine.js';
import {
  deleteCryptoTrade,
  ensureCryptoPortfolio,
  parseExchangeOrderText,
  upsertCryptoTrade,
} from './cryptoEngine.js';
import { POPULAR_COINS, formatCoinQty, formatUsdt } from './cryptoMarket.js';
import {
  addTransaction,
  deleteInvestmentHistoryEntry,
  deleteTransaction,
  deleteWalletHistoryEntry,
  getTodayISO,
  updateTransaction,
} from './financeEngine.js';
import { formatVND, normalizeVi, parseQuickCommand, parseShorthandAmount } from './quickParser.js';

function makeActionId(prefix = 'act') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function addDaysISO(dateISO, deltaDays) {
  const [y, m, d] = dateISO.split('-').map(Number);
  const dt = new Date(y, m - 1, d + deltaDays);
  return `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
}

function formatDateVN(ymd) {
  if (!ymd) return '';
  const [y, m, d] = String(ymd).split('-');
  return y && m && d ? `${d}/${m}/${y}` : ymd;
}

/**
 * Extracts a YYYY-MM-DD date from Vietnamese natural text or receipt OCR text.
 */
export function parseNaturalDate(rawText, referenceDateISO = getTodayISO()) {
  const text = String(rawText || '');
  const norm = normalizeVi(text);

  if (/\bhom kia\b/.test(norm)) return addDaysISO(referenceDateISO, -2);
  if (/\bhom qua\b/.test(norm)) return addDaysISO(referenceDateISO, -1);
  if (/\bhom nay\b/.test(norm)) return referenceDateISO;

  // YYYY-MM-DD or YYYY/MM/DD
  const iso = text.match(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
  if (iso) {
    const m = Number(iso[2]);
    const d = Number(iso[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${iso[1]}-${pad2(m)}-${pad2(d)}`;
    }
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = text.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](20\d{2})\b/);
  if (dmy) {
    const d = Number(dmy[1]);
    const m = Number(dmy[2]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${dmy[3]}-${pad2(m)}-${pad2(d)}`;
    }
  }

  // "ngày 05/12" or "ngay 5-12"
  const shortDmy = norm.match(/\b(?:ngay\s+|hom\s+)(\d{1,2})[/.-](\d{1,2})\b/);
  if (shortDmy) {
    const d = Number(shortDmy[1]);
    const m = Number(shortDmy[2]);
    const year = referenceDateISO.slice(0, 4);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${year}-${pad2(m)}-${pad2(d)}`;
    }
  }

  return '';
}

/**
 * Extracts a Vietnamese shorthand or formatted VND amount + optional sign from free-form text.
 * Handles: "-25tr", "+15tr", "25 triệu", "1tr5", "65k", "25.000.000 đ", "âm 25tr".
 */
export function extractSignedAmountFromText(rawText) {
  const text = String(rawText || '');
  const norm = normalizeVi(text);

  // Explicit negative/positive cues right before amount
  const negativeContext =
    /(?:^|\s)(?:am|giam|mat|tut|rot|do|chi|tru|-\s*)\d/.test(norm) ||
    /\b(?:cay do|nen do|bi am|am tien|giam manh)\b/.test(norm);
  const positiveContext =
    /(?:^|\s)(?:duong|tang|cong|\+\s*)\d/.test(norm) ||
    /\b(?:cay xanh|nen xanh|tang manh)\b/.test(norm);

  // 1. Compound split million: e.g. "-1tr5", "25tr5", "2cu5"
  const splitMatch = norm.match(/([+-])?\s*(\d+(?:tr|trieu|m|cu)\d+)\b/);
  if (splitMatch) {
    const amount = parseShorthandAmount(splitMatch[2]);
    if (amount > 0) {
      const sign =
        splitMatch[1] === '-'
          ? -1
          : splitMatch[1] === '+'
          ? 1
          : negativeContext
          ? -1
          : positiveContext
          ? 1
          : 0;
      return { amount, sign, token: splitMatch[0].trim() };
    }
  }

  // 2. Unit-suffixed amount: "-25tr", "25 trieu", "65k", "1.5 ty", "250 nghin", "500.000 d"
  const unitMatch = norm.match(
    /([+-])?\s*(\d+(?:[.,]\d{3})*(?:[.,]\d+)?)\s*(ty|ti|tr|trieu|cu|k|ng|nghin|vnd|d)\b/
  );
  if (unitMatch) {
    const rawNum = unitMatch[2];
    const unit = unitMatch[3];
    let amount = null;
    if ((unit === 'd' || unit === 'vnd') && /^\d{1,3}(?:[.,]\d{3})+$/.test(rawNum)) {
      amount = Number(rawNum.replace(/[.,]/g, ''));
    } else {
      amount = parseShorthandAmount(`${rawNum}${unit}`);
    }
    if (amount && amount > 0) {
      const sign =
        unitMatch[1] === '-'
          ? -1
          : unitMatch[1] === '+'
          ? 1
          : negativeContext
          ? -1
          : positiveContext
          ? 1
          : 0;
      return { amount, sign, token: unitMatch[0].trim() };
    }
  }

  // 3. Formatted VND with thousand separators: "-25.000.000" or "1,500,000"
  const formattedMatch = text.match(/([+-])?\s*(\d{1,3}(?:[.,]\d{3}){1,3})(?!\d)/);
  if (formattedMatch) {
    const digits = formattedMatch[2].replace(/[.,]/g, '');
    const amount = Number(digits);
    // Avoid matching a 4-digit year like 2026 or tiny numbers
    if (amount >= 1000 && amount <= 99_000_000_000) {
      const sign =
        formattedMatch[1] === '-'
          ? -1
          : formattedMatch[1] === '+'
          ? 1
          : negativeContext
          ? -1
          : positiveContext
          ? 1
          : 0;
      return { amount, sign, token: formattedMatch[0].trim() };
    }
  }

  return null;
}

const BANK_WALLET_HINTS = [
  {
    keywords: ['vietcombank', 'vcb', 'vcb digibank', 'digibank', 'luong', 'tk chinh'],
    preferredId: 'w_bank_main',
    preferredType: 'bank',
  },
  {
    keywords: [
      'techcombank',
      'tcb',
      'mbbank',
      'mb bank',
      'quan doi',
      'acb',
      'bidv',
      'vietinbank',
      'tpbank',
      'vpbank',
      'sacombank',
      'vib',
      'ocb',
      'timo',
      'cake',
      'agribank',
      'hdbank',
      'shb',
      'msb',
      'eximbank',
      'seabank',
      'chi tieu',
    ],
    preferredId: 'w_bank_spend',
    preferredType: 'bank',
  },
  {
    keywords: ['momo', 'vi momo', 'zalopay', 'shopeepay', 'vnpay', 'viettel money', 'vi dien tu'],
    preferredId: 'w_momo',
    preferredType: 'ewallet',
  },
  {
    keywords: ['visa', 'mastercard', 'jcb', 'credit', 'the tin dung', 'tin dung', 'quet the'],
    preferredId: 'w_credit_main',
    preferredType: 'credit',
  },
  {
    keywords: ['tien mat', 'cash', 'tra tien mat'],
    preferredId: 'w_cash',
    preferredType: 'cash',
  },
];

/**
 * Matches the best wallet in `state.wallets` from text (bank screenshot or user command).
 */
export function matchWalletFromText(rawText, wallets = [], excludeWalletId = '') {
  const norm = normalizeVi(rawText);
  if (!norm || !wallets.length) return null;

  const candidates = wallets.filter((w) => w.id !== excludeWalletId);

  // 1. Direct match against user's configured wallet names & aliases (longest match wins)
  let best = null;
  let bestLen = 0;
  for (const w of candidates) {
    const terms = [w.name, ...(w.aliases || [])].map(normalizeVi).filter((t) => t.length >= 2);
    for (const term of terms) {
      const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`(?:^|\\s|[^a-z0-9])${escaped}(?:$|\\s|[^a-z0-9])`).test(norm)) {
        if (term.length > bestLen) {
          best = w;
          bestLen = term.length;
        }
      }
    }
  }
  if (best) return best;

  // 2. Built-in Vietnamese bank / e-wallet / card hints
  for (const hint of BANK_WALLET_HINTS) {
    for (const kw of hint.keywords) {
      const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`(?:^|\\s|[^a-z0-9])${escaped}(?:$|\\s|[^a-z0-9])`).test(norm)) {
        const byId = candidates.find((w) => w.id === hint.preferredId);
        if (byId) return byId;
        const byType = candidates.find((w) => w.type === hint.preferredType);
        if (byType) return byType;
      }
    }
  }

  return null;
}

const EXTRA_CATEGORY_KEYWORDS = {
  cat_food: [
    'an uong',
    'an sang',
    'an trua',
    'an toi',
    'com tam',
    'pho',
    'bun bo',
    'banh mi',
    'lau',
    'nuong',
    'nha hang',
    'quan an',
    'winmart',
    'bach hoa xanh',
    'coopmart',
    'circle k',
    'gs25',
    'ministop',
    'familymart',
    'grabfood',
    'shopeefood',
    'befood',
    'lotteria',
    'kfc',
    'mcdonald',
    'jollibee',
    'pizza',
  ],
  cat_coffee: [
    'highlands',
    'phuc long',
    'katinat',
    'starbucks',
    'the coffee house',
    'coffee',
    'cong ca phe',
    'mixue',
    'gong cha',
    'koi the',
    'tocotoco',
    'phe la',
    'tra chanh',
    'quan nhau',
    'bia hoi',
  ],
  cat_transport: [
    'xanh sm',
    'grabcar',
    'grabbike',
    'becar',
    'bebike',
    'petrolimex',
    'pvoil',
    'tram xang',
    've may bay',
    'vietjet',
    'vietnam airlines',
    'bamboo',
    'thu phi',
    'vetc',
    'epass',
    'gui xe',
  ],
  cat_housing: [
    'evn',
    'tien dien',
    'tien nuoc',
    'sawaco',
    'internet cap quang',
    'viettel telecom',
    'vnpt',
    'mobifone',
    'vinaphone',
    'cuoc dien thoai',
    'nap the',
    'tien nha',
    'tien phong',
    'phi dich vu',
    'chung cu',
  ],
  cat_health_family: [
    'long chau',
    'pharmacity',
    'an khang',
    'nha thuoc',
    'benh vien',
    'phong kham',
    'nha khoa',
    'xet nghiem',
    'bao hiem',
  ],
  cat_shopping: [
    'shopee',
    'lazada',
    'tiktok shop',
    'tiki',
    'uniqlo',
    'zara',
    'h&m',
    'cellphones',
    'the gioi di dong',
    'dien may xanh',
    'hasaki',
    'guardian',
    'watson',
    'mua sam',
  ],
  cat_entertainment: [
    'cgv',
    'lotte cinema',
    'galaxy cinema',
    'bhd',
    'netflix',
    'spotify',
    'youtube premium',
    'apple.com',
    'icloud',
    'google one',
    'steam',
    'agoda',
    'booking',
    'traveloka',
    'khach san',
  ],
  cat_growth: [
    'openai',
    'chatgpt',
    'claude',
    'cursor',
    'github',
    'udemy',
    'coursera',
    'fahasa',
    'nha sach',
    'khoa hoc',
    'hoc phi',
  ],
  cat_salary: ['luong', 'salary', 'payroll', 'thu nhap chinh', 'phu cap', 'thanh toan luong'],
  cat_bonus: ['thuong', 'bonus', 'kpi', 'hoa hong', 'commission'],
  cat_side_project: ['du an', 'freelance', 'outsource', 'thanh toan dot', 'hop dong', 'tu van'],
  cat_other_in: ['hoan tien', 'refund', 'cashback', 'tien lai', 'co tuc', 'chuyen tien den', 'nhan tien'],
};

/**
 * Classifies the most likely category for a given text and transaction kind.
 */
export function classifyCategoryFromText(rawText, kind, categories = []) {
  const norm = normalizeVi(rawText);
  const typeFilter = kind === 'income' ? 'income' : 'expense';
  const eligible = categories.filter((c) => c.type === typeFilter);
  if (!eligible.length) return categories[0] || null;

  let bestCat = null;
  let bestScore = 0;

  for (const cat of eligible) {
    const kws = [
      cat.name,
      ...(cat.keywords || []),
      ...(EXTRA_CATEGORY_KEYWORDS[cat.id] || []),
    ]
      .map(normalizeVi)
      .filter((k) => k.length >= 2);

    let score = 0;
    for (const kw of kws) {
      const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`(?:^|\\s|[^a-z0-9])${escaped}(?:$|\\s|[^a-z0-9])`).test(norm)) {
        score = Math.max(score, kw.length);
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestCat = cat;
    }
  }

  return bestCat || eligible[0];
}

function getAllTrackedCryptoSymbols(state) {
  const cp = ensureCryptoPortfolio(state);
  const set = new Set([
    ...cp.coins.map((c) => c.symbol.toUpperCase()),
    ...POPULAR_COINS.map((c) => c.symbol.toUpperCase()),
    'BGB',
    'OKB',
    'WLD',
    'APT',
    'NEAR',
    'DOT',
    'LTC',
    'UNI',
    'SHIB',
    'BONK',
    'FLOKI',
  ]);
  return Array.from(set);
}

/**
 * Determines whether OCR text from an uploaded image is a Crypto CEX Order screenshot
 * or a Vietnamese Bank / E-Wallet / Receipt screenshot, and returns structured action proposals.
 */
export function parseFinancialImageText(ocrText, state, marketCtx = {}, userHintText = '') {
  const rawOcr = String(ocrText || '').trim();
  const hint = String(userHintText || '').trim();
  const combined = `${rawOcr}\n${hint}`.trim();
  const upper = combined.toUpperCase();
  const norm = normalizeVi(combined);

  // Score Crypto CEX signals
  let cryptoScore = 0;
  if (/\b(BITGET|BINANCE|OKX|GATE\.?IO|BYBIT|COINBASE|KUCOIN|MEXC)\b/.test(upper)) cryptoScore += 3;
  if (/\b[A-Z0-9]{2,10}\s*[/\-_]\s*(USDT|USDC|FDUSD)\b/.test(upper)) cryptoScore += 3;
  if (/\b(BTC|ETH|SOL|BNB|XRP|TON|SUI|DOGE|ADA|AVAX|LINK|BGB|PEPE|ARB|OP|TRX)USDT\b/.test(upper)) {
    cryptoScore += 3;
  }
  if (/\b(FILLED\s*QTY|AVG\.?\s*PRICE|LIMIT\s+BUY|LIMIT\s+SELL|MARKET\s+BUY|MARKET\s+SELL|SPOT|PERPETUAL)\b/.test(upper)) {
    cryptoScore += 2;
  }
  if (/\b(gia trung binh|gia khop|da khop|lenh gioi han|lenh thi truong|giao ngay)\b/.test(norm) && upper.includes('USDT')) {
    cryptoScore += 3;
  }

  if (cryptoScore >= 3) {
    const parsed = parseExchangeOrderText(combined);
    const liveMap = marketCtx?.liveCryptoPrices || {};
    const symbol = parsed.symbol || 'BTC';
    const livePrice = symbol === 'USDT' ? 1 : liveMap[symbol]?.avgPriceUsdt || 0;
    const priceUsdt = Number(parsed.priceUsdt) || (livePrice ? Number(livePrice.toFixed(4)) : 0);
    const quantity = Number(parsed.quantity) || 0;
    const totalUsdt =
      Number(parsed.totalUsdt) || (quantity > 0 && priceUsdt > 0 ? Number((quantity * priceUsdt).toFixed(4)) : 0);
    const usdtRate = marketCtx?.liveUsdtVndRate || state?.cryptoPortfolio?.lastUsdtVndRate || 26100;

    return {
      documentType: 'crypto_order',
      reply:
        quantity > 0 && priceUsdt > 0
          ? `Tôi đã nhận diện đây là **ảnh lệnh sàn ${parsed.exchange}** (${parsed.side === 'buy' ? 'MUA' : 'BÁN'} **${formatCoinQty(quantity)} ${symbol}** tại giá **${formatUsdt(priceUsdt)} USDT** ≈ ${formatVND(totalUsdt * usdtRate)}). Bạn kiểm tra nhanh các ô bên dưới và bấm xác nhận để cập nhật vào Danh mục Crypto & Biểu đồ lịch sử:`
          : `Tôi nhận diện đây là **ảnh lệnh Crypto (${parsed.exchange})**, tuy nhiên một vài con số trên ảnh hơi mờ. Tôi đã điền sẵn phần đọc được (${symbol}, ${parsed.side === 'buy' ? 'MUA' : 'BÁN'}) — bạn điền nhanh Số lượng / Giá khớp ở thẻ dưới rồi bấm lưu nhé:`,
      actions: [
        {
          id: makeActionId('act_crypto'),
          type: 'add_crypto_trade',
          title: `Lệnh ${parsed.side === 'buy' ? 'MUA' : 'BÁN'} ${symbol} (${parsed.exchange})`,
          summary: `${quantity > 0 ? `${formatCoinQty(quantity)} ${symbol}` : symbol} @ ${priceUsdt > 0 ? `${formatUsdt(priceUsdt)} USDT` : 'Chờ nhập giá'} • Ngày ${formatDateVN(parsed.date)}`,
          confidence: quantity > 0 && priceUsdt > 0 ? 'high' : 'medium',
          payload: {
            symbol,
            side: parsed.side || 'buy',
            quantity: quantity || '',
            priceUsdt: priceUsdt || '',
            feeUsdt: Number(parsed.feeUsdt) || 0,
            exchange: parsed.exchange || 'Bitget',
            date: parsed.date || getTodayISO(),
            time: parsed.time || '12:00',
            deductUsdt: false,
            note: hint || `${parsed.side === 'buy' ? 'Mua' : 'Bán'} ${symbol} trên ${parsed.exchange} (AI đọc ảnh)`,
            ocrRawText: rawOcr.slice(0, 600),
          },
        },
      ],
      quickReplies: ['Lưu lệnh này ngay', 'Xem danh mục Crypto hiện tại'],
    };
  }

  // Otherwise parse as Vietnamese Bank Transfer / E-Wallet / Paper Receipt
  const lines = rawOcr
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  // Extract amount prioritizing labeled transaction amount lines & skipping "Số dư / Balance" lines
  let detectedAmount = 0;
  let detectedSign = 0;

  const balanceSkipRegex = /\b(so du|balance|kha dung|available|han muc|credit limit|con lai|tai khoan|so tk|stk|ma gd|ma giao dich|ref|trace|ft\d)\b/;
  const priorityLabelRegex = /\b(so tien|tong cong|thanh tien|tong thanh toan|tong tien|so tien gd|amount|total|gia tri|chuyen tien|da thanh toan)\b/;

  const extractLineAmount = (line) => {
    const normLine = normalizeVi(line);
    // Avoid picking up 10+ digit bank account numbers without separators
    const cleanedLine = line.replace(/\b\d{10,}\b/g, ' ');
    // Explicit +/- formatted VND: "-125,000 VND" or "+15.000.000 đ"
    const signedFmt = cleanedLine.match(
      /([+-])\s*(\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,2})?|\d{4,9})\s*(?:vnd|vnđ|đ|d\b)?/i
    );
    if (signedFmt) {
      const val = Number(signedFmt[2].replace(/[.,](?=\d{3}\b)/g, '').replace(/[.,]\d{1,2}$/, ''));
      if (val >= 1000 && val <= 99_000_000_000) {
        return { amount: Math.round(val), sign: signedFmt[1] === '+' ? 1 : -1 };
      }
    }
    // Formatted VND with separators: "125.000" or "2,500,000 VND"
    const fmt = cleanedLine.match(/(\d{1,3}(?:[.,]\d{3})+)\s*(?:vnd|vnđ|đ|d\b)?/i);
    if (fmt) {
      const val = Number(fmt[1].replace(/[.,]/g, ''));
      if (val >= 1000 && val <= 99_000_000_000) {
        return { amount: Math.round(val), sign: 0 };
      }
    }
    // Shorthand like 50k / 2tr in hint or OCR
    if (priorityLabelRegex.test(normLine)) {
      const sh = extractSignedAmountFromText(cleanedLine);
      if (sh && sh.amount >= 1000) return sh;
    }
    return null;
  };

  // Pass 1: Lines with priority labels ("Số tiền", "Tổng cộng", "Thành tiền"...)
  for (let i = 0; i < lines.length; i += 1) {
    const normLine = normalizeVi(lines[i]);
    if (balanceSkipRegex.test(normLine)) continue;
    if (priorityLabelRegex.test(normLine)) {
      const found = extractLineAmount(lines[i]) || (lines[i + 1] ? extractLineAmount(lines[i + 1]) : null);
      if (found && found.amount > 0) {
        detectedAmount = found.amount;
        detectedSign = found.sign;
        break;
      }
    }
  }

  // Pass 2: Signed amounts anywhere not on a Balance/Account line
  if (!detectedAmount) {
    for (const line of lines) {
      const normLine = normalizeVi(line);
      if (balanceSkipRegex.test(normLine)) continue;
      const found = extractLineAmount(line);
      if (found && found.sign !== 0) {
        detectedAmount = found.amount;
        detectedSign = found.sign;
        break;
      }
    }
  }

  // Pass 3: Largest reasonable formatted VND amount not on a Balance/Account line
  if (!detectedAmount) {
    let bestVal = 0;
    for (const line of lines) {
      const normLine = normalizeVi(line);
      if (balanceSkipRegex.test(normLine)) continue;
      const found = extractLineAmount(line);
      if (found && found.amount > bestVal) {
        bestVal = found.amount;
        detectedSign = found.sign;
      }
    }
    detectedAmount = bestVal;
  }

  // Fallback to hint text if user typed an amount alongside the image
  if (!detectedAmount && hint) {
    const fromHint = extractSignedAmountFromText(hint);
    if (fromHint) {
      detectedAmount = fromHint.amount;
      detectedSign = fromHint.sign;
    }
  }

  // Detect transaction kind (income vs expense vs transfer)
  let kind = 'expense';
  if (detectedSign > 0) {
    kind = 'income';
  } else if (
    /\b(nhan tien|tien ve|da nhan|bien dong so du.*\+|cong tien|luong|salary|hoan tien|refund|cashback|chuyen tien den ban)\b/.test(
      norm
    ) &&
    !/\b(chuyen tien thanh cong|da chuyen|thanh toan thanh cong|tai khoan nhan|nguoi thu huong)\b/.test(
      norm
    )
  ) {
    kind = 'income';
  }

  // Detect wallet(s) — check user hint FIRST so user's explicit wallet overrides screenshot branding
  const wallets = state?.wallets || [];
  let wallet =
    (hint ? matchWalletFromText(hint, wallets) : null) ||
    matchWalletFromText(rawOcr, wallets) ||
    wallets.find((w) => w.type !== 'credit') ||
    wallets[0];

  let toWallet = null;
  if (/\b(nap tien|chuyen sang|chuyen qua|chuyen vao|tu .* sang)\b/.test(norm)) {
    const second = matchWalletFromText(combined, wallets, wallet?.id);
    if (second && second.id !== wallet?.id && second.type !== 'credit') {
      kind = 'transfer';
      toWallet = second;
    }
  }

  const category = classifyCategoryFromText(combined, kind, state?.categories || []);
  const date = parseNaturalDate(combined) || getTodayISO();

  // Extract clean note from "Nội dung / Lời nhắn / Diễn giải" or user hint
  let note = hint;
  if (!note) {
    const contentMatch = rawOcr.match(
      /(?:nội\s*dung(?:\s*chuyển\s*tiền|\s*gd)?|lời\s*nhắn|diễn\s*giải|remark|description|message)\s*[:-]?\s*([^\n]{2,80})/i
    );
    if (contentMatch && contentMatch[1]) {
      note = contentMatch[1].trim();
    } else if (lines.length > 0) {
      const meaningful = lines.find(
        (l) =>
          l.length >= 4 &&
          l.length <= 55 &&
          !/^\d[\d.,:\s/-]+$/.test(l) &&
          !balanceSkipRegex.test(normalizeVi(l))
      );
      note = meaningful || category?.name || 'Giao dịch từ ảnh chụp';
    } else {
      note = category?.name || 'Giao dịch từ ảnh chụp';
    }
  }

  const kindLabel =
    kind === 'income'
      ? 'Thu nhập (Tiền VÀO)'
      : kind === 'transfer'
      ? 'Chuyển khoản nội bộ'
      : 'Chi tiêu (Tiền RA)';

  return {
    documentType: 'bank_or_receipt',
    reply:
      detectedAmount > 0
        ? `Tôi đã đọc xong ảnh giao dịch và tự phân loại: **${kindLabel}** số tiền **${formatVND(detectedAmount)}**, mục **${category?.name || 'Khác'}**, ${kind === 'transfer' && toWallet ? `chuyển từ **${wallet?.name}** → **${toWallet.name}**` : `cập nhật vào ví **${wallet?.name || 'Ngân hàng'}**`}. Bạn kiểm tra/chỉnh nhanh ở thẻ dưới rồi bấm **Xác nhận Lưu** nhé:`
        : `Tôi đã đính kèm ảnh nhưng chữ/số tiền trên ảnh hơi mờ hoặc bị che. Bạn nhập nhanh số tiền & chọn ví ngay trong thẻ dưới (hoặc bật **Gemini Vision API Key** trong nút *Cài đặt AI* để AI thị giác đọc ảnh hóa đơn/ngân hàng chính xác gần như tuyệt đối):`,
    actions: [
      {
        id: makeActionId('act_tx'),
        type: 'add_transaction',
        title: `${kindLabel}${category && kind !== 'transfer' ? ` • ${category.name}` : ''}`,
        summary: `${detectedAmount > 0 ? formatVND(detectedAmount) : 'Chờ nhập số tiền'} • ${wallet?.name || 'Chọn ví'} • ${formatDateVN(date)}`,
        confidence: detectedAmount > 0 ? 'high' : 'medium',
        payload: {
          kind,
          amount: detectedAmount || '',
          walletId: wallet?.id || '',
          toWalletId: toWallet?.id || '',
          categoryId: kind === 'transfer' ? '' : category?.id || '',
          date,
          note: note.slice(0, 120),
        },
      },
    ],
    quickReplies: ['Lưu giao dịch này', 'Đổi sang Thu nhập', 'Kiểm tra tổng tài sản'],
  };
}

/**
 * Converts an inspectChartEvents record into an executable Delete Action Card.
 */
function buildDeleteActionFromEvent(ev) {
  const signedLabel = formatVND(ev.deltaVnd || ev.signedAmountVnd, { showSign: true });

  if (ev.eventType === 'transaction') {
    return {
      id: makeActionId('act_del_tx'),
      type: 'delete_transaction',
      destructive: true,
      title: `Xóa giao dịch: ${ev.title}`,
      summary: `Ngày ${formatDateVN(ev.date)} • ${ev.subtitle}`,
      impactLabel: `Ảnh hưởng biểu đồ: ${signedLabel} → Xóa sẽ hoàn lại số dư ví & xóa cột nến này`,
      confidence: 'high',
      payload: {
        txId: ev.id,
        date: ev.date,
        amount: ev.absAmountVnd,
        signedVnd: ev.deltaVnd || ev.signedAmountVnd,
        note: ev.title,
        walletName: ev.walletName,
      },
    };
  }

  if (ev.eventType === 'wallet_history') {
    return {
      id: makeActionId('act_del_wh'),
      type: 'delete_wallet_history',
      destructive: true,
      title: `Xóa mốc chỉnh số dư ví: ${ev.walletName}`,
      summary: `Ngày ${formatDateVN(ev.date)} • ${ev.subtitle}`,
      impactLabel: `Gây cột nến: ${signedLabel} (Đây là bản ghi chỉnh tay số dư ví — không nằm trong Sổ Thu Chi!)`,
      confidence: 'high',
      payload: {
        walletId: ev.parentId,
        historyId: ev.id,
        revertBalance: true,
        date: ev.date,
        deltaVnd: ev.signedAmountVnd,
        walletName: ev.walletName,
      },
      altAction: {
        label: 'Chỉ xóa cột nến (Giữ số dư hiện tại)',
        payloadOverride: { revertBalance: false },
      },
    };
  }

  if (ev.eventType === 'investment_valuation') {
    return {
      id: makeActionId('act_del_ivh'),
      type: 'delete_investment_history',
      destructive: true,
      title: `Xóa mốc định giá: ${ev.raw?.investmentName || ev.title}`,
      summary: `Ngày ${formatDateVN(ev.date)} • ${ev.subtitle}`,
      impactLabel: `Gây biến động biểu đồ: ${signedLabel}`,
      confidence: 'high',
      payload: {
        investmentId: ev.parentId,
        historyId: ev.id,
        revertValue: true,
        date: ev.date,
        deltaVnd: ev.signedAmountVnd,
      },
      altAction: {
        label: 'Chỉ xóa cột nến (Giữ giá trị hiện tại)',
        payloadOverride: { revertValue: false },
      },
    };
  }

  return {
    id: makeActionId('act_del_ct'),
    type: 'delete_crypto_trade',
    destructive: true,
    title: `Xóa lệnh Crypto: ${ev.title}`,
    summary: `Ngày ${formatDateVN(ev.date)} • ${ev.subtitle}`,
    impactLabel: `Giá trị quy đổi ≈ ${formatVND(ev.absAmountVnd)} → Xóa sẽ cập nhật lại danh mục & biểu đồ từ quá khứ`,
    confidence: 'high',
    payload: {
      tradeId: ev.id,
      symbol: ev.symbol,
      date: ev.date,
      totalUsdt: ev.totalUsdt,
      valueVnd: ev.absAmountVnd,
    },
  };
}

/**
 * Forensically searches ALL historical records & daily chart candles to find and delete
 * what caused a specific candle/spike (e.g. "-25tr") or past transaction/trade.
 */
export function diagnoseAndFindPastEvents(userText, state, marketCtx = {}) {
  const norm = normalizeVi(userText);
  const { events, dailyBreakdown } = inspectChartEvents(state, 'all_networth', marketCtx);

  if (events.length === 0) {
    return {
      engine: 'local',
      reply:
        'Hiện sổ của bạn chưa có giao dịch, lệnh Crypto hay bản ghi chỉnh số dư nào trong lịch sử để tra cứu hoặc xóa.',
      actions: [],
      quickReplies: ['Tổng tài sản hiện tại', 'Vừa ăn trưa 65k bằng MoMo'],
    };
  }

  const parsedAmt = extractSignedAmountFromText(userText);
  const parsedDate = parseNaturalDate(userText);
  const matchedWallet = matchWalletFromText(userText, state?.wallets || []);
  const allSymbols = getAllTrackedCryptoSymbols(state);
  const matchedSymbol = allSymbols.find((sym) =>
    new RegExp(`(?:^|\\s|[^a-z0-9])${sym.toLowerCase()}(?:$|\\s|[^a-z0-9])`).test(norm)
  );
  const asksCryptoOnly = /\b(crypto|coin|lenh san|bitget|binance|okx)\b/.test(norm) || Boolean(matchedSymbol);
  const asksRecent = /\b(gan nhat|vua nhap|vua roi|moi nhat|cuoi cung)\b/.test(norm);
  const asksLargest = /\b(lon nhat|manh nhat|dot bien|bat thuong|sut manh|giam manh)\b/.test(norm);

  // Stop-words stripped to extract meaningful free-text search terms (e.g. "xóa giao dịch cafe")
  const stopWords = new Set([
    'tim', 'kiem', 'xoa', 'go', 'huy', 'bo', 'giup', 'dum', 'cho', 'toi', 'tao', 'minh', 't',
    'lenh', 'giao', 'dich', 'khoan', 'muc', 'cay', 'nen', 'cot', 'bieu', 'do', 'trong', 'qua',
    'khu', 'hien', 'tai', 'dang', 'tu', 'nhien', 'co', 'mot', '1', 'ly', 'do', 'nguyen', 'nhan',
    'sinh', 'ra', 'thong', 'tin', 'tai', 'sao', 'vi', 'sao', 'bi', 'am', 'duong', 'roi', 'va',
    'di', 'nay', 'do', 'cu', 'cua', 'o', 'tren', 'tu', 'ngay', 'hom', 'qua', 'kia', 'la', 'gi',
    'tien', 'trieu', 'tr', 'nghin', 'k', 'dong', 'vnd', 'usdt', 'sai', 'nham', 'lech',
  ]);
  const contentKeywords = norm
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 2 && !stopWords.has(w) && !/^\d+$/.test(w));

  // Case 1: User asked for a specific amount (like "-25tr" or "25 triệu")
  if (parsedAmt && parsedAmt.amount > 0) {
    const targetAbs = parsedAmt.amount;
    const targetSign = parsedAmt.sign; // -1, +1, or 0
    const tolerance = Math.max(50_000, targetAbs * 0.08);

    const scored = [];
    for (const ev of events) {
      if (asksCryptoOnly && ev.eventType !== 'crypto_trade') continue;
      if (matchedSymbol && ev.symbol !== matchedSymbol) continue;
      if (parsedDate && ev.date !== parsedDate) continue;

      const deltaVal = ev.deltaVnd !== 0 ? ev.deltaVnd : ev.signedAmountVnd;
      const diffAbs = Math.abs(Math.abs(deltaVal) - targetAbs);
      const diffRawAbs = Math.abs(ev.absAmountVnd - targetAbs);
      const bestDiff = Math.min(diffAbs, diffRawAbs);
      if (bestDiff > tolerance) continue;

      let score = 100 - (bestDiff / Math.max(1, targetAbs)) * 50;
      // Strongly prefer exact sign match when user wrote "-25tr" or "âm 25tr"
      if (targetSign !== 0) {
        const evSign = deltaVal < 0 ? -1 : deltaVal > 0 ? 1 : 0;
        if (evSign === targetSign) score += 35;
        else score -= 25;
      }
      if (ev.affectsChart) score += 20;
      if (matchedWallet && ev.walletId === matchedWallet.id) score += 20;
      if (ev.opening) score -= 30;
      scored.push({ ev, score });
    }

    scored.sort((a, b) => b.score - a.score);

    if (scored.length > 0) {
      const top = scored.slice(0, 5).map((x) => x.ev);
      const first = top[0];
      const sourceText =
        first.eventType === 'wallet_history'
          ? `một **bản ghi điều chỉnh số dư ví trực tiếp** (${first.walletName})`
          : first.eventType === 'investment_valuation'
          ? `một **bản ghi cập nhật định giá đầu tư**`
          : first.eventType === 'crypto_trade'
          ? `một **lệnh Crypto ${first.symbol}**`
          : `một **giao dịch trong Sổ Thu Chi**`;

      return {
        engine: 'local',
        reply: `Tôi đã rà soát toàn bộ Sổ Thu Chi, Lịch sử chỉnh số dư ví, Định giá đầu tư và Lệnh Crypto — tìm thấy **${top.length} nguyên nhân** khớp với mức **${formatVND(targetSign < 0 ? -targetAbs : targetAbs, { showSign: targetSign !== 0 })}**.\n\nKhả năng cao nhất là ${sourceText} vào ngày **${formatDateVN(first.date)}**. Bấm nút xóa ở thẻ bên dưới để gỡ ngay (biểu đồ sẽ tự tính lại lập tức và có nút Hoàn tác):`,
        actions: top.map(buildDeleteActionFromEvent),
        quickReplies: ['Xóa cái số 1', 'Xem biến động lớn nhất'],
      };
    }

    // Check daily candle rollups (e.g. two transactions on the same day adding up to -25tr!)
    const matchingDays = dailyBreakdown.filter((day) => {
      const signMatch =
        targetSign === 0 || (targetSign < 0 ? day.netDeltaVnd < 0 : day.netDeltaVnd > 0);
      return signMatch && Math.abs(Math.abs(day.netDeltaVnd) - targetAbs) <= tolerance;
    });

    if (matchingDays.length > 0) {
      const bestDay = matchingDays[0];
      const contributors = bestDay.events.slice(0, 6);
      return {
        engine: 'local',
        reply: `Không có 1 giao dịch đơn lẻ nào đúng ${formatVND(targetAbs)}, **NHƯNG** tôi phát hiện **cây nến ngày ${formatDateVN(bestDay.date)}** có tổng biến động đúng bằng **${formatVND(bestDay.netDeltaVnd, { showSign: true })}**, được cộng dồn từ **${bestDay.events.length} khoản** dưới đây. Bạn có thể chọn xóa đúng khoản gây sai lệch:`,
        actions: contributors.map(buildDeleteActionFromEvent),
        quickReplies: ['Xem tổng tài sản hiện tại'],
      };
    }

    // Nothing matched exact amount — show top 4 biggest chart events so user isn't stuck!
    const biggest = events
      .filter((e) => e.affectsChart && !e.opening)
      .sort((a, b) => Math.abs(b.deltaVnd || b.signedAmountVnd) - Math.abs(a.deltaVnd || a.signedAmountVnd))
      .slice(0, 4);

    return {
      engine: 'local',
      reply: `Tôi đã quét hết toàn bộ lịch sử nhưng không thấy khoản đơn lẻ hay ngày nào đúng bằng **${formatVND(targetSign < 0 ? -targetAbs : targetAbs, { showSign: targetSign !== 0 })}**. Dưới đây là **${biggest.length} biến động lớn nhất** đang tạo nến trên biểu đồ của bạn để bạn đối chiếu & xóa nếu nhầm:`,
      actions: biggest.map(buildDeleteActionFromEvent),
      quickReplies: ['Tổng tài sản hiện tại', 'Số dư các ví'],
    };
  }

  // Case 2: User asked for most recent item to delete
  if (asksRecent) {
    const filtered = events.filter((ev) => {
      if (asksCryptoOnly && ev.eventType !== 'crypto_trade') return false;
      if (matchedSymbol && ev.symbol !== matchedSymbol) return false;
      if (matchedWallet && ev.walletId !== matchedWallet.id) return false;
      return !ev.opening;
    });
    const top = filtered.slice(0, 3);
    return {
      engine: 'local',
      reply: top.length
        ? `Đây là **${top.length} bản ghi gần nhất** tôi tìm thấy. Bấm **Xác nhận Xóa** trên mục bạn muốn gỡ:`
        : 'Không tìm thấy bản ghi gần nhất phù hợp với bộ lọc của bạn.',
      actions: top.map(buildDeleteActionFromEvent),
    };
  }

  // Case 3: Search by coin / date / wallet / keyword / largest anomalies
  let matched = events.filter((ev) => {
    if (ev.opening) return false;
    if (matchedSymbol && ev.symbol !== matchedSymbol) return false;
    if (parsedDate && ev.date !== parsedDate) return false;
    if (matchedWallet && ev.walletId !== matchedWallet.id) return false;
    if (asksCryptoOnly && ev.eventType !== 'crypto_trade') return false;
    if (contentKeywords.length > 0 && !asksLargest && !matchedSymbol && !parsedDate && !matchedWallet) {
      const hay = normalizeVi(`${ev.title} ${ev.subtitle} ${ev.walletName || ''} ${ev.categoryName || ''}`);
      return contentKeywords.some((kw) => hay.includes(kw));
    }
    return true;
  });

  if (asksLargest || (!parsedDate && !matchedSymbol && !matchedWallet && contentKeywords.length === 0)) {
    matched = matched
      .filter((e) => e.affectsChart)
      .sort((a, b) => Math.abs(b.deltaVnd || b.signedAmountVnd) - Math.abs(a.deltaVnd || a.signedAmountVnd));
  }

  const top = matched.slice(0, 5);
  if (top.length === 0) {
    return {
      engine: 'local',
      reply:
        'Tôi không tìm thấy bản ghi nào khớp với mô tả trên. Bạn thử ghi rõ số tiền (ví dụ: *"tìm cây -25tr"*), ngày (ví dụ: *"tìm giao dịch hôm qua"*), hoặc mã coin (ví dụ: *"xóa lệnh BTC gần nhất"*).',
      actions: [],
      quickReplies: ['Tìm biến động lớn nhất trên biểu đồ', 'Xóa giao dịch gần nhất'],
    };
  }

  return {
    engine: 'local',
    reply: asksLargest
      ? `Dưới đây là **${top.length} biến động mạnh nhất** đang tạo cây nến lớn trên biểu đồ của bạn. Bạn có thể bấm xóa bất kỳ nguyên nhân nào bị ghi nhầm:`
      : `Tôi tìm thấy **${top.length} bản ghi** khớp với yêu cầu của bạn. Kiểm tra và bấm xóa trực tiếp nếu muốn loại khỏi sổ & biểu đồ:`,
    actions: top.map(buildDeleteActionFromEvent),
  };
}

/**
 * Parses natural Vietnamese crypto trade commands, e.g.:
 * - "mua 0.05 btc giá 48000 trên bitget"
 * - "bán 1.5 eth giá 2600 binance hôm qua"
 * - "mua 500 usdt sol trên okx"
 */
function parseNaturalCryptoCommand(userText, state, marketCtx = {}) {
  const norm = normalizeVi(userText);
  const sideMatch = norm.match(/\b(mua|buy|dca|gom|long|ban|sell|chot loi|xa|short)\b/);
  if (!sideMatch) return null;

  const allSymbols = getAllTrackedCryptoSymbols(state).filter((s) => s !== 'USDT');
  const symbol = allSymbols.find((sym) =>
    new RegExp(`(?:^|\\s|[^a-z0-9])${sym.toLowerCase()}(?:$|\\s|[^a-z0-9])`).test(norm)
  );
  // Also allow explicit "mua 500 usdt"
  const isUsdtOnly = !symbol && /\busdt\b/.test(norm);
  const targetSymbol = symbol || (isUsdtOnly ? 'USDT' : '');
  if (!targetSymbol) return null;

  const side = ['ban', 'sell', 'chot loi', 'xa', 'short'].includes(sideMatch[1]) ? 'sell' : 'buy';

  let exchange = 'Bitget';
  if (/\bbinance\b/.test(norm)) exchange = 'Binance';
  else if (/\bokx\b/.test(norm)) exchange = 'OKX';
  else if (/\bgate\b/.test(norm)) exchange = 'Gate.io';
  else if (/\bbybit\b/.test(norm)) exchange = 'Bybit';
  else if (/\bcoinbase\b/.test(norm)) exchange = 'Coinbase';

  const livePrice =
    targetSymbol === 'USDT' ? 1 : marketCtx?.liveCryptoPrices?.[targetSymbol]?.avgPriceUsdt || 0;

  // Price: "giá 48000", "@ 48,500", "gia 48k"
  let priceUsdt = 0;
  const priceMatch = norm.match(/(?:gia|@|price)\s*([0-9][0-9.,]*)\s*(k\b)?/);
  if (priceMatch) {
    let raw = priceMatch[1];
    if (/\d,\d{3}\b/.test(raw)) raw = raw.replace(/,/g, '');
    else raw = raw.replace(',', '.');
    priceUsdt = Number(raw) * (priceMatch[2] ? 1000 : 1);
  }
  if (!priceUsdt && livePrice > 0) {
    priceUsdt = Number(livePrice.toFixed(livePrice < 1 ? 6 : 4));
  }

  // Quantity right before symbol or right after buy/sell verb: "mua 0.05 btc" or "mua 500 usdt btc"
  let quantity = 0;
  const qtyBeforeSym = norm.match(
    new RegExp(`(\\d+(?:[.,]\\d+)?)\\s*${targetSymbol.toLowerCase()}\\b`)
  );
  if (qtyBeforeSym) {
    quantity = Number(qtyBeforeSym[1].replace(',', '.'));
  } else {
    const usdtBudget = norm.match(/(\d+(?:[.,]\d+)?)\s*(?:usdt|usd|\$)\b/);
    if (usdtBudget && priceUsdt > 0 && targetSymbol !== 'USDT') {
      const budget = Number(usdtBudget[1].replace(',', '.'));
      quantity = Number((budget / priceUsdt).toFixed(6));
    }
  }

  if (quantity <= 0) return null;

  const date = parseNaturalDate(userText) || getTodayISO();
  const totalUsdt = quantity * (priceUsdt || 0);
  const usdtRate = marketCtx?.liveUsdtVndRate || state?.cryptoPortfolio?.lastUsdtVndRate || 26100;

  return {
    engine: 'local',
    reply: `Tôi đã phân tích lệnh Crypto của bạn: **${side === 'buy' ? 'MUA' : 'BÁN'} ${formatCoinQty(quantity)} ${targetSymbol}** ${priceUsdt > 0 ? `tại **${formatUsdt(priceUsdt)} USDT** (≈ ${formatUsdt(totalUsdt)} USDT / ${formatVND(totalUsdt * usdtRate)})` : ''} trên sàn **${exchange}**. Bấm xác nhận bên dưới để ghi lệnh & cập nhật biểu đồ:`,
    actions: [
      {
        id: makeActionId('act_crypto'),
        type: 'add_crypto_trade',
        title: `Lệnh ${side === 'buy' ? 'MUA' : 'BÁN'} ${targetSymbol} (${exchange})`,
        summary: `${formatCoinQty(quantity)} ${targetSymbol} @ ${formatUsdt(priceUsdt)} USDT • ${formatDateVN(date)}`,
        confidence: priceUsdt > 0 ? 'high' : 'medium',
        payload: {
          symbol: targetSymbol,
          side,
          quantity,
          priceUsdt: priceUsdt || '',
          feeUsdt: 0,
          exchange,
          date,
          time: '12:00',
          deductUsdt: /\b(tru usdt|bang usdt|dung usdt)\b/.test(norm),
          note: userText.trim().slice(0, 100),
        },
      },
    ],
    quickReplies: ['Lưu lệnh này ngay', 'Xem danh mục Crypto hiện tại'],
  };
}

/**
 * Parses internal transfer / savings deposit / credit card settlement commands.
 */
function parseTransferOrSavingsCommand(userText, state) {
  const norm = normalizeVi(userText);
  const parsedAmt = extractSignedAmountFromText(userText);
  if (!parsedAmt || parsedAmt.amount <= 0) return null;

  const wallets = state?.wallets || [];
  const investments = state?.investments || [];
  const date = parseNaturalDate(userText) || getTodayISO();

  // 1. Credit card payment: "trả thẻ tín dụng 5tr từ vcb"
  if (/\b(tra the|thanh toan the|dong the|clear the)\b/.test(norm)) {
    const card = wallets.find((w) => w.type === 'credit');
    const src = matchWalletFromText(userText, wallets, card?.id) || wallets.find((w) => w.type !== 'credit');
    if (card && src) {
      return {
        engine: 'local',
        reply: `Tôi đã chuẩn bị giao dịch **Thanh toán thẻ tín dụng**: **${formatVND(parsedAmt.amount)}** từ **${src.name}** → giảm dư nợ **${card.name}** (không tính trùng chi tiêu). Xác nhận bên dưới:`,
        actions: [
          {
            id: makeActionId('act_card'),
            type: 'add_transaction',
            title: `Thanh toán thẻ tín dụng • ${card.name}`,
            summary: `${formatVND(parsedAmt.amount)} từ ${src.name} → ${card.name} • ${formatDateVN(date)}`,
            confidence: 'high',
            payload: {
              kind: 'card_payment',
              amount: parsedAmt.amount,
              walletId: src.id,
              toWalletId: card.id,
              categoryId: '',
              date,
              note: userText.trim().slice(0, 100),
            },
          },
        ],
      };
    }
  }

  // 2. Deposit into savings/investment: "nạp 5tr vào tiết kiệm momo từ ngân hàng"
  if (/\b(nap|gui|bo vao|tiet kiem|dau tu|vi linh hoat)\b/.test(norm) && /\b(tiet kiem|vi linh hoat|quy|dau tu)\b/.test(norm)) {
    const targetInv =
      investments.find((i) => norm.includes('momo') && i.id === 'inv_momo_flex') ||
      investments.find((i) => norm.includes(normalizeVi(i.name))) ||
      investments[0];
    const src = matchWalletFromText(userText, wallets) || wallets.find((w) => w.type !== 'credit');
    if (targetInv && src) {
      return {
        engine: 'local',
        reply: `Tôi đã chuẩn bị lệnh **Nạp Tiết kiệm / Đầu tư**: **${formatVND(parsedAmt.amount)}** từ **${src.name}** vào **${targetInv.name}**. Xác nhận bên dưới:`,
        actions: [
          {
            id: makeActionId('act_inv'),
            type: 'add_transaction',
            title: `Nạp quỹ • ${targetInv.name}`,
            summary: `${formatVND(parsedAmt.amount)} từ ${src.name} → ${targetInv.name} • ${formatDateVN(date)}`,
            confidence: 'high',
            payload: {
              kind: 'investment_in',
              amount: parsedAmt.amount,
              walletId: src.id,
              toWalletId: '',
              linkedEntityId: targetInv.id,
              categoryId: '',
              date,
              note: userText.trim().slice(0, 100),
            },
          },
        ],
      };
    }
  }

  // 3. Internal transfer: "chuyển 3tr từ ngân hàng chính sang momo"
  if (/\b(chuyen|rut|nap)\b/.test(norm) && /\b(sang|qua|toi|den|vao)\b/.test(norm)) {
    const parts = norm.split(/\b(?:sang|qua|toi|den|vao)\b/);
    const srcText = parts[0] || norm;
    const dstText = parts.slice(1).join(' ');
    const src = matchWalletFromText(srcText, wallets);
    const dst = matchWalletFromText(dstText, wallets, src?.id);
    if (src && dst && src.id !== dst.id && dst.type !== 'credit') {
      return {
        engine: 'local',
        reply: `Tôi đã nhận diện lệnh **Chuyển khoản nội bộ**: **${formatVND(parsedAmt.amount)}** từ **${src.name}** → **${dst.name}** (giữ nguyên Tổng Tài Sản Ròng). Xác nhận bên dưới:`,
        actions: [
          {
            id: makeActionId('act_trf'),
            type: 'add_transaction',
            title: `Chuyển khoản nội bộ`,
            summary: `${formatVND(parsedAmt.amount)} • ${src.name} → ${dst.name} • ${formatDateVN(date)}`,
            confidence: 'high',
            payload: {
              kind: 'transfer',
              amount: parsedAmt.amount,
              walletId: src.id,
              toWalletId: dst.id,
              categoryId: '',
              date,
              note: `Chuyển ${src.name} → ${dst.name}`,
            },
          },
        ],
      };
    }
  }

  return null;
}

/**
 * Answers financial Q&A directly from live overview & cryptoMetrics.
 */
function answerFinancialQuestion(userText, state, overview) {
  const norm = normalizeVi(userText);

  if (/\b(crypto|coin|btc|eth|usdt|danh muc crypto)\b/.test(norm) && /\b(bao nhieu|tong|loi|lo|pnl|xem|hien tai|tinh hinh)\b/.test(norm)) {
    const cm = overview?.cryptoMetrics;
    if (!cm || !cm.hasHoldings) {
      return {
        engine: 'local',
        reply: 'Danh mục Crypto của bạn hiện chưa có số dư coin nào. Bạn có thể gửi ảnh chụp lệnh sàn hoặc gõ ví dụ *"mua 0.05 BTC giá 48000 trên Bitget"* ngay tại đây!',
        actions: [],
        quickReplies: ['Mua 0.05 BTC giá 48000 trên Bitget'],
      };
    }
    const coinLines = cm.coins
      .filter((c) => c.quantity > 0)
      .slice(0, 6)
      .map(
        (c) =>
          `• **${c.symbol}**: ${formatCoinQty(c.quantity)} ≈ **${formatUsdt(c.valueUsdt)} USDT** (${formatVND(c.valueVnd)})`
      )
      .join('\n');
    return {
      engine: 'local',
      reply: `**Danh mục Crypto (Giá TB 5 sàn CEX):**\n• Tổng giá trị: **${formatUsdt(cm.totalValueUsdt)} USDT** (≈ **${formatVND(cm.totalValueVnd)}**)\n• Lãi/Lỗ tạm tính: **${cm.totalUnrealizedPnlUsdt >= 0 ? '+' : ''}${formatUsdt(cm.totalUnrealizedPnlUsdt)} USDT** (${cm.totalPnlPct >= 0 ? '+' : ''}${cm.totalPnlPct}%)\n• Tỷ giá quy đổi: **1 USDT = ${formatVND(cm.usdtVndRate)}**\n\n${coinLines}`,
      actions: [],
      quickReplies: ['Tổng tài sản hiện tại', 'Tìm biến động lớn nhất trên biểu đồ'],
    };
  }

  if (/\b(so du|cac vi|tung vi|ngan hang|the tin dung)\b/.test(norm)) {
    const lines = (state?.wallets || [])
      .map((w) =>
        w.type === 'credit'
          ? `• **${w.name}**: Dư nợ **${formatVND(w.currentDebt || 0)}** / Hạn mức ${formatVND(w.creditLimit || 0)}`
          : `• **${w.name}**: **${formatVND(w.balance || 0)}**`
      )
      .join('\n');
    return {
      engine: 'local',
      reply: `**Số dư các tài khoản & ví hiện tại:**\n${lines}\n\nTổng tiền thanh khoản: **${formatVND(overview?.liquidCash || 0)}**`,
      actions: [],
      quickReplies: ['Tổng tài sản hiện tại', 'Chi tiêu kỳ này bao nhiêu?'],
    };
  }

  if (/\b(chi tieu|thu chi|tieu bao nhieu|dong tien|ky nay|thang nay)\b/.test(norm)) {
    return {
      engine: 'local',
      reply: `**Tình hình dòng tiền ${overview?.window?.label || 'kỳ hiện tại'}:**\n• Tổng Thu (Inflow): **${formatVND(overview?.cycleIncome || 0)}**\n• Tổng Chi (Outflow): **${formatVND(overview?.cycleExpense || 0)}**\n• Chênh lệch ròng: **${formatVND(overview?.cycleNetCashflow || 0, { showSign: true })}**\n• Tỷ lệ tiết kiệm: **${overview?.savingsRate || 0}%**`,
      actions: [],
      quickReplies: ['Tổng tài sản hiện tại', 'Tìm biến động lớn nhất trên biểu đồ'],
    };
  }

  if (/\b(cong no|du an|cho vay|chua thu|phai thu|ai no|no minh)\b/.test(norm)) {
    const unpaidProjects = (overview?.sideProjectsSummary || []).filter(
      (p) => p.metrics.remainingAmount > 0
    );
    const openLoans = (overview?.debtsSummary || []).filter(
      (d) => d.type === 'receivable' && d.metrics.remainingAmount > 0
    );
    const prjLines = unpaidProjects
      .slice(0, 5)
      .map(
        (p) =>
          `• **${p.name}**: Còn chưa thu **${formatVND(p.metrics.remainingAmount)}** (Đã thu ${p.metrics.receivedPercent}% • Công việc ${p.metrics.workProgress}%)`
      )
      .join('\n');
    const loanLines = openLoans
      .slice(0, 5)
      .map(
        (d) =>
          `• **${d.person}**${d.title ? ` (${d.title})` : ''}: Còn chưa thu **${formatVND(d.metrics.remainingAmount)}** (Đã thu ${d.metrics.settledPercent}%)`
      )
      .join('\n');

    return {
      engine: 'local',
      reply: `**Tổng Công Nợ & Dự Án Còn Chưa Thu: ${formatVND(overview?.totalPendingReceivables || 0)}**\n• Dự án chưa thu: **${formatVND(overview?.sideProjectsReceivableTotal || 0)}** (${unpaidProjects.length} dự án)\n• Cho vay chưa thu: **${formatVND(overview?.receivableRemaining || 0)}** (${openLoans.length} khoản)\n• Mình đang đi vay: **${formatVND(overview?.payableRemaining || 0)}**${prjLines ? `\n\n**Dự án đang chờ thu:**\n${prjLines}` : ''}${loanLines ? `\n\n**Cho vay đang chờ thu:**\n${loanLines}` : ''}`,
      actions: [],
      quickReplies: ['Tổng tài sản hiện tại', 'Số dư các ví'],
    };
  }

  if (/\b(tong tai san|net worth|tai san rong|hien co bao nhieu|bao nhieu tien|tinh hinh tai chinh|tong quan)\b/.test(norm)) {
    const topSlices = (overview?.assetAllocationSummary || overview?.assetAllocation || [])
      .slice(0, 6)
      .map((s) => `• **${s.label}**: ${formatVND(s.valueVnd)} (${s.percent}%)`)
      .join('\n');
    return {
      engine: 'local',
      reply: `**Tổng Tài Sản Ròng (Net Worth): ${formatVND(overview?.netWorth || 0)}**\n• Thanh khoản Ngân hàng & Ví: **${formatVND(overview?.liquidCash || 0)}**\n• Tiết kiệm & Đầu tư (+Crypto): **${formatVND(overview?.investmentTotalValue || 0)}**\n• Công nợ phải thu (+Dự án chờ thu): **${formatVND(overview?.totalPendingReceivables || 0)}**\n• Nợ thẻ & Phải trả: **${formatVND(overview?.totalLiabilities || 0)}**${topSlices ? `\n\n**Phân bổ nhóm tài sản:**\n${topSlices}` : ''}`,
      actions: [],
      quickReplies: ['Công nợ & Dự án chưa thu hiện tại', 'Số dư các ví', 'Danh mục Crypto hiện tại'],
    };
  }

  return null;
}

/**
 * Engine A — Built-in Local Smart Vietnamese Assistant (100% private, zero API key required).
 */
export function runLocalAssistant({
  text = '',
  ocrText = '',
  state,
  overview,
  marketCtx = {},
  pendingActions = [],
}) {
  const cleanText = String(text || '').trim();
  const cleanOcr = String(ocrText || '').trim();

  // 1. If an image was scanned with local OCR, prioritize image classification
  if (cleanOcr) {
    return {
      engine: 'local',
      ocrText: cleanOcr,
      ...parseFinancialImageText(cleanOcr, state, marketCtx, cleanText),
    };
  }

  if (!cleanText) {
    return {
      engine: 'local',
      reply: 'Bạn hãy gửi **ảnh chụp giao dịch / lệnh sàn** hoặc gõ câu lệnh (ví dụ: *"ăn trưa 65k momo"*, *"tìm cây -25tr và xóa"*, *"mua 0.05 btc giá 48000 bitget"*).',
      actions: [],
    };
  }

  const norm = normalizeVi(cleanText);

  // 2. Follow-up quick confirmation on pending actions ("ok", "xác nhận", "lưu đi", "xóa cái số 1")
  if (pendingActions && pendingActions.length > 0) {
    const pickIdxMatch = norm.match(/\b(?:xoa|luu|chon|ok|xac nhan|thuc hien)\s*(?:cai|muc|so|#)?\s*(\d+)\b/);
    const confirmAll = /^(ok|oke|okay|dong y|xac nhan|luu|luu di|luu ngay|xoa di|xoa ngay|thuc hien|chot|duyet|yes)$/.test(
      norm
    );
    if (pickIdxMatch || confirmAll) {
      const idx = pickIdxMatch ? Math.max(0, Number(pickIdxMatch[1]) - 1) : 0;
      const chosen = pendingActions[idx];
      if (chosen) {
        return {
          engine: 'local',
          autoExecuteActionId: chosen.id,
          reply: `Đang thực hiện ngay: **${chosen.title}**...`,
          actions: [],
        };
      }
    }
  }

  // 3. Forensic Search / Chart Anomaly Diagnosis / Past Deletion
  const isSearchOrDelete =
    /\b(xoa|go bo|huy bo|bo lenh|bo giao dich|tim|tra cuu|tai sao|vi sao|nguyen nhan|ly do|cay|nen|cot|dot bien|bat thuong|bi am|sai lech)\b/.test(
      norm
    ) && !/\b(mua cay|an cay|cay xanh)\b/.test(norm);

  if (isSearchOrDelete) {
    return diagnoseAndFindPastEvents(cleanText, state, marketCtx);
  }

  // 4. Financial Q&A / Live Summary
  const qa = answerFinancialQuestion(cleanText, state, overview);
  if (qa) return qa;

  // 5. Natural Crypto Buy/Sell Command
  const cryptoRes = parseNaturalCryptoCommand(cleanText, state, marketCtx);
  if (cryptoRes) return cryptoRes;

  // 6. Transfer / Savings / Credit Card Payment Command
  const transferRes = parseTransferOrSavingsCommand(cleanText, state);
  if (transferRes) return transferRes;

  // 7. Standard Income / Expense Natural Vietnamese Command
  const date = parseNaturalDate(cleanText) || getTodayISO();
  const textWithoutDate = cleanText
    .replace(/\b(hôm qua|hom qua|hôm kia|hom kia|hôm nay|hom nay)\b/gi, '')
    .replace(/\b(ngày\s+)?\d{1,2}[/.-]\d{1,2}(?:[/.-]20\d{2})?\b/gi, '')
    .trim();

  const parsedQuick = parseQuickCommand(textWithoutDate, state);
  if (parsedQuick && parsedQuick.amount > 0) {
    // Refine wallet & category with extended assistant dictionaries
    const matchedW = matchWalletFromText(textWithoutDate, state?.wallets || []);
    const finalWalletId = matchedW?.id || parsedQuick.walletId;
    const finalWalletName = matchedW?.name || parsedQuick.walletName;
    const isIncomeCue = /\b(nhan|duoc tra|thu duoc|luong|thuong|tien ve|hoan tien|freelance|lai)\b/.test(norm);
    const kind = parsedQuick.kind === 'income' || isIncomeCue ? 'income' : 'expense';
    const matchedCat = classifyCategoryFromText(textWithoutDate, kind, state?.categories || []);
    const finalCatId = matchedCat?.id || parsedQuick.categoryId;
    const finalCatName = matchedCat?.name || parsedQuick.categoryName;

    return {
      engine: 'local',
      reply: `Tôi đã hiểu và phân loại giao dịch: **${kind === 'income' ? 'Thu nhập (+)' : 'Chi tiêu (-)'} ${formatVND(parsedQuick.amount)}** • Mục **${finalCatName}** • Ví **${finalWalletName}** (${formatDateVN(date)}). Bạn kiểm tra nhanh và bấm **Xác nhận Lưu**:`,
      actions: [
        {
          id: makeActionId('act_tx'),
          type: 'add_transaction',
          title: `${kind === 'income' ? 'Thu nhập' : 'Chi tiêu'} • ${finalCatName}`,
          summary: `${formatVND(parsedQuick.amount)} • ${finalWalletName} • ${formatDateVN(date)}`,
          confidence: 'high',
          payload: {
            kind,
            amount: parsedQuick.amount,
            walletId: finalWalletId,
            toWalletId: '',
            categoryId: finalCatId,
            date,
            note: parsedQuick.note,
          },
        },
      ],
      quickReplies: ['Lưu giao dịch này', 'Tổng tài sản hiện tại'],
    };
  }

  // 8. Helpful fallback guide
  return {
    engine: 'local',
    reply:
      'Tôi có thể giúp bạn 4 việc chính ngay lập tức:\n1. **Đọc ảnh chụp giao dịch ngân hàng / MoMo / hóa đơn**: Bấm nút **📷 Ảnh** (hoặc dán `Ctrl+V`) để tôi tự phân loại dòng tiền & chọn đúng ví.\n2. **Đọc ảnh lệnh hoặc ghi lệnh Crypto**: Ví dụ *"Mua 0.05 BTC giá 48000 trên Bitget"* hoặc gửi ảnh lệnh sàn.\n3. **Ghi thu chi bằng văn bản**: Ví dụ *"Ăn trưa 65k bằng MoMo hôm qua"*, *"Nhận lương 22tr VCB"*, *"Chuyển 5tr từ VCB sang MoMo"*.\n4. **Truy tìm & xóa lệnh quá khứ / cây nến bất thường**: Ví dụ *"Tìm cây -25tr và xóa nguyên nhân"* hoặc *"Tìm biến động lớn nhất"*.',
    actions: [],
    quickReplies: [
      'Tìm cây -25tr và xóa nguyên nhân',
      'Biến động lớn nhất trên biểu đồ',
      'Tổng tài sản hiện tại',
      'Ăn trưa 65k bằng MoMo',
    ],
  };
}

/**
 * Engine B — Optional Multimodal Gemini Vision & Reasoning Assistant (BYO encrypted Gemini API Key).
 * Sends compact financial schema + image directly from browser to Google Gemini REST API
 * using `x-goog-api-key` header (CORS-verified), then strictly validates returned actions.
 */
export async function runGeminiAssistant({
  text = '',
  imageBase64 = '',
  imageMimeType = 'image/jpeg',
  state,
  overview,
  marketCtx = {},
  aiConfig = {},
}) {
  const apiKey = String(aiConfig?.apiKey || '').trim();
  if (!apiKey) {
    throw new Error('MISSING_GEMINI_KEY');
  }
  const model = aiConfig?.model || 'gemini-2.5-flash';
  const today = getTodayISO();

  const { events, dailyBreakdown } = inspectChartEvents(state, 'all_networth', marketCtx);

  // Compact context so Gemini knows exact valid IDs in the user's vault
  const contextPayload = {
    today,
    wallets: (state?.wallets || []).map((w) => ({
      id: w.id,
      name: w.name,
      type: w.type,
      aliases: w.aliases || [],
      balance: w.type === 'credit' ? -(w.currentDebt || 0) : w.balance || 0,
    })),
    categories: (state?.categories || []).map((c) => ({
      id: c.id,
      name: c.name,
      type: c.type,
    })),
    investments: (state?.investments || []).map((i) => ({
      id: i.id,
      name: i.name,
      currentValue: i.currentValue || 0,
    })),
    cryptoCoins: (overview?.cryptoMetrics?.coins || []).map((c) => ({
      symbol: c.symbol,
      quantity: c.quantity,
      livePriceUsdt: c.livePriceUsdt,
    })),
    usdtVndRate: overview?.cryptoMetrics?.usdtVndRate || marketCtx?.liveUsdtVndRate || 26100,
    summary: {
      netWorthVnd: overview?.netWorth || 0,
      liquidCashVnd: overview?.liquidCash || 0,
      investmentTotalVnd: overview?.investmentTotalValue || 0,
      cycleIncomeVnd: overview?.cycleIncome || 0,
      cycleExpenseVnd: overview?.cycleExpense || 0,
    },
    recentAndLargestEvents: [
      ...events.slice(0, 20),
      ...events
        .filter((e) => e.affectsChart && !e.opening)
        .sort((a, b) => Math.abs(b.deltaVnd) - Math.abs(a.deltaVnd))
        .slice(0, 15),
    ]
      .filter((ev, idx, arr) => arr.findIndex((x) => x.eventType === ev.eventType && x.id === ev.id) === idx)
      .slice(0, 35)
      .map((ev) => ({
        eventType: ev.eventType,
        id: ev.id,
        parentId: ev.parentId || '',
        date: ev.date,
        deltaVnd: ev.deltaVnd,
        signedAmountVnd: ev.signedAmountVnd,
        title: ev.title,
        subtitle: ev.subtitle,
      })),
    dailyChartDeltas: dailyBreakdown.slice(0, 15).map((d) => ({
      date: d.date,
      netDeltaVnd: d.netDeltaVnd,
      eventIds: d.events.map((e) => `${e.eventType}:${e.id}`),
    })),
  };

  const systemInstruction = `Bạn là Trợ lý AI chuyên gia cho ứng dụng "Sổ Tài Chính Cá Nhân" (tiếng Việt).
Nhiệm vụ của bạn:
1. Đọc hiểu ảnh chụp màn hình ngân hàng (Vietcombank, Techcombank, MB, BIDV, MoMo, ZaloPay...), hóa đơn mua hàng, hoặc ảnh chụp lệnh sàn Crypto (Bitget, Binance, OKX, Gate.io, Bybit...) cùng yêu cầu văn bản của người dùng.
2. Tự phân loại chính xác giao dịch (expense / income / transfer / card_payment / investment_in / investment_out), chọn đúng walletId và categoryId có sẵn trong CONTEXT.
3. Khi người dùng tìm hoặc muốn xóa nguyên nhân gây biến động quá khứ (ví dụ: "tìm cây -25tr và xóa"), hãy đối chiếu cả "recentAndLargestEvents" lẫn "dailyChartDeltas" để chỉ ra đúng event (transaction, wallet_history, investment_valuation, hoặc crypto_trade) và trả về action xóa đúng ID.
4. Trả lời NGẮN GỌN, rõ ràng bằng tiếng Việt dưới dạng JSON thuần khớp schema sau:
{
  "reply": "Câu trả lời thân thiện tiếng Việt (dùng markdown **in đậm** cho số tiền/tên ví)",
  "actions": [
    {
      "type": "add_transaction | add_crypto_trade | delete_transaction | delete_crypto_trade | delete_wallet_history | delete_investment_history | update_transaction",
      "title": "Tiêu đề ngắn",
      "summary": "Tóm tắt 1 dòng",
      "impactLabel": "Mô tả tác động lên ví/biểu đồ",
      "payload": { ... }
    }
  ],
  "quickReplies": ["Gợi ý 1", "Gợi ý 2"]
}

Quy tắc payload bắt buộc:
- add_transaction: { kind, amount (số nguyên VND > 0), walletId, toWalletId (nếu transfer/card_payment), categoryId, linkedEntityId (nếu investment_in/out), date (YYYY-MM-DD), note }
- add_crypto_trade: { symbol (UPPERCASE), side ("buy"|"sell"), quantity (number), priceUsdt (number), feeUsdt (number), exchange, date (YYYY-MM-DD), time ("HH:mm"), deductUsdt (boolean), note }
- delete_transaction: { txId } (phải có thật trong recentAndLargestEvents!)
- delete_crypto_trade: { tradeId } (phải có thật!)
- delete_wallet_history: { walletId, historyId, revertBalance (boolean) } (phải có thật!)
- delete_investment_history: { investmentId, historyId, revertValue (boolean) } (phải có thật!)
- update_transaction: { txId, patch: { amount?, walletId?, categoryId?, date?, note?, kind? } }

CONTEXT TÀI CHÍNH HIỆN TẠI:
${JSON.stringify(contextPayload)}`;

  const parts = [];
  if (imageBase64) {
    parts.push({
      inlineData: {
        mimeType: imageMimeType || 'image/jpeg',
        data: imageBase64,
      },
    });
  }
  parts.push({
    text: text.trim() || 'Hãy đọc ảnh này, phân loại giao dịch / lệnh Crypto và đề xuất cập nhật vào đúng ví hoặc danh mục.',
  });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25000);
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents: [{ role: 'user', parts }],
          generationConfig: {
            temperature: 0.15,
            responseMimeType: 'application/json',
          },
        }),
        signal: controller.signal,
      }
    );

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      throw new Error(`GEMINI_HTTP_${res.status}:${errBody.slice(0, 120)}`);
    }

    const data = await res.json();
    const rawJson = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const parsed = JSON.parse(rawJson);

    // Strictly validate & sanitize every returned action against actual state IDs
    const validWalletIds = new Set((state?.wallets || []).map((w) => w.id));
    const validCatIds = new Set((state?.categories || []).map((c) => c.id));
    const validTxIds = new Set((state?.transactions || []).map((t) => t.id));
    const validTradeIds = new Set((state?.cryptoPortfolio?.trades || []).map((t) => t.id));
    const defaultWalletId = state?.wallets?.find((w) => w.type !== 'credit')?.id || state?.wallets?.[0]?.id || '';

    const sanitizedActions = [];
    for (const rawAct of Array.isArray(parsed.actions) ? parsed.actions : []) {
      const t = rawAct?.type;
      const p = rawAct?.payload || {};

      if (t === 'add_transaction') {
        const amt = Math.round(Number(p.amount) || 0);
        const kind = p.kind || 'expense';
        const walletId = validWalletIds.has(p.walletId) ? p.walletId : defaultWalletId;
        const toWalletId = validWalletIds.has(p.toWalletId) ? p.toWalletId : '';
        const catId = validCatIds.has(p.categoryId)
          ? p.categoryId
          : classifyCategoryFromText(p.note || '', kind, state?.categories || [])?.id || '';
        sanitizedActions.push({
          id: makeActionId('act_g_tx'),
          type: 'add_transaction',
          title: rawAct.title || 'Ghi giao dịch mới',
          summary: rawAct.summary || `${formatVND(amt)}`,
          impactLabel: rawAct.impactLabel || '',
          confidence: amt > 0 ? 'high' : 'medium',
          payload: {
            kind,
            amount: amt || '',
            walletId,
            toWalletId,
            categoryId: kind === 'transfer' || kind === 'card_payment' ? '' : catId,
            linkedEntityId: p.linkedEntityId || '',
            date: p.date || today,
            note: String(p.note || '').slice(0, 140),
          },
        });
      } else if (t === 'add_crypto_trade') {
        const sym = String(p.symbol || 'BTC').toUpperCase().replace(/[^A-Z0-9]/g, '');
        sanitizedActions.push({
          id: makeActionId('act_g_ct'),
          type: 'add_crypto_trade',
          title: rawAct.title || `Lệnh ${p.side === 'sell' ? 'BÁN' : 'MUA'} ${sym}`,
          summary: rawAct.summary || `${p.quantity || ''} ${sym} @ ${p.priceUsdt || ''} USDT`,
          impactLabel: rawAct.impactLabel || '',
          confidence: Number(p.quantity) > 0 && Number(p.priceUsdt) > 0 ? 'high' : 'medium',
          payload: {
            symbol: sym,
            side: p.side === 'sell' ? 'sell' : 'buy',
            quantity: Number(p.quantity) || '',
            priceUsdt: Number(p.priceUsdt) || '',
            feeUsdt: Math.max(0, Number(p.feeUsdt) || 0),
            exchange: p.exchange || 'Bitget',
            date: p.date || today,
            time: p.time || '12:00',
            deductUsdt: Boolean(p.deductUsdt),
            note: String(p.note || '').slice(0, 140),
          },
        });
      } else if (t === 'delete_transaction' && validTxIds.has(p.txId)) {
        const ev = events.find((e) => e.eventType === 'transaction' && e.id === p.txId);
        if (ev) sanitizedActions.push(buildDeleteActionFromEvent(ev));
      } else if (t === 'delete_crypto_trade' && validTradeIds.has(p.tradeId)) {
        const ev = events.find((e) => e.eventType === 'crypto_trade' && e.id === p.tradeId);
        if (ev) sanitizedActions.push(buildDeleteActionFromEvent(ev));
      } else if (t === 'delete_wallet_history') {
        const ev = events.find(
          (e) => e.eventType === 'wallet_history' && e.parentId === p.walletId && e.id === p.historyId
        );
        if (ev) {
          const built = buildDeleteActionFromEvent(ev);
          if (typeof p.revertBalance === 'boolean') {
            built.payload.revertBalance = p.revertBalance;
          }
          sanitizedActions.push(built);
        }
      } else if (t === 'delete_investment_history') {
        const ev = events.find(
          (e) =>
            e.eventType === 'investment_valuation' &&
            e.parentId === p.investmentId &&
            e.id === p.historyId
        );
        if (ev) {
          const built = buildDeleteActionFromEvent(ev);
          if (typeof p.revertValue === 'boolean') {
            built.payload.revertValue = p.revertValue;
          }
          sanitizedActions.push(built);
        }
      } else if (t === 'update_transaction' && validTxIds.has(p.txId)) {
        sanitizedActions.push({
          id: makeActionId('act_g_upd'),
          type: 'update_transaction',
          title: rawAct.title || 'Cập nhật giao dịch cũ',
          summary: rawAct.summary || '',
          impactLabel: rawAct.impactLabel || '',
          confidence: 'high',
          payload: {
            txId: p.txId,
            patch: p.patch || {},
          },
        });
      }
    }

    return {
      engine: 'gemini',
      reply: String(parsed.reply || 'Tôi đã phân tích xong yêu cầu của bạn.'),
      actions: sanitizedActions,
      quickReplies: Array.isArray(parsed.quickReplies) ? parsed.quickReplies.slice(0, 4) : [],
    };
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Pure dispatcher that applies a confirmed assistant action to `financeState`.
 */
export function executeAssistantAction(state, action, overridePayload = null) {
  if (!state || !action) return state;
  const payload = overridePayload ? { ...action.payload, ...overridePayload } : action.payload || {};

  switch (action.type) {
    case 'add_transaction':
      return addTransaction(state, {
        kind: payload.kind || 'expense',
        amount: Math.round(Number(payload.amount) || 0),
        walletId: payload.walletId,
        toWalletId: payload.toWalletId || '',
        categoryId: payload.categoryId || '',
        linkedEntityId: payload.linkedEntityId || '',
        date: payload.date || getTodayISO(),
        note: payload.note || '',
      });

    case 'update_transaction':
      return updateTransaction(state, payload.txId, payload.patch || {});

    case 'delete_transaction':
      return deleteTransaction(state, payload.txId);

    case 'add_crypto_trade':
      return upsertCryptoTrade(state, {
        symbol: payload.symbol,
        side: payload.side || 'buy',
        quantity: Number(payload.quantity) || 0,
        priceUsdt: Number(payload.priceUsdt) || 0,
        feeUsdt: Math.max(0, Number(payload.feeUsdt) || 0),
        exchange: payload.exchange || 'Bitget',
        date: payload.date || getTodayISO(),
        time: payload.time || '12:00',
        deductUsdt: Boolean(payload.deductUsdt),
        note: payload.note || '',
        screenshotThumb: payload.screenshotThumb || '',
        ocrRawText: payload.ocrRawText || '',
      });

    case 'delete_crypto_trade':
      return deleteCryptoTrade(state, payload.tradeId);

    case 'delete_wallet_history':
      return deleteWalletHistoryEntry(state, payload.walletId, payload.historyId, {
        revertBalance: Boolean(payload.revertBalance),
      });

    case 'delete_investment_history':
      return deleteInvestmentHistoryEntry(state, payload.investmentId, payload.historyId, {
        revertValue: Boolean(payload.revertValue),
      });

    default:
      return state;
  }
}
