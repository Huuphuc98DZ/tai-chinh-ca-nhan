export function normalizeVi(input) {
  return String(input || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/\s+/g, ' ')
    .trim();
}

export function formatVND(amount, options = {}) {
  const { masked = false, showSign = false, compact = false } = options;
  if (masked) {
    return '•••••••• ₫';
  }
  const num = Math.round(Number(amount) || 0);
  const abs = Math.abs(num);
  const sign = num < 0 ? '-' : showSign && num > 0 ? '+' : '';

  if (compact && abs >= 1_000_000_000) {
    const val = (abs / 1_000_000_000).toFixed(2).replace(/\.?0+$/, '');
    return `${sign}${val.replace('.', ',')} tỷ`;
  }
  if (compact && abs >= 1_000_000) {
    const val = (abs / 1_000_000).toFixed(2).replace(/\.?0+$/, '');
    return `${sign}${val.replace('.', ',')} tr`;
  }
  const formatted = abs.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${sign}${formatted} ₫`;
}

export function parseShorthandAmount(token) {
  if (!token) return null;
  const clean = normalizeVi(token).replace(/^\+|-/, '');

  // Pattern 1: "1tr5", "1m25", "2cu5" -> 1.500.000, 1.250.000, 2.500.000
  const splitMillion = clean.match(/^(\d+)(?:tr|trieu|m|cu)(\d+)$/);
  if (splitMillion) {
    const whole = Number(splitMillion[1]);
    const fracStr = splitMillion[2];
    const frac = Number(`0.${fracStr}`);
    return Math.round((whole + frac) * 1_000_000);
  }

  // Pattern 2: "25tr", "2.5tr", "2,5trieu", "35k", "35.5k", "50ng", "1.2ty"
  const unitMatch = clean.match(/^(\d+(?:[.,]\d+)?)\s*(ty|ti|tr|trieu|m|cu|k|ng|nghin|d|đ|vnd)$/);
  if (unitMatch) {
    const base = Number(unitMatch[1].replace(',', '.'));
    if (Number.isNaN(base)) return null;
    const unit = unitMatch[2];
    if (unit === 'ty' || unit === 'ti') return Math.round(base * 1_000_000_000);
    if (['tr', 'trieu', 'm', 'cu'].includes(unit)) return Math.round(base * 1_000_000);
    if (['k', 'ng', 'nghin'].includes(unit)) return Math.round(base * 1_000);
    return Math.round(base);
  }

  // Pattern 3: formatted VND with thousand separators "1.500.000" or "45.000" or raw integer "45000"
  if (/^\d{1,3}(?:[.,]\d{3})+$/.test(clean)) {
    return Number(clean.replace(/[.,]/g, ''));
  }
  if (/^\d+$/.test(clean)) {
    const raw = Number(clean);
    if (raw === 0) return 0;
    // In daily VND quick input, bare 1..999 like "cafe 35" means 35.000 ₫
    return raw < 1000 ? raw * 1000 : raw;
  }
  return null;
}

export function parseQuickCommand(rawText, state) {
  const text = String(rawText || '').trim();
  if (!text) return null;

  const wallets = state?.wallets || [];
  const categories = state?.categories || [];

  const explicitIncome = text.startsWith('+');
  const explicitExpense = text.startsWith('-');

  // Tokenize preserving original words while inspecting normalized forms
  const rawTokens = text.replace(/^[+-]\s*/, '').split(/\s+/);
  let detectedAmount = null;
  let amountTokenIndex = -1;

  // Check two-word unit forms first (e.g. "25 triệu", "50 nghìn")
  for (let i = 0; i < rawTokens.length - 1; i += 1) {
    const combined = `${rawTokens[i]}${rawTokens[i + 1]}`;
    if (/^\d+(?:[.,]\d+)?(?:ty|ti|tr|trieu|k|ng|nghin)$/i.test(normalizeVi(combined))) {
      const parsed = parseShorthandAmount(combined);
      if (parsed && parsed > 0) {
        detectedAmount = parsed;
        rawTokens.splice(i, 2);
        amountTokenIndex = i;
        break;
      }
    }
  }

  if (detectedAmount === null) {
    for (let i = 0; i < rawTokens.length; i += 1) {
      const parsed = parseShorthandAmount(rawTokens[i]);
      if (parsed && parsed > 0) {
        detectedAmount = parsed;
        amountTokenIndex = i;
        break;
      }
    }
    if (amountTokenIndex !== -1) {
      rawTokens.splice(amountTokenIndex, 1);
    }
  }

  if (!detectedAmount || detectedAmount <= 0) {
    return null;
  }

  let remainingText = rawTokens.join(' ').trim();
  const normalizedRemaining = normalizeVi(remainingText);

  // Detect Wallet by matching aliases / wallet names (longest alias first)
  let matchedWallet = null;
  let matchedAliasNorm = '';
  for (const w of wallets) {
    const candidates = [w.name, ...(w.aliases || [])].map(normalizeVi).filter(Boolean);
    for (const alias of candidates) {
      const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(`(?:^|\\s)${escaped}(?:$|\\s)`);
      if (regex.test(normalizedRemaining) && alias.length > matchedAliasNorm.length) {
        matchedWallet = w;
        matchedAliasNorm = alias;
      }
    }
  }

  // Strip matched wallet alias from the end or body of note cleanly
  if (matchedWallet && matchedAliasNorm) {
    const words = remainingText.split(/\s+/);
    const normWords = words.map(normalizeVi);
    const aliasParts = matchedAliasNorm.split(' ');
    for (let i = words.length - aliasParts.length; i >= 0; i -= 1) {
      const slice = normWords.slice(i, i + aliasParts.length).join(' ');
      if (slice === matchedAliasNorm) {
        words.splice(i, aliasParts.length);
        remainingText = words.join(' ').trim();
        break;
      }
    }
  }

  const defaultWallet =
    matchedWallet ||
    wallets.find((w) => w.type !== 'credit') ||
    wallets[0] ||
    null;

  // Detect Category & Income/Expense Kind using full remaining text before wallet token removal
  const normForCat = `${normalizedRemaining} ${normalizeVi(remainingText)}`.trim();
  let matchedCategory = null;
  let longestKeywordLen = 0;

  for (const cat of categories) {
    if (explicitIncome && cat.type !== 'income') continue;
    if (explicitExpense && cat.type !== 'expense') continue;
    const candidates = [cat.name, ...(cat.keywords || [])].map(normalizeVi).filter(Boolean);
    for (const kw of candidates) {
      const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(`(?:^|\\s)${escaped}(?:$|\\s)`);
      if (regex.test(normForCat) && kw.length > longestKeywordLen) {
        matchedCategory = cat;
        longestKeywordLen = kw.length;
      }
    }
  }

  let kind = 'expense';
  if (explicitIncome) {
    kind = 'income';
  } else if (explicitExpense) {
    kind = 'expense';
  } else if (matchedCategory?.type === 'income') {
    kind = 'income';
  }

  if (!matchedCategory) {
    matchedCategory =
      categories.find((c) => c.type === kind) ||
      categories[0] ||
      null;
  }

  const finalNote = remainingText || matchedCategory?.name || (kind === 'income' ? 'Thu nhập' : 'Chi tiêu');

  return {
    kind,
    amount: detectedAmount,
    walletId: defaultWallet?.id || '',
    walletName: defaultWallet?.name || '',
    categoryId: matchedCategory?.id || '',
    categoryName: matchedCategory?.name || '',
    note: finalNote.charAt(0).toUpperCase() + finalNote.slice(1),
  };
}
