import { describe, expect, it } from 'vitest';
import {
  executeAssistantAction,
  parseFinancialImageText,
  runLocalAssistant,
} from '../assistantEngine.js';
import { deriveCloudAddresses, normalizeVaultId } from '../autoCloudSync.js';
import { buildTradingSeries, getTrackableScopes, inspectChartEvents } from '../chartEngine.js';
import {
  addCryptoCoin,
  buildCryptoPortfolioHistory,
  computeCryptoPortfolioMetrics,
  deleteCryptoTrade,
  parseExchangeOrderText,
  removeCryptoCoin,
  setCryptoCoinOpening,
  upsertCryptoTrade,
} from '../cryptoEngine.js';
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
  deleteDebtRecord,
  deleteInvestmentHistoryEntry,
  deleteSideProjectPayment,
  deleteTransaction,
  deleteWalletHistoryEntry,
  getCycleWindow,
  payRecurringBill,
  recordInstallmentMonth,
  recordSideProjectPayment,
  setInvestmentOpeningBalance,
  setOpeningBalances,
  settleDebtRecord,
  updateInvestmentValuation,
  updateTransaction,
  upsertDebtRecord,
  upsertSideProject,
  upsertWallet,
} from '../financeEngine.js';
import { formatVND, parseQuickCommand, parseShorthandAmount } from '../quickParser.js';
import {
  COLOR_PRESETS,
  clampByte,
  hexToRgb,
  normalizeRgb,
  rgbToHex,
} from '../themeEngine.js';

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

  it('records pre-existing savings and bank opening balances without inflating current-month inflow or chart spikes', () => {
    let s = createInitialState();
    s = setOpeningBalances(s, {
      wallets: [
        { id: 'w_bank_main', balance: 15000000 },
        { id: 'w_credit_main', currentDebt: 3000000 },
      ],
      investments: [
        { id: 'inv_momo_flex', principal: 35000000, currentValue: 35000000 },
        { id: 'inv_crypto', principal: 20000000, currentValue: 22000000 },
      ],
      date: '2026-12-01',
    });

    const ov = computeFinancialOverview(s, '2026-12-08');
    expect(s.transactions.length).toBe(0);
    expect(ov.cycleIncome).toBe(0); // Pre-existing savings MUST NOT count as monthly inflow!
    expect(ov.cycleExpense).toBe(0);
    expect(ov.liquidCash).toBe(15000000);
    expect(ov.investmentTotalValue).toBe(57000000);
    expect(ov.creditCardDebt).toBe(3000000);
    expect(ov.netWorth).toBe(69000000);

    // Chart baseline must remain flat at opening balance (periodDelta === 0)
    const seriesNet = buildTradingSeries(s, 'all_networth', '1D');
    expect(seriesNet.currentBalance).toBe(69000000);
    expect(seriesNet.periodDelta).toBe(0);
    expect(seriesNet.candles[seriesNet.candles.length - 1].close).toBe(69000000);
    expect(seriesNet.candles[0].open).toBe(69000000);

    // Standalone investment opening helper also keeps cycleIncome = 0
    s = setInvestmentOpeningBalance(s, {
      investmentId: 'inv_momo_flex',
      principal: 40000000,
      currentValue: 40500000,
      date: '2026-12-01',
    });
    const ov2 = computeFinancialOverview(s, '2026-12-08');
    expect(ov2.cycleIncome).toBe(0);
    expect(ov2.netWorth).toBe(74500000);
  });
});

describe('chartEngine TradingView OHLC & Per-Account Tracking', () => {
  it('builds accurate OHLC candles for overall net worth and individual wallet/investment scopes', () => {
    let s = createInitialState();
    s = setOpeningBalances(s, {
      wallets: [{ id: 'w_bank_main', balance: 15000000 }],
      investments: [{ id: 'inv_crypto', principal: 20000000, currentValue: 20000000 }],
      date: '2026-12-01',
    });

    // Real income +25tr and real expense -3tr in main bank
    s = addTransaction(s, {
      kind: 'income',
      amount: 25000000,
      walletId: 'w_bank_main',
      categoryId: 'cat_salary',
      date: '2026-12-05',
      note: 'Lương tháng 12',
    });
    s = addTransaction(s, {
      kind: 'expense',
      amount: 3000000,
      walletId: 'w_bank_main',
      categoryId: 'cat_food',
      date: '2026-12-06',
      note: 'Chi sinh hoạt',
    });
    // Crypto valuation rises +4tr
    s = updateInvestmentValuation(s, {
      investmentId: 'inv_crypto',
      currentValue: 24000000,
      date: '2026-12-07',
      note: 'Crypto tăng giá',
    });

    const scopes = getTrackableScopes(s);
    expect(scopes.some((sc) => sc.id === 'all_networth')).toBe(true);
    expect(scopes.some((sc) => sc.id === 'wallet:w_bank_main')).toBe(true);
    expect(scopes.some((sc) => sc.id === 'inv:inv_crypto')).toBe(true);

    const netSeries = buildTradingSeries(s, 'all_networth', '1D');
    expect(netSeries.currentBalance).toBe(61000000);
    expect(netSeries.periodDelta).toBe(26000000);
    expect(netSeries.candles[netSeries.candles.length - 1].close).toBe(61000000);

    const bankSeries = buildTradingSeries(s, 'wallet:w_bank_main', '1D');
    expect(bankSeries.currentBalance).toBe(37000000);
    expect(bankSeries.periodDelta).toBe(22000000);
    expect(bankSeries.candles[bankSeries.candles.length - 1].close).toBe(37000000);

    const cryptoSeries = buildTradingSeries(s, 'inv:inv_crypto', '1D');
    expect(cryptoSeries.currentBalance).toBe(24000000);
    expect(cryptoSeries.periodDelta).toBe(4000000);
    expect(cryptoSeries.candles[cryptoSeries.candles.length - 1].close).toBe(24000000);
  });
});

describe('themeEngine RGB & Presets', () => {
  it('converts RGB <-> Hex accurately and clamps out-of-range bytes', () => {
    expect(clampByte(-12)).toBe(0);
    expect(clampByte(305)).toBe(255);
    expect(normalizeRgb([200, 70, 40])).toEqual([200, 70, 40]);
    expect(rgbToHex([200, 70, 40])).toBe('#C84628');
    expect(hexToRgb('#C84628')).toEqual([200, 70, 40]);
    expect(COLOR_PRESETS.length).toBeGreaterThanOrEqual(8);
  });
});

describe('autoCloudSync Deterministic Addressing & Validation', () => {
  it('normalizes vault IDs and derives deterministic private cloud addresses', async () => {
    expect(normalizeVaultId('Sổ Tài Chính 2026!')).toBe('so-tai-chinh-2026');

    const a1 = await deriveCloudAddresses('so-ca-nhan-01', 'MatKhauManh#2026', 2500);
    const a2 = await deriveCloudAddresses('  Sổ Cá Nhân 01 ', 'MatKhauManh#2026', 2500);
    const aDiff = await deriveCloudAddresses('so-ca-nhan-01', 'MatKhauKhac#2026', 2500);

    expect(a1.ntfyTopic).toBe(a2.ntfyTopic);
    expect(a1.anchorSlot).toBe(a2.anchorSlot);
    expect(a1.ntfyTopic).not.toBe(aDiff.ntfyTopic);
    expect(a1.ntfyTopic.startsWith('tdt_v3_')).toBe(true);

    await expect(deriveCloudAddresses('so-ca-nhan-01', '1234', 1000)).rejects.toThrow(
      'CLOUD_PASSPHRASE_TOO_SHORT'
    );
    await expect(deriveCloudAddresses('ab', 'MatKhauManh#2026', 1000)).rejects.toThrow(
      'INVALID_VAULT_ID'
    );
  });
});

describe('cryptoEngine 5-CEX Portfolio, Past Trade History & Donut Allocation', () => {
  it('tracks coin CRUD, holdings, cost basis, realized/unrealized PnL, and VND/USDT conversion', () => {
    let s = createInitialState();
    s = addCryptoCoin(s, { symbol: 'BNB', openingQty: 2, openingAvgCostUsdt: 600 });
    expect(s.cryptoPortfolio.coins.some((c) => c.symbol === 'BNB')).toBe(true);

    s = removeCryptoCoin(s, 'BNB');
    expect(s.cryptoPortfolio.coins.some((c) => c.symbol === 'BNB')).toBe(false);

    s = setCryptoCoinOpening(s, { symbol: 'USDT', openingQty: 1000, openingAvgCostUsdt: 1 });
    s = upsertCryptoTrade(s, {
      symbol: 'BTC',
      side: 'buy',
      quantity: 0.1,
      priceUsdt: 40000,
      feeUsdt: 0,
      exchange: 'Bitget',
      date: '2026-12-02',
      time: '10:00',
    });
    s = upsertCryptoTrade(s, {
      symbol: 'BTC',
      side: 'sell',
      quantity: 0.04,
      priceUsdt: 50000,
      feeUsdt: 0,
      exchange: 'Binance',
      date: '2026-12-05',
      time: '15:30',
    });

    const livePrices = {
      BTC: { avgPriceUsdt: 48000, avgChange24h: 2.5, sources: [{ exchange: 'Binance', price: 48000 }] },
    };
    const m = computeCryptoPortfolioMetrics(s.cryptoPortfolio, livePrices, 26000);
    const btc = m.coins.find((c) => c.symbol === 'BTC');
    expect(btc.quantity).toBeCloseTo(0.06, 6);
    expect(btc.avgCostUsdt).toBeCloseTo(40000, 2);
    expect(btc.realizedPnlUsdt).toBeCloseTo(400, 2); // 0.04 * (50k - 40k)
    expect(btc.unrealizedPnlUsdt).toBeCloseTo(480, 2); // 0.06 * (48k - 40k)
    expect(m.totalValueUsdt).toBeCloseTo(1000 + 0.06 * 48000, 2); // 3880 USDT
    expect(m.totalValueVnd).toBe(Math.round(3880 * 26000));
  });

  it('recalculates historical portfolio & Net Worth charts immediately when editing or deleting a past trade', () => {
    let s = createInitialState();
    s = upsertCryptoTrade(s, {
      symbol: 'BTC',
      side: 'buy',
      quantity: 0.1,
      priceUsdt: 45000,
      date: '2026-12-03',
      time: '09:00',
      exchange: 'Bitget',
    });
    const tradeId = s.cryptoPortfolio.trades[0].id;
    const livePrices = { BTC: { avgPriceUsdt: 48000, avgChange24h: 1.2 } };

    const hist1 = buildCryptoPortfolioHistory(s.cryptoPortfolio, {}, livePrices, 'USDT', 26000, '1D');
    const bar1 = hist1.candles.find((c) => c.dateISO === '2026-12-03');
    expect(bar1.close).toBeCloseTo(4500, 1); // 0.1 BTC * 45,000

    // Edit past trade quantity from 0.1 -> 0.25 BTC
    s = upsertCryptoTrade(s, {
      id: tradeId,
      symbol: 'BTC',
      side: 'buy',
      quantity: 0.25,
      priceUsdt: 45000,
      date: '2026-12-03',
      time: '09:00',
      exchange: 'Bitget',
    });
    const hist2 = buildCryptoPortfolioHistory(s.cryptoPortfolio, {}, livePrices, 'USDT', 26000, '1D');
    const bar2 = hist2.candles.find((c) => c.dateISO === '2026-12-03');
    expect(bar2.close).toBeCloseTo(11250, 1); // 0.25 BTC * 45,000

    // Overall Net Worth chart reflects the edited historical trade too
    const nwSeries = buildTradingSeries(s, 'all_networth', '1D', {
      liveCryptoPrices: livePrices,
      liveUsdtVndRate: 26000,
    });
    expect(nwSeries.currentBalance).toBe(Math.round(0.25 * 48000 * 26000));

    // Delete past trade -> chart immediately resets to 0
    s = deleteCryptoTrade(s, tradeId);
    const hist3 = buildCryptoPortfolioHistory(s.cryptoPortfolio, {}, livePrices, 'USDT', 26000, '1D');
    expect(hist3.currentValue).toBe(0);
  });

  it('builds color-coded Net Worth Donut assetAllocation across VND bank, cash, MoMo, USDT, and BTC without double-counting', () => {
    let s = createInitialState();
    s = setOpeningBalances(s, {
      wallets: [
        { id: 'w_bank_main', balance: 20000000 },
        { id: 'w_cash', balance: 5000000 },
      ],
      investments: [{ id: 'inv_momo_flex', principal: 30000000, currentValue: 30000000 }],
      date: '2026-12-01',
    });
    s = setCryptoCoinOpening(s, { symbol: 'USDT', openingQty: 1000, openingAvgCostUsdt: 1 });
    s = setCryptoCoinOpening(s, { symbol: 'BTC', openingQty: 0.05, openingAvgCostUsdt: 45000 });

    const ov = computeFinancialOverview(s, '2026-12-08', {
      liveCryptoPrices: { BTC: { avgPriceUsdt: 50000, avgChange24h: 1.5 } },
      liveUsdtVndRate: 26000,
    });

    // Crypto value = (1000 + 2500) * 26000 = 91,000,000 VND
    expect(ov.cryptoMetrics.totalValueVnd).toBe(91000000);
    expect(ov.netWorth).toBe(20000000 + 5000000 + 30000000 + 91000000);
    expect(ov.cycleIncome).toBe(0);

    const ids = ov.assetAllocation.map((a) => a.id);
    expect(ids).toContain('wallet:w_bank_main');
    expect(ids).toContain('wallet:w_cash');
    expect(ids).toContain('inv:inv_momo_flex');
    expect(ids).toContain('coin:USDT');
    expect(ids).toContain('coin:BTC');
    expect(ids).not.toContain('inv:inv_crypto'); // Never double-counted!

    const pctSum = ov.assetAllocation.reduce((sum, a) => sum + a.percent, 0);
    expect(pctSum).toBeGreaterThan(99.5);
    expect(pctSum).toBeLessThanOrEqual(100.5);
  });

  it('parses Bitget English and Binance Vietnamese order screenshot text cleanly', () => {
    const bitgetSample = `
      Bitget Spot Order Details
      BTC/USDT
      Limit Buy
      Avg. Price 47,250.50 USDT
      Filled 0.05 BTC
      Total 2,362.525 USDT
      Fee 2.36 USDT
      2026-12-05 14:22:10
    `;
    const p1 = parseExchangeOrderText(bitgetSample);
    expect(p1.exchange).toBe('Bitget');
    expect(p1.symbol).toBe('BTC');
    expect(p1.side).toBe('buy');
    expect(p1.priceUsdt).toBeCloseTo(47250.5, 2);
    expect(p1.quantity).toBeCloseTo(0.05, 4);
    expect(p1.feeUsdt).toBeCloseTo(2.36, 2);
    expect(p1.date).toBe('2026-12-05');
    expect(p1.time).toBe('14:22');

    const binanceVnSample = `
      Binance Lịch sử khớp lệnh
      ETH/USDT
      Bán giới hạn
      Giá khớp 2,450.00
      Đã khớp 1.5 ETH
      Thành tiền 3,675.00 USDT
      06/12/2026 09:15
    `;
    const p2 = parseExchangeOrderText(binanceVnSample);
    expect(p2.exchange).toBe('Binance');
    expect(p2.symbol).toBe('ETH');
    expect(p2.side).toBe('sell');
    expect(p2.priceUsdt).toBeCloseTo(2450, 2);
    expect(p2.quantity).toBeCloseTo(1.5, 4);
    expect(p2.date).toBe('2026-12-06');
    expect(p2.time).toBe('09:15');
  });
});

describe('assistantEngine AI Chatbot (Image OCR, Natural Commands & Forensic -25tr Deletion)', () => {
  it('classifies Vietcombank & MoMo screenshot OCR text accurately while ignoring Balance lines', () => {
    const s = createInitialState();

    // 1. Vietcombank outflow screenshot with distracting "Số dư khả dụng" line
    const vcbScreenshotText = `
      VCB Digibank
      Chuyển tiền thành công
      Số tiền: -485,000 VND
      Số dư khả dụng: 42,515,000 VND
      Nội dung: Thanh toan Highlands Coffee giao luu
      Thời gian: 07/12/2026 15:30
    `;
    const res1 = parseFinancialImageText(vcbScreenshotText, s);
    expect(res1.documentType).toBe('bank_or_receipt');
    expect(res1.actions.length).toBe(1);
    expect(res1.actions[0].type).toBe('add_transaction');
    expect(res1.actions[0].payload.kind).toBe('expense');
    expect(res1.actions[0].payload.amount).toBe(485000);
    expect(res1.actions[0].payload.walletId).toBe('w_bank_main');
    expect(res1.actions[0].payload.categoryId).toBe('cat_coffee');
    expect(res1.actions[0].payload.date).toBe('2026-12-07');

    // 2. MoMo inflow screenshot
    const momoInflowText = `
      Ví MoMo
      Nhận tiền thành công
      +2,500,000đ
      Lời nhắn: Hoan tien dat ve
      08/12/2026 10:12
    `;
    const res2 = parseFinancialImageText(momoInflowText, s);
    expect(res2.actions[0].payload.kind).toBe('income');
    expect(res2.actions[0].payload.amount).toBe(2500000);
    expect(res2.actions[0].payload.walletId).toBe('w_momo');
  });

  it('classifies Crypto exchange screenshots and natural buy/sell commands & executes cleanly', () => {
    let s = createInitialState();
    const marketCtx = {
      liveCryptoPrices: { BTC: { avgPriceUsdt: 48000 } },
      liveUsdtVndRate: 26000,
    };

    const resImg = parseFinancialImageText(
      `Bitget Spot\nBTC/USDT\nLimit Buy\nAvg. Price 47,500 USDT\nFilled 0.04 BTC\n2026-12-04 11:00`,
      s,
      marketCtx
    );
    expect(resImg.documentType).toBe('crypto_order');
    expect(resImg.actions[0].type).toBe('add_crypto_trade');
    expect(resImg.actions[0].payload.symbol).toBe('BTC');
    expect(resImg.actions[0].payload.quantity).toBeCloseTo(0.04, 4);

    // Natural text command
    const ov = computeFinancialOverview(s, '2026-12-08', marketCtx);
    const resCmd = runLocalAssistant({
      text: 'mua 0.05 btc giá 48000 trên binance ngày 05/12',
      state: s,
      overview: ov,
      marketCtx,
    });
    expect(resCmd.actions.length).toBe(1);
    expect(resCmd.actions[0].type).toBe('add_crypto_trade');
    expect(resCmd.actions[0].payload.exchange).toBe('Binance');
    expect(resCmd.actions[0].payload.quantity).toBeCloseTo(0.05, 4);

    // Execute via dispatcher and verify portfolio updated
    s = executeAssistantAction(s, resCmd.actions[0]);
    const cm = computeCryptoPortfolioMetrics(s.cryptoPortfolio, marketCtx.liveCryptoPrices, 26000);
    expect(cm.coins.find((c) => c.symbol === 'BTC')?.quantity).toBeCloseTo(0.05, 4);
  });

  it('forensically locates and deletes a past -25tr candle caused by EITHER a transaction OR a hidden wallet balance adjustment', () => {
    // Scenario A: -25tr expense transaction in the past
    let s = createInitialState();
    s = setOpeningBalances(s, {
      wallets: [{ id: 'w_bank_main', balance: 80000000 }],
      date: '2026-12-01',
    });
    s = addTransaction(s, {
      kind: 'expense',
      amount: 25000000,
      walletId: 'w_bank_main',
      categoryId: 'cat_shopping',
      date: '2026-12-05',
      note: 'Nhập nhầm khoản 25tr',
    });

    const ovA = computeFinancialOverview(s, '2026-12-08');
    expect(ovA.netWorth).toBe(55000000);

    const diagA = runLocalAssistant({
      text: 'hiện tại đang tự nhiên có 1 cây -25tr, tìm rồi xóa lý do sinh ra thông tin -25tr',
      state: s,
      overview: ovA,
    });
    expect(diagA.actions.length).toBeGreaterThanOrEqual(1);
    expect(diagA.actions[0].type).toBe('delete_transaction');
    expect(diagA.actions[0].payload.amount).toBe(25000000);

    // Execute deletion -> Net worth and chart immediately recover to 80tr with 0 period delta!
    s = executeAssistantAction(s, diagA.actions[0]);
    expect(computeFinancialOverview(s, '2026-12-08').netWorth).toBe(80000000);
    expect(buildTradingSeries(s, 'all_networth', '1D').periodDelta).toBe(0);

    // Scenario B: Hidden -25tr direct wallet adjustment (NOT in transactions!)
    s = upsertWallet(s, {
      ...s.wallets[0],
      balance: 55000000,
      isOpening: false,
      date: '2026-12-06',
    });
    expect(s.transactions.length).toBe(0);
    expect(buildTradingSeries(s, 'all_networth', '1D').periodDelta).toBe(-25000000);

    const diagB = runLocalAssistant({
      text: 'tìm nguyên nhân cây -25tr và xóa giúp t',
      state: s,
      overview: computeFinancialOverview(s, '2026-12-08'),
    });
    expect(diagB.actions[0].type).toBe('delete_wallet_history');
    expect(diagB.actions[0].altAction).toBeTruthy();

    // Execute delete_wallet_history with revertBalance=true -> restores 80tr & removes -25tr candle!
    s = executeAssistantAction(s, diagB.actions[0], { revertBalance: true });
    expect(computeFinancialOverview(s, '2026-12-08').netWorth).toBe(80000000);
    expect(buildTradingSeries(s, 'all_networth', '1D').periodDelta).toBe(0);
  });

  it('detects multi-transaction same-day clusters summing to -25tr and supports updateTransaction & investment history cleanup', () => {
    let s = createInitialState();
    s = setOpeningBalances(s, {
      wallets: [{ id: 'w_bank_main', balance: 60000000 }],
      investments: [{ id: 'inv_momo_flex', principal: 30000000, currentValue: 30000000 }],
      date: '2026-12-01',
    });
    // Two separate expenses on 2026-12-04 adding up to -25tr
    s = addTransaction(s, {
      kind: 'expense',
      amount: 15000000,
      walletId: 'w_bank_main',
      categoryId: 'cat_shopping',
      date: '2026-12-04',
      note: 'Mua thiết bị đợt 1',
    });
    s = addTransaction(s, {
      kind: 'expense',
      amount: 10000000,
      walletId: 'w_bank_main',
      categoryId: 'cat_shopping',
      date: '2026-12-04',
      note: 'Mua thiết bị đợt 2',
    });

    const diagCluster = runLocalAssistant({
      text: 'tìm cây -25tr',
      state: s,
      overview: computeFinancialOverview(s, '2026-12-08'),
    });
    expect(diagCluster.actions.length).toBe(2);
    expect(diagCluster.actions.every((a) => a.type === 'delete_transaction')).toBe(true);

    // Test updateTransaction cleanly updates balance & ledger
    const firstTxId = s.transactions[0].id;
    s = updateTransaction(s, firstTxId, { amount: 5000000 });
    expect(computeFinancialOverview(s, '2026-12-08').liquidCash).toBe(40000000);

    // Test investment valuation jump inspection & deletion
    s = updateInvestmentValuation(s, {
      investmentId: 'inv_momo_flex',
      currentValue: 20000000,
      date: '2026-12-07',
      note: 'Nhập nhầm định giá',
    });
    const inspected = inspectChartEvents(s, 'all_networth');
    const valEv = inspected.events.find((e) => e.eventType === 'investment_valuation');
    expect(valEv).toBeTruthy();
    expect(valEv.deltaVnd).toBe(-10000000);

    s = deleteInvestmentHistoryEntry(s, 'inv_momo_flex', valEv.id, { revertValue: true });
    expect(s.investments.find((i) => i.id === 'inv_momo_flex')?.currentValue).toBe(30000000);
    // Sanity check direct helper on non-existent entry returns state safely
    expect(deleteWalletHistoryEntry(s, 'missing', 'missing')).toBe(s);
  });

  it('handles natural Vietnamese expense, internal transfer, and live financial Q&A commands', () => {
    let s = createInitialState();
    s = setOpeningBalances(s, {
      wallets: [
        { id: 'w_bank_main', balance: 30000000 },
        { id: 'w_momo', balance: 2000000 },
      ],
      date: '2026-12-01',
    });

    // 1. Natural expense command
    const resExp = runLocalAssistant({
      text: 'vừa ăn trưa 65k bằng momo',
      state: s,
      overview: computeFinancialOverview(s, '2026-12-08'),
    });
    expect(resExp.actions[0].type).toBe('add_transaction');
    expect(resExp.actions[0].payload.amount).toBe(65000);
    expect(resExp.actions[0].payload.walletId).toBe('w_momo');
    s = executeAssistantAction(s, resExp.actions[0]);
    expect(s.wallets.find((w) => w.id === 'w_momo')?.balance).toBe(1935000);

    // 2. Internal transfer command
    const resTrf = runLocalAssistant({
      text: 'chuyển 3tr từ vcb sang momo',
      state: s,
      overview: computeFinancialOverview(s, '2026-12-08'),
    });
    expect(resTrf.actions[0].payload.kind).toBe('transfer');
    expect(resTrf.actions[0].payload.walletId).toBe('w_bank_main');
    expect(resTrf.actions[0].payload.toWalletId).toBe('w_momo');
    s = executeAssistantAction(s, resTrf.actions[0]);
    expect(s.wallets.find((w) => w.id === 'w_bank_main')?.balance).toBe(27000000);
    expect(s.wallets.find((w) => w.id === 'w_momo')?.balance).toBe(4935000);

    // 3. Financial Q&A
    const resQa = runLocalAssistant({
      text: 'tổng tài sản hiện tại bao nhiêu',
      state: s,
      overview: computeFinancialOverview(s, '2026-12-08'),
    });
    expect(resQa.reply).toContain('31.935.000');
  });
});

describe('v6.0.0 Công Nợ & Dự Án (Work vs Payment Progress) & Aggregated Donut Ring', () => {
  it('separates work completion status from payment status and counts unpaid completed projects in receivables', () => {
    let s = createInitialState();
    // Completed-work project with 0% collected yet (must show unpaid & count 10tr in sideProjectsReceivableTotal!)
    s = upsertSideProject(s, {
      name: 'Dự án A - Hoàn thành công việc chưa thu',
      client: 'Đối tác A',
      status: 'completed',
      workProgress: 100,
      expectedValue: 10000000,
      taxMode: 'personal_net',
    });
    // Active project with 50% already paid upfront (initialPaidAmount = 5tr / 10tr)
    s = upsertSideProject(s, {
      name: 'Dự án B - Đã thu 50%',
      client: 'Đối tác B',
      status: 'active',
      workProgress: 60,
      expectedValue: 10000000,
      initialPaidAmount: 5000000,
      taxMode: 'personal_net',
    });

    let ov = computeFinancialOverview(s, '2026-12-08');
    const prjA = ov.sideProjectsSummary.find((p) => p.name.includes('Dự án A'));
    const prjB = ov.sideProjectsSummary.find((p) => p.name.includes('Dự án B'));

    expect(prjA.status).toBe('completed');
    expect(prjA.metrics.workProgress).toBe(100);
    expect(prjA.metrics.paymentStatus).toBe('unpaid');
    expect(prjA.metrics.receivedPercent).toBe(0);
    expect(prjA.metrics.remainingAmount).toBe(10000000);

    expect(prjB.metrics.workProgress).toBe(60);
    expect(prjB.metrics.paymentStatus).toBe('partial');
    expect(prjB.metrics.receivedPercent).toBe(50);
    expect(prjB.metrics.remainingAmount).toBe(5000000);

    // Crucial fix: BOTH completed-unpaid (10tr) + active-partial (5tr) = 15tr pending!
    expect(ov.sideProjectsReceivableTotal).toBe(15000000);

    // Collect 50% (5tr) on Project A -> status remains completed, paymentStatus becomes 'partial' (50%)
    s = recordSideProjectPayment(s, {
      projectId: prjA.id,
      percentOfNet: 50,
      walletId: 'w_bank_main',
      date: '2026-12-08',
    });
    ov = computeFinancialOverview(s, '2026-12-08');
    const prjA2 = ov.sideProjectsSummary.find((p) => p.id === prjA.id);
    expect(prjA2.metrics.paymentStatus).toBe('partial');
    expect(prjA2.metrics.receivedPercent).toBe(50);
    expect(ov.sideProjectsReceivableTotal).toBe(10000000);

    // Delete payment milestone cleanly reverses transaction & resets Project A to unpaid
    const pmtId = prjA2.payments[0].id;
    s = deleteSideProjectPayment(s, prjA.id, pmtId);
    ov = computeFinancialOverview(s, '2026-12-08');
    expect(ov.sideProjectsReceivableTotal).toBe(15000000);
    expect(ov.liquidCash).toBe(0);
  });

  it('tracks loans/debts partial collection (0% / 50% / 100%) plus edit, delete, and unified receivables totals', () => {
    let s = createInitialState();
    // Pre-existing loan of 8tr with 4tr (50%) already collected
    s = createDebtRecord(s, {
      type: 'receivable',
      person: 'Bạn A',
      title: 'Cho mượn đợt 1',
      amount: 8000000,
      initialSettledAmount: 4000000,
      walletId: 'existing',
      date: '2026-12-01',
    });
    // Unpaid loan of 5tr (0%)
    s = createDebtRecord(s, {
      type: 'receivable',
      person: 'Bạn B',
      title: 'Cho mượn đợt 2',
      amount: 5000000,
      walletId: 'existing',
      date: '2026-12-02',
    });

    let ov = computeFinancialOverview(s, '2026-12-08');
    expect(ov.receivableRemaining).toBe(9000000);
    const dA = ov.debtsSummary.find((d) => d.person === 'Bạn A');
    const dB = ov.debtsSummary.find((d) => d.person === 'Bạn B');
    expect(dA.metrics.paymentStatus).toBe('partial');
    expect(dA.metrics.settledPercent).toBe(50);
    expect(dB.metrics.paymentStatus).toBe('unpaid');
    expect(dB.metrics.settledPercent).toBe(0);

    // Collect 50% of Loan B via percentOfPrincipal
    s = settleDebtRecord(s, {
      debtId: dB.id,
      percentOfPrincipal: 50,
      walletId: 'w_bank_main',
      date: '2026-12-08',
    });
    ov = computeFinancialOverview(s, '2026-12-08');
    expect(ov.debtsSummary.find((d) => d.id === dB.id).metrics.settledPercent).toBe(50);
    expect(ov.receivableRemaining).toBe(6500000);
    expect(ov.liquidCash).toBe(2500000);

    // Edit & Delete loan cleanly
    s = upsertDebtRecord(s, { id: dA.id, principal: 10000000, settledAmount: 5000000 });
    expect(computeFinancialOverview(s, '2026-12-08').receivableRemaining).toBe(7500000);
    s = deleteDebtRecord(s, dA.id);
    expect(computeFinancialOverview(s, '2026-12-08').receivableRemaining).toBe(2500000);
  });

  it('groups the default Donut Ring (assetAllocationSummary) cleanly into Bank, E-Wallet, Cash, Savings, Total Crypto, and Receivables', () => {
    let s = createInitialState();
    s = setOpeningBalances(s, {
      wallets: [
        { id: 'w_bank_main', balance: 20000000 },
        { id: 'w_bank_spend', balance: 10000000 },
        { id: 'w_momo', balance: 5000000 },
        { id: 'w_cash', balance: 3000000 },
      ],
      investments: [{ id: 'inv_momo_flex', principal: 12000000, currentValue: 12000000 }],
      date: '2026-12-01',
    });
    s = setCryptoCoinOpening(s, { symbol: 'USDT', openingQty: 1000, openingAvgCostUsdt: 1 });
    s = setCryptoCoinOpening(s, { symbol: 'BTC', openingQty: 0.05, openingAvgCostUsdt: 40000 });
    s = createDebtRecord(s, {
      type: 'receivable',
      person: 'Bạn C',
      amount: 10000000,
      walletId: 'existing',
      date: '2026-12-01',
    });

    const ov = computeFinancialOverview(s, '2026-12-08', {
      liveCryptoPrices: { BTC: { avgPriceUsdt: 40000 } },
      liveUsdtVndRate: 26000,
    });

    const map = new Map(ov.assetAllocationSummary.map((g) => [g.id, g]));
    expect(map.get('group:bank')?.valueVnd).toBe(30000000); // 20tr + 10tr merged!
    expect(map.get('group:ewallet')?.valueVnd).toBe(5000000);
    expect(map.get('group:cash')?.valueVnd).toBe(3000000);
    expect(map.get('group:savings')?.valueVnd).toBe(12000000);
    expect(map.get('group:crypto')?.valueVnd).toBe((1000 + 2000) * 26000); // All coins merged into 1 Crypto group!
    expect(map.get('group:receivable')?.valueVnd).toBe(10000000);
    expect(map.get('group:receivable')?.targetView).toBe('receivables');
  });
});




