import { computeCryptoPortfolioMetrics } from './cryptoEngine.js';

function makeId(prefix = 'id') {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function formatDateYMD(year, month1Based, day) {
  return `${year}-${pad2(month1Based)}-${pad2(day)}`;
}

function formatDateDMY(ymd) {
  const [y, m, d] = String(ymd || '').split('-');
  if (!y || !m || !d) return ymd;
  return `${d}/${m}/${y}`;
}

function daysInMonth(year, month1Based) {
  return new Date(year, month1Based, 0).getDate();
}

export function getTodayISO() {
  const now = new Date();
  return formatDateYMD(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

export function getCycleWindow(referenceDateISO, cycleStartDay = 1) {
  const startDay = Math.max(1, Math.min(28, Number(cycleStartDay) || 1));
  const refStr = referenceDateISO || getTodayISO();
  const [yStr, mStr, dStr] = refStr.split('-');
  let year = Number(yStr);
  let month = Number(mStr);
  const day = Number(dStr);

  if (startDay === 1) {
    const endDay = daysInMonth(year, month);
    const startDate = formatDateYMD(year, month, 1);
    const endDate = formatDateYMD(year, month, endDay);
    return {
      cycleKey: `${year}-${pad2(month)}`,
      label: `Tháng ${pad2(month)}/${year}`,
      subLabel: `01/${pad2(month)} - ${pad2(endDay)}/${pad2(month)}/${year}`,
      startDate,
      endDate,
    };
  }

  // Custom payday cycle (e.g. starts on 10th -> 10/MM to 09/MM+1)
  if (day < startDay) {
    month -= 1;
    if (month < 1) {
      month = 12;
      year -= 1;
    }
  }
  const startDate = formatDateYMD(year, month, startDay);
  let endYear = year;
  let endMonth = month + 1;
  if (endMonth > 12) {
    endMonth = 1;
    endYear += 1;
  }
  const endDate = formatDateYMD(endYear, endMonth, startDay - 1);
  return {
    cycleKey: `${year}-${pad2(month)}-D${pad2(startDay)}`,
    label: `Kỳ ${pad2(startDay)}/${pad2(month)} - ${pad2(startDay - 1)}/${pad2(endMonth)}`,
    subLabel: `${formatDateDMY(startDate)} - ${formatDateDMY(endDate)}`,
    startDate,
    endDate,
  };
}

export function shiftCycleDate(referenceDateISO, cycleStartDay = 1, deltaMonths = 0) {
  const win = getCycleWindow(referenceDateISO, cycleStartDay);
  const [y, m, d] = win.startDate.split('-').map(Number);
  const target = new Date(y, m - 1 + deltaMonths, d);
  return formatDateYMD(target.getFullYear(), target.getMonth() + 1, target.getDate());
}

export function isDateInWindow(dateISO, windowObj) {
  if (!dateISO || !windowObj) return false;
  return dateISO >= windowObj.startDate && dateISO <= windowObj.endDate;
}

function touchState(nextState) {
  return {
    ...nextState,
    revision: (Number(nextState.revision) || 1) + 1,
    updatedAt: new Date().toISOString(),
  };
}

function applyWalletDelta(wallets, walletId, delta, isCreditSpendOrRefund = false) {
  return wallets.map((w) => {
    if (w.id !== walletId) return w;
    if (w.type === 'credit') {
      if (isCreditSpendOrRefund) {
        // delta < 0 means spending (increases debt); delta > 0 means refund/payment (reduces debt)
        const nextDebt = Math.max(0, (Number(w.currentDebt) || 0) - delta);
        return { ...w, currentDebt: nextDebt };
      }
      const nextDebt = Math.max(0, (Number(w.currentDebt) || 0) + delta);
      return { ...w, currentDebt: nextDebt };
    }
    return { ...w, balance: (Number(w.balance) || 0) + delta };
  });
}

export function addTransaction(state, input) {
  const amount = Math.round(Number(input?.amount) || 0);
  if (amount <= 0) {
    throw new Error('INVALID_AMOUNT');
  }
  const kind = input.kind || 'expense';
  const date = input.date || getTodayISO();
  const tx = {
    id: input.id || makeId('tx'),
    kind,
    amount,
    date,
    createdAt: new Date().toISOString(),
    walletId: input.walletId || '',
    toWalletId: input.toWalletId || '',
    categoryId: input.categoryId || '',
    note: String(input.note || '').trim(),
    linkedEntityId: input.linkedEntityId || '',
    linkedSubId: input.linkedSubId || '',
  };

  let wallets = [...state.wallets];
  let investments = [...state.investments];

  if (kind === 'expense') {
    wallets = applyWalletDelta(wallets, tx.walletId, -amount, true);
  } else if (kind === 'income') {
    wallets = applyWalletDelta(wallets, tx.walletId, amount, true);
  } else if (kind === 'transfer') {
    if (!tx.walletId || !tx.toWalletId || tx.walletId === tx.toWalletId) {
      throw new Error('INVALID_TRANSFER_WALLETS');
    }
    wallets = applyWalletDelta(wallets, tx.walletId, -amount, false);
    wallets = applyWalletDelta(wallets, tx.toWalletId, amount, false);
  } else if (kind === 'card_payment') {
    if (!tx.walletId || !tx.toWalletId) {
      throw new Error('INVALID_CARD_PAYMENT');
    }
    wallets = applyWalletDelta(wallets, tx.walletId, -amount, false);
    wallets = wallets.map((w) =>
      w.id === tx.toWalletId
        ? { ...w, currentDebt: Math.max(0, (Number(w.currentDebt) || 0) - amount) }
        : w
    );
  } else if (kind === 'investment_in') {
    wallets = applyWalletDelta(wallets, tx.walletId, -amount, true);
    investments = investments.map((inv) => {
      if (inv.id !== tx.linkedEntityId) return inv;
      const nextPrincipal = (Number(inv.netPrincipal) || 0) + amount;
      const nextValue = (Number(inv.currentValue) || 0) + amount;
      return {
        ...inv,
        totalDeposited: (Number(inv.totalDeposited) || 0) + amount,
        netPrincipal: nextPrincipal,
        currentValue: nextValue,
        history: [
          {
            id: makeId('ivh'),
            txId: tx.id,
            date,
            type: 'deposit',
            amount,
            valueAfter: nextValue,
            principalAfter: nextPrincipal,
            note: tx.note || 'Nạp vốn đầu tư / tiết kiệm',
          },
          ...(inv.history || []),
        ],
      };
    });
  } else if (kind === 'investment_out') {
    wallets = applyWalletDelta(wallets, tx.walletId, amount, true);
    investments = investments.map((inv) => {
      if (inv.id !== tx.linkedEntityId) return inv;
      const nextPrincipal = Math.max(0, (Number(inv.netPrincipal) || 0) - amount);
      const nextValue = Math.max(0, (Number(inv.currentValue) || 0) - amount);
      return {
        ...inv,
        totalWithdrawn: (Number(inv.totalWithdrawn) || 0) + amount,
        netPrincipal: nextPrincipal,
        currentValue: nextValue,
        history: [
          {
            id: makeId('ivh'),
            txId: tx.id,
            date,
            type: 'withdraw',
            amount,
            valueAfter: nextValue,
            principalAfter: nextPrincipal,
            note: tx.note || 'Rút tiền về ví',
          },
          ...(inv.history || []),
        ],
      };
    });
  } else if (kind === 'debt_out') {
    wallets = applyWalletDelta(wallets, tx.walletId, -amount, true);
  } else if (kind === 'debt_in') {
    wallets = applyWalletDelta(wallets, tx.walletId, amount, true);
  }

  return touchState({
    ...state,
    wallets,
    investments,
    transactions: [tx, ...state.transactions],
  });
}

export function deleteTransaction(state, txId) {
  const tx = state.transactions.find((t) => t.id === txId);
  if (!tx) return state;

  const amount = Number(tx.amount) || 0;
  let wallets = [...state.wallets];
  let investments = [...state.investments];
  let sideProjects = [...state.sideProjects];
  let debts = [...state.debts];

  if (tx.kind === 'expense') {
    wallets = applyWalletDelta(wallets, tx.walletId, amount, true);
  } else if (tx.kind === 'income') {
    wallets = applyWalletDelta(wallets, tx.walletId, -amount, true);
    if (tx.linkedEntityId) {
      sideProjects = sideProjects.map((proj) =>
        proj.id === tx.linkedEntityId
          ? {
              ...proj,
              payments: (proj.payments || []).filter((p) => p.txId !== tx.id),
            }
          : proj
      );
    }
  } else if (tx.kind === 'transfer') {
    wallets = applyWalletDelta(wallets, tx.walletId, amount, false);
    wallets = applyWalletDelta(wallets, tx.toWalletId, -amount, false);
  } else if (tx.kind === 'card_payment') {
    wallets = applyWalletDelta(wallets, tx.walletId, amount, false);
    wallets = wallets.map((w) =>
      w.id === tx.toWalletId
        ? { ...w, currentDebt: (Number(w.currentDebt) || 0) + amount }
        : w
    );
  } else if (tx.kind === 'investment_in') {
    wallets = applyWalletDelta(wallets, tx.walletId, amount, true);
    investments = investments.map((inv) =>
      inv.id === tx.linkedEntityId
        ? {
            ...inv,
            totalDeposited: Math.max(0, (Number(inv.totalDeposited) || 0) - amount),
            netPrincipal: Math.max(0, (Number(inv.netPrincipal) || 0) - amount),
            currentValue: Math.max(0, (Number(inv.currentValue) || 0) - amount),
            history: (inv.history || []).filter((h) => h.txId !== tx.id),
          }
        : inv
    );
  } else if (tx.kind === 'investment_out') {
    wallets = applyWalletDelta(wallets, tx.walletId, -amount, true);
    investments = investments.map((inv) =>
      inv.id === tx.linkedEntityId
        ? {
            ...inv,
            totalWithdrawn: Math.max(0, (Number(inv.totalWithdrawn) || 0) - amount),
            netPrincipal: (Number(inv.netPrincipal) || 0) + amount,
            currentValue: (Number(inv.currentValue) || 0) + amount,
            history: (inv.history || []).filter((h) => h.txId !== tx.id),
          }
        : inv
    );
  } else if (tx.kind === 'debt_out' || tx.kind === 'debt_in') {
    wallets = applyWalletDelta(
      wallets,
      tx.walletId,
      tx.kind === 'debt_out' ? amount : -amount,
      true
    );
    if (tx.linkedEntityId) {
      const targetDebt = debts.find((d) => d.id === tx.linkedEntityId);
      if (targetDebt?.initialTxId === tx.id) {
        debts = debts.filter((d) => d.id !== tx.linkedEntityId);
      } else {
        debts = debts.map((d) =>
          d.id === tx.linkedEntityId
            ? {
                ...d,
                settledAmount: Math.max(0, (Number(d.settledAmount) || 0) - amount),
                history: (d.history || []).filter((h) => h.txId !== tx.id),
              }
            : d
        );
      }
    }
  }

  return touchState({
    ...state,
    wallets,
    investments,
    sideProjects,
    debts,
    transactions: state.transactions.filter((t) => t.id !== txId),
  });
}

export function updateTransaction(state, txId, patch = {}) {
  const existing = (state.transactions || []).find((t) => t.id === txId);
  if (!existing) return state;

  const afterRemove = deleteTransaction(state, txId);
  const mergedInput = {
    ...existing,
    ...patch,
    id: existing.id,
  };
  const afterReAdd = addTransaction(afterRemove, mergedInput);
  return {
    ...afterReAdd,
    transactions: afterReAdd.transactions.map((t) =>
      t.id === existing.id ? { ...t, createdAt: existing.createdAt || t.createdAt } : t
    ),
  };
}

export function deleteWalletHistoryEntry(
  state,
  walletId,
  historyId,
  { revertBalance = false } = {}
) {
  const targetWallet = (state.wallets || []).find((w) => w.id === walletId);
  if (!targetWallet) return state;
  const entry = (targetWallet.history || []).find((h) => h.id === historyId);
  if (!entry) return state;

  const delta = Number(entry.delta) || 0;
  const nextWallets = state.wallets.map((w) => {
    if (w.id !== walletId) return w;
    const filteredHistory = (w.history || []).filter((h) => h.id !== historyId);
    if (!revertBalance) {
      return { ...w, history: filteredHistory };
    }
    if (w.type === 'credit') {
      return {
        ...w,
        currentDebt: Math.max(0, (Number(w.currentDebt) || 0) - delta),
        history: filteredHistory,
      };
    }
    return {
      ...w,
      balance: (Number(w.balance) || 0) - delta,
      history: filteredHistory,
    };
  });

  return touchState({
    ...state,
    wallets: nextWallets,
  });
}

export function deleteInvestmentHistoryEntry(
  state,
  investmentId,
  historyId,
  { revertValue = false } = {}
) {
  const targetInv = (state.investments || []).find((inv) => inv.id === investmentId);
  if (!targetInv) return state;
  const entry = (targetInv.history || []).find((h) => h.id === historyId);
  if (!entry) return state;

  const nextInvestments = state.investments.map((inv) => {
    if (inv.id !== investmentId) return inv;
    const filteredHistory = (inv.history || []).filter((h) => h.id !== historyId);
    if (!revertValue) {
      return { ...inv, history: filteredHistory };
    }
    const latestRemaining = filteredHistory[0];
    const fallbackVal =
      latestRemaining && latestRemaining.valueAfter !== undefined
        ? Number(latestRemaining.valueAfter) || 0
        : Number(inv.netPrincipal) || 0;
    return {
      ...inv,
      currentValue: Math.max(0, Math.round(fallbackVal)),
      history: filteredHistory,
    };
  });

  return touchState({
    ...state,
    investments: nextInvestments,
  });
}

export function upsertWallet(state, walletInput) {
  const isCredit = walletInput.type === 'credit';
  const existing = state.wallets.find((w) => w.id === walletInput.id);
  const nextBalance = isCredit ? 0 : Math.round(Number(walletInput.balance) || 0);
  const nextDebt = isCredit ? Math.round(Number(walletInput.currentDebt) || 0) : 0;

  const prevMetric = existing
    ? isCredit
      ? Number(existing.currentDebt) || 0
      : Number(existing.balance) || 0
    : 0;
  const nextMetric = isCredit ? nextDebt : nextBalance;
  const delta = nextMetric - prevMetric;

  const prevHistory = existing?.history || [];
  const hasExistingTx = existing
    ? (state.transactions || []).some(
        (t) => t.walletId === existing.id || t.toWalletId === existing.id
      )
    : false;
  const isOpening =
    walletInput.isOpening !== undefined
      ? Boolean(walletInput.isOpening)
      : !existing || (prevMetric === 0 && prevHistory.length === 0 && !hasExistingTx);

  const nextHistory =
    delta !== 0
      ? [
          {
            id: makeId('wh'),
            date: walletInput.date || getTodayISO(),
            createdAt: new Date().toISOString(),
            delta,
            balanceAfter: nextMetric,
            opening: isOpening,
            note: isOpening
              ? 'Số dư có sẵn đầu kỳ (không tính dòng tiền kỳ này)'
              : 'Điều chỉnh số dư trực tiếp',
          },
          ...prevHistory,
        ]
      : prevHistory;

  const normalized = {
    id: existing?.id || walletInput.id || makeId('w'),
    name: String(walletInput.name || 'Ví mới').trim(),
    type: walletInput.type || 'bank',
    aliases: Array.isArray(walletInput.aliases)
      ? walletInput.aliases
      : String(walletInput.aliasesText || '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
    balance: nextBalance,
    creditLimit: isCredit ? Math.round(Number(walletInput.creditLimit) || 0) : 0,
    currentDebt: nextDebt,
    statementDay: isCredit ? Math.max(1, Math.min(28, Number(walletInput.statementDay) || 20)) : 0,
    dueDay: isCredit ? Math.max(1, Math.min(28, Number(walletInput.dueDay) || 5)) : 0,
    color: walletInput.color || existing?.color || '#C84628',
    history: nextHistory,
  };

  const nextWallets = existing
    ? state.wallets.map((w) => (w.id === normalized.id ? normalized : w))
    : [...state.wallets, normalized];

  return touchState({ ...state, wallets: nextWallets });
}

export function updateCategoryCap(state, categoryId, monthlyCap) {
  return touchState({
    ...state,
    categories: state.categories.map((c) =>
      c.id === categoryId
        ? { ...c, monthlyCap: Math.max(0, Math.round(Number(monthlyCap) || 0)) }
        : c
    ),
  });
}

export function addRecurringBill(state, billInput) {
  const bill = {
    id: makeId('bill'),
    title: String(billInput.title || '').trim(),
    amount: Math.round(Number(billInput.amount) || 0),
    dueDay: Math.max(1, Math.min(31, Number(billInput.dueDay) || 1)),
    categoryId: billInput.categoryId || 'cat_housing',
    walletId: billInput.walletId || state.wallets[0]?.id || '',
    paidCycles: [],
  };
  return touchState({
    ...state,
    recurringBills: [...state.recurringBills, bill],
  });
}

export function deleteRecurringBill(state, billId) {
  return touchState({
    ...state,
    recurringBills: state.recurringBills.filter((b) => b.id !== billId),
  });
}

export function payRecurringBill(state, billId, cycleKey, dateISO) {
  const bill = state.recurringBills.find((b) => b.id === billId);
  if (!bill || (bill.paidCycles || []).includes(cycleKey)) return state;

  const afterTx = addTransaction(state, {
    kind: 'expense',
    amount: bill.amount,
    walletId: bill.walletId,
    categoryId: bill.categoryId,
    date: dateISO || getTodayISO(),
    note: `[Định kỳ] ${bill.title}`,
  });

  return touchState({
    ...afterTx,
    recurringBills: afterTx.recurringBills.map((b) =>
      b.id === billId
        ? { ...b, paidCycles: [...(b.paidCycles || []), cycleKey] }
        : b
    ),
  });
}

export function addInstallment(state, input) {
  const totalAmount = Math.round(Number(input.totalAmount) || 0);
  const totalMonths = Math.max(1, Math.round(Number(input.totalMonths) || 3));
  const monthlyAmount =
    Math.round(Number(input.monthlyAmount) || 0) || Math.round(totalAmount / totalMonths);

  const item = {
    id: makeId('inst'),
    title: String(input.title || '').trim(),
    walletId: input.walletId || state.wallets.find((w) => w.type === 'credit')?.id || '',
    categoryId: input.categoryId || 'cat_shopping',
    totalAmount,
    monthlyAmount,
    totalMonths,
    paidMonths: Math.max(0, Math.round(Number(input.paidMonths) || 0)),
    paidCycles: [],
  };

  return touchState({
    ...state,
    installments: [...(state.installments || []), item],
  });
}

export function recordInstallmentMonth(state, installmentId, cycleKey, dateISO) {
  const inst = (state.installments || []).find((i) => i.id === installmentId);
  if (!inst || inst.paidMonths >= inst.totalMonths || (inst.paidCycles || []).includes(cycleKey)) {
    return state;
  }
  const nextMonthNum = inst.paidMonths + 1;
  const afterTx = addTransaction(state, {
    kind: 'expense',
    amount: inst.monthlyAmount,
    walletId: inst.walletId,
    categoryId: inst.categoryId || 'cat_shopping',
    date: dateISO || getTodayISO(),
    note: `[Trả góp kỳ ${nextMonthNum}/${inst.totalMonths}] ${inst.title}`,
  });

  return touchState({
    ...afterTx,
    installments: afterTx.installments.map((i) =>
      i.id === installmentId
        ? {
            ...i,
            paidMonths: nextMonthNum,
            paidCycles: [...(i.paidCycles || []), cycleKey],
          }
        : i
    ),
  });
}

export function deleteInstallment(state, installmentId) {
  return touchState({
    ...state,
    installments: (state.installments || []).filter((i) => i.id !== installmentId),
  });
}

export function upsertInvestmentChannel(state, input) {
  const existing = state.investments.find((i) => i.id === input.id);
  if (existing) {
    return touchState({
      ...state,
      investments: state.investments.map((i) =>
        i.id === existing.id
          ? {
              ...i,
              name: String(input.name || i.name).trim(),
              channelType: input.channelType || i.channelType,
              note: String(input.note ?? i.note).trim(),
            }
          : i
      ),
    });
  }
  const initialPrincipal = Math.max(0, Math.round(Number(input.netPrincipal) || 0));
  const initialValue =
    input.currentValue !== undefined && input.currentValue !== ''
      ? Math.max(0, Math.round(Number(input.currentValue) || 0))
      : initialPrincipal;

  const newChannel = {
    id: makeId('inv'),
    name: String(input.name || 'Quỹ đầu tư / tiết kiệm mới').trim(),
    channelType: input.channelType || 'liquid_savings',
    note: String(input.note || '').trim(),
    totalDeposited: initialPrincipal,
    totalWithdrawn: 0,
    netPrincipal: initialPrincipal,
    currentValue: initialValue,
    history:
      initialPrincipal > 0 || initialValue > 0
        ? [
            {
              id: makeId('ivh'),
              date: getTodayISO(),
              createdAt: new Date().toISOString(),
              type: 'init',
              opening: true,
              amount: initialPrincipal,
              valueAfter: initialValue,
              principalAfter: initialPrincipal,
              note: 'Số dư có sẵn từ trước (Đầu kỳ)',
            },
          ]
        : [],
  };
  return touchState({
    ...state,
    investments: [...state.investments, newChannel],
  });
}

export function setInvestmentOpeningBalance(
  state,
  { investmentId, principal, currentValue, date, note }
) {
  const cleanPrincipal = Math.max(0, Math.round(Number(principal) || 0));
  const cleanVal =
    currentValue !== undefined && currentValue !== null && currentValue !== ''
      ? Math.max(0, Math.round(Number(currentValue) || 0))
      : cleanPrincipal;
  const snapDate = date || getTodayISO();

  return touchState({
    ...state,
    investments: state.investments.map((inv) => {
      if (inv.id !== investmentId) return inv;
      const pnl = cleanVal - cleanPrincipal;
      const hadCashflow = (inv.history || []).some(
        (h) => h.type === 'deposit' || h.type === 'withdraw'
      );
      return {
        ...inv,
        totalDeposited: hadCashflow
          ? Math.max(cleanPrincipal, Number(inv.totalDeposited) || 0)
          : cleanPrincipal,
        totalWithdrawn: hadCashflow ? Number(inv.totalWithdrawn) || 0 : 0,
        netPrincipal: cleanPrincipal,
        currentValue: cleanVal,
        history: [
          {
            id: makeId('ivh'),
            date: snapDate,
            createdAt: new Date().toISOString(),
            type: 'opening',
            opening: true,
            amount: cleanPrincipal,
            valueAfter: cleanVal,
            principalAfter: cleanPrincipal,
            pnlAfter: pnl,
            note: String(note || 'Khoản tiết kiệm / đầu tư có sẵn từ trước (Đầu kỳ)').trim(),
          },
          ...(inv.history || []),
        ],
      };
    }),
  });
}

export function setOpeningBalances(state, { wallets = [], investments = [], date } = {}) {
  const snapDate = date || getTodayISO();
  let next = state;

  for (const wInput of wallets) {
    const existing = next.wallets.find((w) => w.id === wInput.id);
    if (!existing) continue;
    const isCredit = existing.type === 'credit';
    const nextBalance = isCredit ? 0 : Math.round(Number(wInput.balance) || 0);
    const nextDebt = isCredit ? Math.round(Number(wInput.currentDebt) || 0) : 0;
    const unchanged = isCredit
      ? nextDebt === (Number(existing.currentDebt) || 0)
      : nextBalance === (Number(existing.balance) || 0);
    if (unchanged) continue;

    next = upsertWallet(next, {
      ...existing,
      balance: nextBalance,
      currentDebt: nextDebt,
      date: snapDate,
      isOpening: true,
    });
  }

  for (const invInput of investments) {
    const existing = next.investments.find((i) => i.id === invInput.id);
    if (!existing) continue;
    const cleanPrincipal = Math.max(0, Math.round(Number(invInput.principal) || 0));
    const cleanVal =
      invInput.currentValue !== undefined &&
      invInput.currentValue !== null &&
      invInput.currentValue !== ''
        ? Math.max(0, Math.round(Number(invInput.currentValue) || 0))
        : cleanPrincipal;
    if (
      cleanPrincipal === (Number(existing.netPrincipal) || 0) &&
      cleanVal === (Number(existing.currentValue) || 0)
    ) {
      continue;
    }
    next = setInvestmentOpeningBalance(next, {
      investmentId: existing.id,
      principal: cleanPrincipal,
      currentValue: cleanVal,
      date: snapDate,
      note: invInput.note || 'Số dư tích lũy có sẵn từ trước (Đầu kỳ)',
    });
  }

  return touchState({
    ...next,
    settings: {
      ...next.settings,
      openingSetupDismissed: true,
    },
  });
}

export function updateInvestmentValuation(state, { investmentId, currentValue, netPrincipalOverride, date, note }) {
  const cleanVal = Math.max(0, Math.round(Number(currentValue) || 0));
  const snapDate = date || getTodayISO();

  return touchState({
    ...state,
    investments: state.investments.map((inv) => {
      if (inv.id !== investmentId) return inv;
      const nextPrincipal =
        netPrincipalOverride !== undefined && netPrincipalOverride !== null && netPrincipalOverride !== ''
          ? Math.max(0, Math.round(Number(netPrincipalOverride) || 0))
          : Number(inv.netPrincipal) || 0;
      const pnl = cleanVal - nextPrincipal;
      return {
        ...inv,
        netPrincipal: nextPrincipal,
        currentValue: cleanVal,
        history: [
          {
            id: makeId('ivh'),
            date: snapDate,
            createdAt: new Date().toISOString(),
            type: 'valuation',
            amount: cleanVal,
            valueAfter: cleanVal,
            principalAfter: nextPrincipal,
            pnlAfter: pnl,
            note: String(note || 'Cập nhật giá trị thực tế').trim(),
          },
          ...(inv.history || []),
        ],
      };
    }),
  });
}

export function computeSideProjectMetrics(project) {
  const expectedGrossOrNet = Math.max(0, Math.round(Number(project?.expectedValue) || 0));
  const isCorpTax = project?.taxMode === 'corporate_tax';
  const taxRate = isCorpTax ? Math.max(0, Math.min(100, Number(project?.taxRate) || 0)) : 0;
  const estimatedTax = isCorpTax ? Math.round(expectedGrossOrNet * (taxRate / 100)) : 0;
  const netReceivableTarget = Math.max(0, expectedGrossOrNet - estimatedTax);

  const payments = project?.payments || [];
  const paymentsTotal = payments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
  const initialPaidAmount = Math.max(0, Math.round(Number(project?.initialPaidAmount) || 0));
  const receivedAmount = initialPaidAmount + paymentsTotal;
  const remainingAmount = Math.max(0, netReceivableTarget - receivedAmount);
  const receivedPercent =
    netReceivableTarget > 0
      ? Math.min(100, Number(((receivedAmount / netReceivableTarget) * 100).toFixed(1)))
      : 0;

  let paymentStatus = 'unpaid'; // 'unpaid' | 'partial' | 'paid'
  if (netReceivableTarget > 0 && remainingAmount === 0) {
    paymentStatus = 'paid';
  } else if (receivedAmount > 0) {
    paymentStatus = 'partial';
  }

  const defaultWorkPct =
    project?.status === 'completed' ? 100 : project?.status === 'planned' ? 0 : 50;
  const workProgress =
    project?.workProgress !== undefined && project?.workProgress !== null && project?.workProgress !== ''
      ? Math.max(0, Math.min(100, Math.round(Number(project.workProgress) || 0)))
      : defaultWorkPct;

  return {
    expectedValue: expectedGrossOrNet,
    isCorpTax,
    taxRate,
    estimatedTax,
    netReceivableTarget,
    initialPaidAmount,
    paymentsTotal,
    receivedAmount,
    remainingAmount,
    receivedPercent,
    paymentStatus,
    workProgress,
  };
}

export function upsertSideProject(state, input) {
  const existing = state.sideProjects.find((p) => p.id === input.id);
  const nextStatus = input.status || existing?.status || 'active'; // 'planned' | 'active' | 'completed'
  const fallbackWorkPct =
    nextStatus === 'completed' ? 100 : nextStatus === 'planned' ? 0 : 50;
  const rawWorkProgress =
    input.workProgress !== undefined && input.workProgress !== null && input.workProgress !== ''
      ? Math.max(0, Math.min(100, Math.round(Number(input.workProgress) || 0)))
      : existing && existing.status === nextStatus && existing.workProgress !== undefined
      ? existing.workProgress
      : fallbackWorkPct;

  const expectedValue = Math.max(0, Math.round(Number(input.expectedValue) || 0));
  const taxMode = input.taxMode === 'corporate_tax' ? 'corporate_tax' : 'personal_net';
  const taxRate =
    taxMode === 'corporate_tax'
      ? Math.max(0, Math.min(100, Number(input.taxRate) || 10))
      : 0;
  const netTarget =
    taxMode === 'corporate_tax'
      ? Math.max(0, expectedValue - Math.round(expectedValue * (taxRate / 100)))
      : expectedValue;

  let initialPaidAmount = existing?.initialPaidAmount || 0;
  if (input.initialPaidAmount !== undefined && input.initialPaidAmount !== null && input.initialPaidAmount !== '') {
    initialPaidAmount = Math.max(0, Math.min(netTarget || Number.MAX_SAFE_INTEGER, Math.round(Number(input.initialPaidAmount) || 0)));
  } else if (
    input.initialPaidPercent !== undefined &&
    input.initialPaidPercent !== null &&
    input.initialPaidPercent !== '' &&
    netTarget > 0
  ) {
    const pct = Math.max(0, Math.min(100, Number(input.initialPaidPercent) || 0));
    initialPaidAmount = Math.round(netTarget * (pct / 100));
  }

  const project = {
    id: existing?.id || makeId('prj'),
    name: String(input.name || 'Dự án mới').trim(),
    client: String(input.client || '').trim(),
    status: nextStatus,
    workProgress: rawWorkProgress,
    expectedValue,
    taxMode,
    taxRate,
    initialPaidAmount,
    startDate: input.startDate || existing?.startDate || getTodayISO(),
    note: String(input.note ?? existing?.note ?? '').trim(),
    payments: existing?.payments || [],
  };

  const nextList = existing
    ? state.sideProjects.map((p) => (p.id === project.id ? project : p))
    : [project, ...state.sideProjects];

  return touchState({ ...state, sideProjects: nextList });
}

export function deleteSideProject(state, projectId) {
  return touchState({
    ...state,
    sideProjects: state.sideProjects.filter((p) => p.id !== projectId),
  });
}

export function recordSideProjectPayment(
  state,
  { projectId, amount, percentOfNet, walletId, date, note, skipWalletInflow = false }
) {
  const project = state.sideProjects.find((p) => p.id === projectId);
  if (!project) throw new Error('PROJECT_NOT_FOUND');

  const metrics = computeSideProjectMetrics(project);
  let resolvedAmount = Math.round(Number(amount) || 0);
  if (resolvedAmount <= 0 && Number(percentOfNet) > 0 && metrics.netReceivableTarget > 0) {
    resolvedAmount = Math.round(metrics.netReceivableTarget * (Number(percentOfNet) / 100));
  }
  if (resolvedAmount <= 0) {
    throw new Error('INVALID_PAYMENT_AMOUNT');
  }

  const computedPct =
    metrics.netReceivableTarget > 0
      ? Number(((resolvedAmount / metrics.netReceivableTarget) * 100).toFixed(1))
      : 0;

  const payDate = date || getTodayISO();
  const isHistoricalOnly = Boolean(skipWalletInflow || !walletId || walletId === 'existing');
  const txId = isHistoricalOnly ? '' : makeId('tx');
  const paymentEntry = {
    id: makeId('pmt'),
    txId,
    amount: resolvedAmount,
    percentOfNet: computedPct,
    date: payDate,
    walletId: isHistoricalOnly ? 'existing' : walletId,
    note: String(
      note ||
        (isHistoricalOnly
          ? `Đã thanh toán trước (${computedPct}%)`
          : `Thu đợt thanh toán (${computedPct}%)`)
    ).trim(),
  };

  let afterTx = state;
  if (!isHistoricalOnly) {
    afterTx = addTransaction(state, {
      id: txId,
      kind: 'income',
      amount: resolvedAmount,
      walletId,
      categoryId: 'cat_side_project',
      date: payDate,
      linkedEntityId: projectId,
      note: `[Dự án: ${project.name}] ${paymentEntry.note}`,
    });
  }

  return touchState({
    ...afterTx,
    sideProjects: afterTx.sideProjects.map((p) => {
      if (p.id !== projectId) return p;
      const nextPayments = [paymentEntry, ...(p.payments || [])];
      return {
        ...p,
        payments: nextPayments,
      };
    }),
  });
}

export function deleteSideProjectPayment(state, projectId, paymentId) {
  const project = (state.sideProjects || []).find((p) => p.id === projectId);
  if (!project) return state;
  const pmt = (project.payments || []).find((x) => x.id === paymentId);
  if (!pmt) return state;

  let next = state;
  if (pmt.txId && (next.transactions || []).some((t) => t.id === pmt.txId)) {
    next = deleteTransaction(next, pmt.txId);
  }

  return touchState({
    ...next,
    sideProjects: next.sideProjects.map((p) =>
      p.id === projectId
        ? { ...p, payments: (p.payments || []).filter((x) => x.id !== paymentId) }
        : p
    ),
  });
}

export function computeDebtMetrics(debt) {
  const principal = Math.max(0, Math.round(Number(debt?.principal) || 0));
  const settledAmount = Math.max(0, Math.min(principal, Math.round(Number(debt?.settledAmount) || 0)));
  const remainingAmount = Math.max(0, principal - settledAmount);
  const settledPercent =
    principal > 0
      ? Math.min(100, Number(((settledAmount / principal) * 100).toFixed(1)))
      : 0;

  let paymentStatus = 'unpaid'; // 'unpaid' | 'partial' | 'paid'
  if (principal > 0 && remainingAmount === 0) {
    paymentStatus = 'paid';
  } else if (settledAmount > 0) {
    paymentStatus = 'partial';
  }

  return {
    principal,
    settledAmount,
    remainingAmount,
    settledPercent,
    paymentStatus,
  };
}

export function createDebtRecord(
  state,
  { type, person, title, amount, initialSettledAmount = 0, walletId, date, dueDate, note }
) {
  const cleanAmount = Math.round(Number(amount) || 0);
  if (cleanAmount <= 0) throw new Error('INVALID_DEBT_AMOUNT');

  const cleanInitialSettled = Math.max(
    0,
    Math.min(cleanAmount, Math.round(Number(initialSettledAmount) || 0))
  );

  const debtId = makeId('dbt');
  const txDate = date || getTodayISO();
  const useExistingBalance = !walletId || walletId === 'existing';
  const initialTxId = useExistingBalance ? '' : makeId('tx');

  let baseState = state;
  if (!useExistingBalance) {
    baseState = addTransaction(state, {
      id: initialTxId,
      kind: type === 'receivable' ? 'debt_out' : 'debt_in',
      amount: cleanAmount,
      walletId,
      date: txDate,
      linkedEntityId: debtId,
      note:
        type === 'receivable'
          ? `[Cho vay] ${person} - ${title || 'Tạm ứng/Cho mượn'}`
          : `[Đi vay] ${person} - ${title || 'Khoản vay'}`,
    });
  }

  const debtItem = {
    id: debtId,
    type: type === 'payable' ? 'payable' : 'receivable',
    person: String(person || 'Đối tác / Bạn bè').trim(),
    title: String(title || '').trim(),
    principal: cleanAmount,
    settledAmount: cleanInitialSettled,
    date: txDate,
    dueDate: dueDate || '',
    note: String(note || '').trim(),
    initialTxId,
    history:
      cleanInitialSettled > 0
        ? [
            {
              id: makeId('dbh'),
              txId: '',
              amount: cleanInitialSettled,
              date: txDate,
              walletId: 'existing',
              note: 'Đã thu / trả 1 phần từ trước',
            },
          ]
        : [],
  };

  return touchState({
    ...baseState,
    debts: [debtItem, ...(baseState.debts || [])],
  });
}

export function upsertDebtRecord(state, input) {
  const existing = (state.debts || []).find((d) => d.id === input.id);
  if (!existing) {
    return createDebtRecord(state, input);
  }
  const nextPrincipal = Math.max(1, Math.round(Number(input.principal ?? input.amount ?? existing.principal) || 0));
  const nextSettled =
    input.settledAmount !== undefined && input.settledAmount !== null && input.settledAmount !== ''
      ? Math.max(0, Math.min(nextPrincipal, Math.round(Number(input.settledAmount) || 0)))
      : Math.min(nextPrincipal, Number(existing.settledAmount) || 0);

  return touchState({
    ...state,
    debts: state.debts.map((d) =>
      d.id === existing.id
        ? {
            ...d,
            type: input.type === 'payable' ? 'payable' : input.type === 'receivable' ? 'receivable' : d.type,
            person: String(input.person ?? d.person).trim() || d.person,
            title: String(input.title ?? d.title).trim(),
            principal: nextPrincipal,
            settledAmount: nextSettled,
            dueDate: input.dueDate ?? d.dueDate ?? '',
            note: String(input.note ?? d.note ?? '').trim(),
          }
        : d
    ),
  });
}

export function deleteDebtRecord(state, debtId) {
  return touchState({
    ...state,
    debts: (state.debts || []).filter((d) => d.id !== debtId),
  });
}

export function settleDebtRecord(
  state,
  { debtId, amount, percentOfPrincipal, walletId, date, note }
) {
  const debt = (state.debts || []).find((d) => d.id === debtId);
  if (!debt) throw new Error('DEBT_NOT_FOUND');

  const principal = Math.max(0, Number(debt.principal) || 0);
  const remaining = Math.max(0, principal - (Number(debt.settledAmount) || 0));
  let requested = Math.round(Number(amount) || 0);
  if (requested <= 0 && Number(percentOfPrincipal) > 0 && principal > 0) {
    requested = Math.round(principal * (Number(percentOfPrincipal) / 100));
  }
  const cleanAmount = Math.min(remaining, requested);
  if (cleanAmount <= 0) throw new Error('INVALID_SETTLE_AMOUNT');

  const isHistoricalOnly = !walletId || walletId === 'existing';
  const txId = isHistoricalOnly ? '' : makeId('tx');
  const txDate = date || getTodayISO();

  let afterTx = state;
  if (!isHistoricalOnly) {
    afterTx = addTransaction(state, {
      id: txId,
      kind: debt.type === 'receivable' ? 'debt_in' : 'debt_out',
      amount: cleanAmount,
      walletId,
      date: txDate,
      linkedEntityId: debtId,
      note:
        debt.type === 'receivable'
          ? `[Thu hồi nợ] ${debt.person}${debt.title ? ` (${debt.title})` : ''}`
          : `[Trả nợ] ${debt.person}${debt.title ? ` (${debt.title})` : ''}`,
    });
  }

  return touchState({
    ...afterTx,
    debts: afterTx.debts.map((d) =>
      d.id === debtId
        ? {
            ...d,
            settledAmount: (Number(d.settledAmount) || 0) + cleanAmount,
            history: [
              {
                id: makeId('dbh'),
                txId,
                amount: cleanAmount,
                date: txDate,
                walletId: isHistoricalOnly ? 'existing' : walletId,
                note: String(
                  note || (isHistoricalOnly ? 'Đã thu / trả trước đó (không đổi ví)' : '')
                ).trim(),
              },
              ...(d.history || []),
            ],
          }
        : d
    ),
  });
}

export function computeFinancialOverview(
  state,
  referenceDateISO,
  { liveCryptoPrices = {}, liveUsdtVndRate = 0 } = {}
) {
  const cycleStartDay = state?.settings?.cycleStartDay || 1;
  const windowObj = getCycleWindow(referenceDateISO || getTodayISO(), cycleStartDay);

  const liquidWallets = (state.wallets || []).filter((w) => w.type !== 'credit');
  const creditCards = (state.wallets || []).filter((w) => w.type === 'credit');

  const liquidCash = liquidWallets.reduce((sum, w) => sum + (Number(w.balance) || 0), 0);
  const creditCardDebt = creditCards.reduce((sum, w) => sum + (Number(w.currentDebt) || 0), 0);
  const totalCreditLimit = creditCards.reduce((sum, w) => sum + (Number(w.creditLimit) || 0), 0);

  const cryptoMetrics = computeCryptoPortfolioMetrics(
    state.cryptoPortfolio,
    liveCryptoPrices,
    liveUsdtVndRate
  );

  const investmentsSummary = (state.investments || []).map((inv) => {
    const netPrincipal = Number(inv.netPrincipal) || 0;
    const currentValue = Number(inv.currentValue) || 0;
    const pnl = currentValue - netPrincipal;
    const roiPercent = netPrincipal > 0 ? Number(((pnl / netPrincipal) * 100).toFixed(2)) : 0;
    return { ...inv, netPrincipal, currentValue, pnl, roiPercent };
  });

  // When live CEX Crypto Portfolio has holdings, use it as single source of truth for Crypto (no double-count with inv_crypto)
  const countedInvestments = cryptoMetrics.hasHoldings
    ? investmentsSummary.filter((i) => i.id !== 'inv_crypto')
    : investmentsSummary;

  const investmentNetPrincipal =
    countedInvestments.reduce((s, i) => s + i.netPrincipal, 0) +
    (cryptoMetrics.hasHoldings ? cryptoMetrics.totalCostVnd : 0);
  const investmentTotalValue =
    countedInvestments.reduce((s, i) => s + i.currentValue, 0) +
    (cryptoMetrics.hasHoldings ? cryptoMetrics.totalValueVnd : 0);
  const investmentTotalPnL = investmentTotalValue - investmentNetPrincipal;
  const investmentRoiPercent =
    investmentNetPrincipal > 0
      ? Number(((investmentTotalPnL / investmentNetPrincipal) * 100).toFixed(2))
      : 0;

  const debts = state.debts || [];
  const receivableRemaining = debts
    .filter((d) => d.type === 'receivable')
    .reduce((s, d) => s + Math.max(0, (Number(d.principal) || 0) - (Number(d.settledAmount) || 0)), 0);
  const payableRemaining = debts
    .filter((d) => d.type === 'payable')
    .reduce((s, d) => s + Math.max(0, (Number(d.principal) || 0) - (Number(d.settledAmount) || 0)), 0);

  const totalAssets = liquidCash + investmentTotalValue + receivableRemaining;
  const totalLiabilities = creditCardDebt + payableRemaining;
  const netWorth = totalAssets - totalLiabilities;

  // Build detailed color-coded Asset Allocation slices for the Net Worth Donut Ring
  const rawSlices = [];
  const walletFallbackPalette = ['#C84628', '#D77A1D', '#C75769', '#8B6B4F', '#7C5840'];
  liquidWallets.forEach((w, idx) => {
    const val = Math.max(0, Number(w.balance) || 0);
    if (val <= 0) return;
    const typeLabel =
      w.type === 'cash'
        ? 'VND Tiền mặt'
        : w.type === 'ewallet'
        ? 'Ví điện tử VND'
        : 'Ngân hàng VND';
    rawSlices.push({
      id: `wallet:${w.id}`,
      label: w.type === 'cash' ? 'VND Tiền mặt' : w.name,
      sublabel: typeLabel,
      group: 'fiat',
      color: w.color || walletFallbackPalette[idx % walletFallbackPalette.length],
      valueVnd: val,
      targetView: 'wallets',
    });
  });

  const invPalette = ['#268E6C', '#1D7A8A', '#8D5B4C', '#B88214'];
  countedInvestments.forEach((inv, idx) => {
    const val = Math.max(0, Number(inv.currentValue) || 0);
    if (val <= 0) return;
    rawSlices.push({
      id: `inv:${inv.id}`,
      label: inv.name,
      sublabel: inv.channelType === 'crypto' ? 'Danh mục Crypto' : 'Tiết kiệm / Tích lũy VND',
      group: inv.channelType === 'crypto' ? 'crypto' : 'savings',
      color: inv.channelType === 'crypto' ? '#F7931A' : invPalette[idx % invPalette.length],
      valueVnd: val,
      targetView: inv.channelType === 'crypto' ? 'crypto' : 'wealth',
    });
  });

  if (cryptoMetrics.hasHoldings) {
    for (const coin of cryptoMetrics.coins) {
      if (coin.valueVnd <= 0) continue;
      rawSlices.push({
        id: `coin:${coin.symbol}`,
        symbol: coin.symbol,
        label: coin.symbol === 'USDT' ? 'USDT (Crypto)' : `${coin.symbol} (${coin.name})`,
        sublabel: `${coin.quantity.toLocaleString('en-US', { maximumFractionDigits: 6 })} ${coin.symbol} ≈ ${coin.valueUsdt.toLocaleString('en-US', { maximumFractionDigits: 2 })} USDT`,
        group: 'crypto',
        color: coin.color || '#F7931A',
        valueVnd: coin.valueVnd,
        valueUsdt: coin.valueUsdt,
        quantity: coin.quantity,
        targetView: 'crypto',
      });
    }
  }

  if (receivableRemaining > 0) {
    rawSlices.push({
      id: 'receivables',
      label: 'Phải thu công nợ',
      sublabel: 'Khoản cho vay / chờ thu',
      group: 'receivable',
      color: '#5B7FA6',
      valueVnd: receivableRemaining,
      targetView: 'receivables',
    });
  }

  const sliceTotal = rawSlices.reduce((s, x) => s + x.valueVnd, 0);
  const assetAllocation = rawSlices
    .sort((a, b) => b.valueVnd - a.valueVnd)
    .map((item) => ({
      ...item,
      percent: sliceTotal > 0 ? Number(((item.valueVnd / sliceTotal) * 100).toFixed(1)) : 0,
    }));

  // Aggregated Asset Allocation Summary for the primary Donut Ring (Bank, E-Wallet, Cash, Savings, Total Crypto, Receivables)
  const bankWallets = liquidWallets.filter((w) => w.type === 'bank' && (Number(w.balance) || 0) > 0);
  const bankTotal = bankWallets.reduce((s, w) => s + (Number(w.balance) || 0), 0);

  const ewalletList = liquidWallets.filter((w) => w.type === 'ewallet' && (Number(w.balance) || 0) > 0);
  const ewalletTotal = ewalletList.reduce((s, w) => s + (Number(w.balance) || 0), 0);

  const cashWallets = liquidWallets.filter((w) => w.type === 'cash' && (Number(w.balance) || 0) > 0);
  const cashTotal = cashWallets.reduce((s, w) => s + (Number(w.balance) || 0), 0);

  const savingsChannels = countedInvestments.filter(
    (inv) => inv.channelType !== 'crypto' && (Number(inv.currentValue) || 0) > 0
  );
  const savingsTotal = savingsChannels.reduce((s, inv) => s + (Number(inv.currentValue) || 0), 0);

  const legacyCryptoVal = cryptoMetrics.hasHoldings
    ? 0
    : countedInvestments
        .filter((inv) => inv.channelType === 'crypto')
        .reduce((s, inv) => s + Math.max(0, Number(inv.currentValue) || 0), 0);
  const totalCryptoGroupVnd = (cryptoMetrics.hasHoldings ? cryptoMetrics.totalValueVnd : 0) + legacyCryptoVal;
  const heldCoinSymbols = cryptoMetrics.hasHoldings
    ? cryptoMetrics.coins.filter((c) => c.valueVnd > 0).map((c) => c.symbol)
    : [];

  const rawSummaryGroups = [];
  if (bankTotal > 0) {
    rawSummaryGroups.push({
      id: 'group:bank',
      label: 'Tổng Tiền Ngân hàng',
      sublabel: `${bankWallets.length} tài khoản • ${bankWallets.map((w) => w.name).slice(0, 2).join(', ')}`,
      group: 'bank',
      color: '#C84628',
      valueVnd: bankTotal,
      targetView: 'wallets',
    });
  }
  if (ewalletTotal > 0) {
    rawSummaryGroups.push({
      id: 'group:ewallet',
      label: 'Tổng Tiền Ví điện tử',
      sublabel: ewalletList.map((w) => w.name).join(', '),
      group: 'ewallet',
      color: '#C75769',
      valueVnd: ewalletTotal,
      targetView: 'wallets',
    });
  }
  if (cashTotal > 0) {
    rawSummaryGroups.push({
      id: 'group:cash',
      label: 'Tổng Tiền mặt',
      sublabel: 'Tiền mặt thanh khoản sẵn có',
      group: 'cash',
      color: '#8B6B4F',
      valueVnd: cashTotal,
      targetView: 'wallets',
    });
  }
  if (savingsTotal > 0) {
    rawSummaryGroups.push({
      id: 'group:savings',
      label: 'Tổng Tiết kiệm & Tích lũy',
      sublabel: `${savingsChannels.length} quỹ • ${savingsChannels.map((i) => i.name).slice(0, 2).join(', ')}`,
      group: 'savings',
      color: '#268E6C',
      valueVnd: savingsTotal,
      targetView: 'wealth',
    });
  }
  if (totalCryptoGroupVnd > 0) {
    rawSummaryGroups.push({
      id: 'group:crypto',
      label: 'Tổng Tài sản Crypto',
      sublabel: cryptoMetrics.hasHoldings
        ? `≈ ${cryptoMetrics.totalValueUsdt.toLocaleString('en-US', { maximumFractionDigits: 2 })} USDT • ${heldCoinSymbols.slice(0, 4).join(', ')}`
        : 'Danh mục tài sản Crypto',
      group: 'crypto',
      color: '#F7931A',
      valueVnd: totalCryptoGroupVnd,
      targetView: 'crypto',
    });
  }
  if (receivableRemaining > 0) {
    rawSummaryGroups.push({
      id: 'group:receivable',
      label: 'Tổng Phải thu Công nợ',
      sublabel: 'Các khoản cho vay đang chờ thu hồi',
      group: 'receivable',
      color: '#5B7FA6',
      valueVnd: receivableRemaining,
      targetView: 'receivables',
    });
  }

  const summarySliceTotal = rawSummaryGroups.reduce((s, x) => s + x.valueVnd, 0);
  const assetAllocationSummary = rawSummaryGroups
    .sort((a, b) => b.valueVnd - a.valueVnd)
    .map((item) => ({
      ...item,
      percent:
        summarySliceTotal > 0 ? Number(((item.valueVnd / summarySliceTotal) * 100).toFixed(1)) : 0,
    }));

  // Filter transactions in active cycle window
  const cycleTransactions = (state.transactions || []).filter((tx) =>
    isDateInWindow(tx.date, windowObj)
  );

  const catMap = new Map((state.categories || []).map((c) => [c.id, c]));
  let cycleIncome = 0;
  let cycleExpense = 0;
  let essentialSpent = 0;
  let flexibleSpent = 0;
  let cycleInvestedIn = 0;
  let cycleInvestedOut = 0;
  const spentByCategory = {};

  for (const tx of cycleTransactions) {
    const amt = Number(tx.amount) || 0;
    if (tx.kind === 'income') {
      cycleIncome += amt;
    } else if (tx.kind === 'expense') {
      cycleExpense += amt;
      spentByCategory[tx.categoryId] = (spentByCategory[tx.categoryId] || 0) + amt;
      const cat = catMap.get(tx.categoryId);
      if (cat?.pillar === 'flexible') {
        flexibleSpent += amt;
      } else {
        essentialSpent += amt;
      }
    } else if (tx.kind === 'investment_in') {
      cycleInvestedIn += amt;
    } else if (tx.kind === 'investment_out') {
      cycleInvestedOut += amt;
    }
  }

  const cycleNetCashflow = cycleIncome - cycleExpense;
  const cycleNetInvested = cycleInvestedIn - cycleInvestedOut;
  const savingsRate =
    cycleIncome > 0 ? Number(((Math.max(0, cycleNetCashflow) / cycleIncome) * 100).toFixed(1)) : 0;

  const baseDenominator = Math.max(cycleIncome, cycleExpense + Math.max(0, cycleNetInvested), 1);
  const pillars = {
    essential: {
      amount: essentialSpent,
      percent: Number(((essentialSpent / baseDenominator) * 100).toFixed(1)),
      target: state?.settings?.pillarTargets?.essential ?? 50,
    },
    flexible: {
      amount: flexibleSpent,
      percent: Number(((flexibleSpent / baseDenominator) * 100).toFixed(1)),
      target: state?.settings?.pillarTargets?.flexible ?? 30,
    },
    savings: {
      amount: Math.max(cycleNetCashflow, cycleNetInvested, 0),
      netInvested: cycleNetInvested,
      surplus: cycleNetCashflow,
      percent: Number(
        ((Math.max(cycleNetCashflow, cycleNetInvested, 0) / baseDenominator) * 100).toFixed(1)
      ),
      target: state?.settings?.pillarTargets?.savings ?? 20,
    },
  };

  const categoryBudgets = (state.categories || [])
    .filter((c) => c.type === 'expense')
    .map((c) => {
      const spent = spentByCategory[c.id] || 0;
      const cap = Number(c.monthlyCap) || 0;
      const usagePercent = cap > 0 ? Number(((spent / cap) * 100).toFixed(1)) : 0;
      let status = 'safe';
      if (cap > 0 && usagePercent >= 100) status = 'over';
      else if (cap > 0 && usagePercent >= 80) status = 'warning';
      return {
        ...c,
        spent,
        usagePercent,
        remaining: Math.max(0, cap - spent),
        status,
      };
    });

  const unpaidBills = (state.recurringBills || []).filter(
    (b) => !(b.paidCycles || []).includes(windowObj.cycleKey)
  );

  const dueInstallments = (state.installments || []).filter(
    (i) => i.paidMonths < i.totalMonths && !(i.paidCycles || []).includes(windowObj.cycleKey)
  );

  const sideProjectsSummary = (state.sideProjects || []).map((p) => ({
    ...p,
    metrics: computeSideProjectMetrics(p),
  }));

  // Count ALL unpaid / partially paid projects regardless of work completion status!
  const sideProjectsReceivableTotal = sideProjectsSummary
    .filter((p) => p.metrics.remainingAmount > 0)
    .reduce((s, p) => s + p.metrics.remainingAmount, 0);

  const sideProjectsTotalTarget = sideProjectsSummary.reduce(
    (s, p) => s + p.metrics.netReceivableTarget,
    0
  );
  const sideProjectsTotalReceived = sideProjectsSummary.reduce(
    (s, p) => s + p.metrics.receivedAmount,
    0
  );

  const debtsSummary = debts.map((d) => ({
    ...d,
    metrics: computeDebtMetrics(d),
  }));

  const receivableTotalPrincipal = debtsSummary
    .filter((d) => d.type === 'receivable')
    .reduce((s, d) => s + d.metrics.principal, 0);
  const receivableTotalSettled = debtsSummary
    .filter((d) => d.type === 'receivable')
    .reduce((s, d) => s + d.metrics.settledAmount, 0);

  const totalPendingReceivables = receivableRemaining + sideProjectsReceivableTotal;
  const totalReceivableScopeTarget = sideProjectsTotalTarget + receivableTotalPrincipal;
  const totalReceivableScopeCollected = sideProjectsTotalReceived + receivableTotalSettled;
  const receivablesCollectionPercent =
    totalReceivableScopeTarget > 0
      ? Math.min(
          100,
          Number(((totalReceivableScopeCollected / totalReceivableScopeTarget) * 100).toFixed(1))
        )
      : 0;

  return {
    window: windowObj,
    liquidCash,
    creditCardDebt,
    totalCreditLimit,
    cryptoMetrics,
    assetAllocation,
    assetAllocationSummary,
    investmentsSummary,
    investmentNetPrincipal,
    investmentTotalValue,
    investmentTotalPnL,
    investmentRoiPercent,
    receivableRemaining,
    payableRemaining,
    totalAssets,
    totalLiabilities,
    netWorth,
    cycleTransactions,
    cycleIncome,
    cycleExpense,
    cycleNetCashflow,
    cycleNetInvested,
    savingsRate,
    pillars,
    categoryBudgets,
    unpaidBills,
    dueInstallments,
    sideProjectsSummary,
    sideProjectsReceivableTotal,
    sideProjectsTotalTarget,
    sideProjectsTotalReceived,
    debtsSummary,
    receivableTotalPrincipal,
    receivableTotalSettled,
    totalPendingReceivables,
    totalReceivableScopeTarget,
    totalReceivableScopeCollected,
    receivablesCollectionPercent,
  };
}
