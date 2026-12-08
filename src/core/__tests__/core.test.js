import { describe, expect, it } from 'vitest';
import {
  createPairingToken,
  decryptPayload,
  encryptPayload,
  parsePairingToken,
} from '../cryptoVault.js';
import { createInitialState } from '../defaultState.js';
import {
  addInstallment,
  addRecurringBill,
  addTransaction,
  computeFinancialOverview,
  createDebtRecord,
  deleteTransaction,
  getCycleWindow,
  payRecurringBill,
  recordInstallmentMonth,
  recordSideProjectPayment,
  settleDebtRecord,
  updateInvestmentValuation,
  upsertSideProject,
  upsertWallet,
} from '../financeEngine.js';
import { formatVND, parseQuickCommand, parseShorthandAmount } from '../quickParser.js';

describe('cryptoVault AES-256-GCM & Device Pairing', () => {
  it('encrypts and decrypts state integrity and blocks wrong passphrase or tampering', async () => {
    const sample = { wallets: [{ name: 'VCB', balance: 25000000 }], note: 'Tiếng Việt có dấu' };
    const env = await encryptPayload(sample, 'MatKhauBiMat#2026', 2500);
    expect(env.v).toBe(1);
    expect(env.alg).toBe('AES-256-GCM');
    expect(env.ct).not.toContain('25000000');

    const restored = await decryptPayload(env, 'MatKhauBiMat#2026');
    expect(restored).toEqual(sample);

    await expect(decryptPayload(env, 'SaiMatKhau')).rejects.toThrow('INVALID_PASSPHRASE');

    const tampered = { ...env, ct: env.ct.slice(0, -4) + 'AAAA' };
    await expect(decryptPayload(tampered, 'MatKhauBiMat#2026')).rejects.toThrow('INVALID_PASSPHRASE');
  });

  it('creates and parses encrypted multi-device pairing tokens', async () => {
    const cfg = {
      scriptUrl: 'https://script.google.com/macros/s/AKfycbxExample/exec',
      syncSecret: 'secret_abc_123456',
      exportReadableSheets: true,
    };
    const token = await createPairingToken(cfg, 'PinChu9999', 2500);
    expect(token.startsWith('TDT1.')).toBe(true);
    expect(token).not.toContain('AKfycbxExample');

    const parsed = await parsePairingToken(token, 'PinChu9999');
    expect(parsed).toEqual(cfg);
  });
});

describe('quickParser Vietnamese Natural Input', () => {
  const state = createInitialState();

  it('parses common VND shorthand amounts accurately', () => {
    expect(parseShorthandAmount('35k')).toBe(35000);
    expect(parseShorthandAmount('1tr5')).toBe(1500000);
    expect(parseShorthandAmount('1tr25')).toBe(1250000);
    expect(parseShorthandAmount('25tr')).toBe(25000000);
    expect(parseShorthandAmount('2,5tr')).toBe(2500000);
    expect(parseShorthandAmount('45.000')).toBe(45000);
    expect(parseShorthandAmount('70')).toBe(70000);
  });

  it('parses natural 1-line quick commands into structured transactions', () => {
    const cmd1 = parseQuickCommand('cafe 35k momo', state);
    expect(cmd1.kind).toBe('expense');
    expect(cmd1.amount).toBe(35000);
    expect(cmd1.walletId).toBe('w_momo');
    expect(cmd1.categoryId).toBe('cat_coffee');

    const cmd2 = parseQuickCommand('ăn trưa 55k tiền mặt', state);
    expect(cmd2.kind).toBe('expense');
    expect(cmd2.amount).toBe(55000);
    expect(cmd2.walletId).toBe('w_cash');
    expect(cmd2.categoryId).toBe('cat_food');

    const cmd3 = parseQuickCommand('lương 28tr vcb', state);
    expect(cmd3.kind).toBe('income');
    expect(cmd3.amount).toBe(28000000);
    expect(cmd3.walletId).toBe('w_bank_main');
    expect(cmd3.categoryId).toBe('cat_salary');

    const cmd4 = parseQuickCommand('mua áo 1tr5 thẻ', state);
    expect(cmd4.kind).toBe('expense');
    expect(cmd4.amount).toBe(1500000);
    expect(cmd4.walletId).toBe('w_credit_main');
    expect(cmd4.categoryId).toBe('cat_shopping');
  });

  it('formats VND cleanly with privacy mask support', () => {
    expect(formatVND(35000)).toBe('35.000 ₫');
    expect(formatVND(25400000, { compact: true })).toBe('25,4 tr');
    expect(formatVND(25400000, { masked: true })).toBe('•••••••• ₫');
  });
});

describe('financeEngine Double-Entry Accounting & Wealth Modules', () => {
  it('computes custom payday cycle windows accurately', () => {
    const wDefault = getCycleWindow('2026-12-08', 1);
    expect(wDefault.startDate).toBe('2026-12-01');
    expect(wDefault.endDate).toBe('2026-12-31');

    const wBeforePayday = getCycleWindow('2026-12-08', 10);
    expect(wBeforePayday.startDate).toBe('2026-11-10');
    expect(wBeforePayday.endDate).toBe('2026-12-09');

    const wAfterPayday = getCycleWindow('2026-12-15', 10);
    expect(wAfterPayday.startDate).toBe('2026-12-10');
    expect(wAfterPayday.endDate).toBe('2027-01-09');
  });

  it('prevents double-counting when spending on Credit Card and settling statement later', () => {
    let s = createInitialState();
    // Receive salary 30tr into main bank
    s = addTransaction(s, {
      kind: 'income',
      amount: 30000000,
      walletId: 'w_bank_main',
      categoryId: 'cat_salary',
      date: '2026-12-05',
      note: 'Lương tháng 12',
    });
    // Swipe credit card 4tr for shopping
    s = addTransaction(s, {
      kind: 'expense',
      amount: 4000000,
      walletId: 'w_credit_main',
      categoryId: 'cat_shopping',
      date: '2026-12-08',
      note: 'Mua tai nghe qua thẻ',
    });

    let ov = computeFinancialOverview(s, '2026-12-08');
    expect(ov.liquidCash).toBe(30000000);
    expect(ov.creditCardDebt).toBe(4000000);
    expect(ov.cycleExpense).toBe(4000000);
    expect(ov.netWorth).toBe(26000000);

    // Pay off credit card statement 4tr from main bank -> must NOT increase cycleExpense
    s = addTransaction(s, {
      kind: 'card_payment',
      amount: 4000000,
      walletId: 'w_bank_main',
      toWalletId: 'w_credit_main',
      date: '2026-12-20',
      note: 'Thanh toán sao kê thẻ',
    });

    ov = computeFinancialOverview(s, '2026-12-20');
    expect(ov.liquidCash).toBe(26000000);
    expect(ov.creditCardDebt).toBe(0);
    expect(ov.cycleExpense).toBe(4000000); // Still 4tr, NOT 8tr!
    expect(ov.netWorth).toBe(26000000);
  });

  it('tracks pure-VND MoMo Flexible Savings & Crypto deposits, valuations, PnL, and rollbacks', () => {
    let s = createInitialState();
    s = upsertWallet(s, { ...s.wallets[0], balance: 50000000 });

    // Deposit 30tr into MoMo flexible wallet & 15tr into Crypto
    s = addTransaction(s, {
      kind: 'investment_in',
      amount: 30000000,
      walletId: 'w_bank_main',
      linkedEntityId: 'inv_momo_flex',
      date: '2026-12-08',
      note: 'Gửi Ví linh hoạt MoMo',
    });
    s = addTransaction(s, {
      kind: 'investment_in',
      amount: 15000000,
      walletId: 'w_bank_main',
      linkedEntityId: 'inv_crypto',
      date: '2026-12-08',
      note: 'Nạp P2P Crypto',
    });

    // Update current market value: MoMo earned 350k interest, Crypto grew to 18.5tr
    s = updateInvestmentValuation(s, {
      investmentId: 'inv_momo_flex',
      currentValue: 30350000,
      date: '2026-12-25',
      note: 'Cập nhật lãi tích lũy MoMo',
    });
    s = updateInvestmentValuation(s, {
      investmentId: 'inv_crypto',
      currentValue: 18500000,
      date: '2026-12-25',
      note: 'Định giá danh mục Crypto cuối tháng',
    });

    const ov = computeFinancialOverview(s, '2026-12-25');
    expect(ov.liquidCash).toBe(5000000);
    expect(ov.cycleExpense).toBe(0); // Transfers into savings/investments are NOT expenses
    expect(ov.investmentNetPrincipal).toBe(45000000);
    expect(ov.investmentTotalValue).toBe(48850000);
    expect(ov.investmentTotalPnL).toBe(3850000);
    expect(ov.netWorth).toBe(53850000);
  });

  it('handles Side Projects with both Net 0% tax and reserved Corporate % tax plus milestone receipts', () => {
    let s = createInitialState();
    // 1. Personal Net 0% Tax project: 20tr
    s = upsertSideProject(s, {
      name: 'Dự án Điều phối BIM Nhà xưởng A',
      client: 'Đối tác cá nhân',
      expectedValue: 20000000,
      taxMode: 'personal_net',
      status: 'active',
    });
    const prjNetId = s.sideProjects[0].id;

    // Receive 30% milestone (6tr)
    s = recordSideProjectPayment(s, {
      projectId: prjNetId,
      percentOfNet: 30,
      walletId: 'w_bank_main',
      date: '2026-12-10',
      note: 'Tạm ứng đợt 1 (30%)',
    });

    let ov = computeFinancialOverview(s, '2026-12-10');
    expect(ov.liquidCash).toBe(6000000);
    expect(ov.cycleIncome).toBe(6000000);
    expect(ov.sideProjectsSummary[0].metrics.receivedPercent).toBe(30);
    expect(ov.sideProjectsSummary[0].metrics.remainingAmount).toBe(14000000);

    // 2. Corporate Tax reserved project: 50tr gross with 10% tax -> 45tr net receivable
    s = upsertSideProject(s, {
      name: 'Dự án Tư vấn qua Pháp nhân B',
      expectedValue: 50000000,
      taxMode: 'corporate_tax',
      taxRate: 10,
      status: 'planned',
    });
    ov = computeFinancialOverview(s, '2026-12-10');
    const corpMetrics = ov.sideProjectsSummary[0].metrics;
    expect(corpMetrics.estimatedTax).toBe(5000000);
    expect(corpMetrics.netReceivableTarget).toBe(45000000);
  });

  it('tracks personal lending/borrowing (Debts), recurring bills, and installments cleanly', () => {
    let s = createInitialState();
    s = upsertWallet(s, { ...s.wallets[0], balance: 20000000 });

    // Lend friend 3tr from main bank -> liquidCash drops to 17tr, receivable = 3tr, Net Worth stays 20tr, Expense = 0!
    s = createDebtRecord(s, {
      type: 'receivable',
      person: 'Anh Minh',
      title: 'Mượn tạm xoay việc',
      amount: 3000000,
      walletId: 'w_bank_main',
      date: '2026-12-08',
    });
    let ov = computeFinancialOverview(s, '2026-12-08');
    expect(ov.liquidCash).toBe(17000000);
    expect(ov.receivableRemaining).toBe(3000000);
    expect(ov.cycleExpense).toBe(0);
    expect(ov.netWorth).toBe(20000000);

    // Friend pays back 1tr into MoMo
    const debtId = s.debts[0].id;
    s = settleDebtRecord(s, {
      debtId,
      amount: 1000000,
      walletId: 'w_momo',
      date: '2026-12-12',
    });
    ov = computeFinancialOverview(s, '2026-12-12');
    expect(ov.liquidCash).toBe(18000000);
    expect(ov.receivableRemaining).toBe(2000000);
    expect(ov.cycleIncome).toBe(0); // Debt recovery is NOT income!
    expect(ov.netWorth).toBe(20000000);

    // Recurring bill & Credit card installment
    s = addRecurringBill(s, {
      title: 'Internet & Điện nước',
      amount: 850000,
      dueDay: 15,
      categoryId: 'cat_housing',
      walletId: 'w_bank_main',
    });
    s = payRecurringBill(s, s.recurringBills[0].id, '2026-12', '2026-12-15');

    s = addInstallment(s, {
      title: 'Trả góp Màn hình làm việc',
      walletId: 'w_credit_main',
      totalAmount: 9000000,
      totalMonths: 6,
      monthlyAmount: 1500000,
    });
    s = recordInstallmentMonth(s, s.installments[0].id, '2026-12', '2026-12-15');

    ov = computeFinancialOverview(s, '2026-12-15');
    expect(ov.cycleExpense).toBe(850000 + 1500000);
    expect(ov.creditCardDebt).toBe(1500000);
    expect(ov.unpaidBills.length).toBe(0);
    expect(ov.dueInstallments.length).toBe(0);

    // Rollback latest transaction cleanly
    const latestTxId = s.transactions[0].id;
    s = deleteTransaction(s, latestTxId);
    ov = computeFinancialOverview(s, '2026-12-15');
    expect(ov.creditCardDebt).toBe(0);
    expect(ov.cycleExpense).toBe(850000);
  });
});
