import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyCryptoHistoryNeed,
  extractLegacyPurchaseRate,
  formatCryptoRate,
  resolveCryptoPurchaseRate,
} from './cryptoPurchaseRate';

const TODAY = '2026-12-10';

test('priority 1: manual purchaseRate overrides everything including legacy, amount, and market', () => {
  const res = resolveCryptoPurchaseRate({
    ticker: 'BTC',
    amount: 12000,
    quantity: 0.002,
    purchaseDate: '2026-05-01',
    todayDateKey: TODAY,
    manualPurchaseRate: 65000,
    comment: 'Курс покупки: 70000',
    usdtRubRate: { rate: 85, source: 'coingecko' },
    coinUsdtRate: { rate: 62000, source: 'bybit' },
  });

  assert.equal(res.status, 'resolved');
  assert.equal(res.rate, 65000);
  assert.equal(res.unit, 'USDT');
  assert.equal(res.source, 'manual');
  assert.equal(res.isApproximate, false);
  assert.equal(res.needsUsdtRubHistory, false);
  assert.equal(res.needsCoinHistory, false);
});

test('priority 2: legacy comment rate is used when manual purchaseRate is missing', () => {
  const legacy = extractLegacyPurchaseRate('Биржа OKX • Курс покупки: 78 634,6');
  assert.equal(legacy.rate, 78634.6);
  assert.equal(legacy.cleanComment, 'Биржа OKX');

  const res = resolveCryptoPurchaseRate({
    ticker: 'BTC',
    amount: 12000,
    quantity: 0.002,
    purchaseDate: '2026-05-01',
    todayDateKey: TODAY,
    comment: 'Биржа OKX • Курс покупки: 78 634,6',
    usdtRubRate: { rate: 85, source: 'coingecko' },
  });

  assert.equal(res.status, 'resolved');
  assert.equal(res.rate, 78634.6);
  assert.equal(res.source, 'legacy');
  assert.equal(res.isApproximate, false);
});

test('priority 3 (USDT): positive amount and quantity compute RUB per USDT', () => {
  const res = resolveCryptoPurchaseRate({
    ticker: 'usdt',
    amount: 82480,
    quantity: 1000,
    purchaseDate: '2026-05-01',
    todayDateKey: TODAY,
  });

  assert.equal(res.status, 'resolved');
  assert.equal(res.rate, 82.48);
  assert.equal(res.unit, 'RUB');
  assert.equal(res.source, 'amount');
  assert.equal(res.isApproximate, false);
  assert.equal(res.needsUsdtRubHistory, false);
  assert.equal(res.needsCoinHistory, false);
});

test('priority 3 (non-USDT): positive amount and quantity compute actual entry price in USDT via historical USDT/RUB', () => {
  const res = resolveCryptoPurchaseRate({
    ticker: 'ETH',
    amount: 12000,
    quantity: 0.002254,
    purchaseDate: '2026-05-01',
    todayDateKey: TODAY,
    usdtRubRate: { rate: 85.5, source: 'coingecko' },
    coinUsdtRate: { rate: 1456.21, source: 'bybit' },
  });

  assert.equal(res.status, 'resolved');
  assert.equal(res.unit, 'USDT');
  assert.equal(res.source, 'amount');
  assert.equal(res.isApproximate, false);
  assert.ok(Math.abs((res.rate ?? 0) - (12000 / 0.002254) / 85.5) < 1e-9);
  assert.equal(res.needsUsdtRubHistory, true);
  assert.equal(res.needsCoinHistory, false);
});

test('switching ticker with filled amount and quantity keeps identical calculated purchase rate', () => {
  const eth = resolveCryptoPurchaseRate({
    ticker: 'ETH',
    amount: 12000,
    quantity: 0.002254,
    purchaseDate: '2026-05-01',
    todayDateKey: TODAY,
    usdtRubRate: { rate: 85.5, source: 'coingecko' },
  });
  const btc = resolveCryptoPurchaseRate({
    ticker: 'BTC',
    amount: 12000,
    quantity: 0.002254,
    purchaseDate: '2026-05-01',
    todayDateKey: TODAY,
    usdtRubRate: { rate: 85.5, source: 'coingecko' },
  });

  assert.equal(eth.rate, btc.rate);
  assert.equal(eth.source, 'amount');
  assert.equal(btc.source, 'amount');
});

test('priority 4 (non-USDT): falls back to historical market rate when amount or quantity is missing', () => {
  const res = resolveCryptoPurchaseRate({
    ticker: 'ETH',
    amount: 0,
    quantity: 0,
    purchaseDate: '2026-05-01',
    todayDateKey: TODAY,
    coinUsdtRate: { rate: 1456.21, source: 'bybit' },
  });

  assert.equal(res.status, 'resolved');
  assert.equal(res.rate, 1456.21);
  assert.equal(res.unit, 'USDT');
  assert.equal(res.source, 'historical');
  assert.equal(res.isApproximate, false);
  assert.equal(res.needsCoinHistory, true);
  assert.equal(res.needsUsdtRubHistory, false);
});

test('loading state returns null rate and loading status instead of flashing temporary live rate', () => {
  const loadingUsdt = resolveCryptoPurchaseRate({
    ticker: 'BTC',
    amount: 50000,
    quantity: 0.01,
    purchaseDate: '2026-05-01',
    todayDateKey: TODAY,
    usdtRubRate: { rate: 90, source: 'live', isFallbackLive: true },
    usdtRubLoading: true,
  });

  assert.equal(loadingUsdt.status, 'loading');
  assert.equal(loadingUsdt.rate, null);

  const loadingCoin = resolveCryptoPurchaseRate({
    ticker: 'BTC',
    amount: 0,
    quantity: 0,
    purchaseDate: '2026-05-01',
    todayDateKey: TODAY,
    coinUsdtRate: null,
    coinUsdtLoading: true,
  });

  assert.equal(loadingCoin.status, 'loading');
  assert.equal(loadingCoin.rate, null);
});

test('CBR USD fallback (>365 days) and live fallbacks are explicitly flagged as approximate', () => {
  const cbr = resolveCryptoPurchaseRate({
    ticker: 'BTC',
    amount: 100000,
    quantity: 0.02,
    purchaseDate: '2024-01-15',
    todayDateKey: TODAY,
    usdtRubRate: { rate: 89.2, source: 'cbr' },
  });
  assert.equal(cbr.status, 'resolved');
  assert.equal(cbr.source, 'amount_cbr');
  assert.equal(cbr.isApproximate, true);

  const liveFallbackAmount = resolveCryptoPurchaseRate({
    ticker: 'BTC',
    amount: 100000,
    quantity: 0.02,
    purchaseDate: '2026-05-01',
    todayDateKey: TODAY,
    usdtRubRate: { rate: 85, source: 'live', isFallbackLive: true },
  });
  assert.equal(liveFallbackAmount.status, 'resolved');
  assert.equal(liveFallbackAmount.source, 'amount_live');
  assert.equal(liveFallbackAmount.isApproximate, true);

  const liveFallbackCoin = resolveCryptoPurchaseRate({
    ticker: 'SOL',
    amount: 0,
    quantity: 0,
    purchaseDate: '2026-05-01',
    todayDateKey: TODAY,
    coinUsdtRate: { rate: 180, source: 'live', isFallbackLive: true },
  });
  assert.equal(liveFallbackCoin.status, 'resolved');
  assert.equal(liveFallbackCoin.source, 'live');
  assert.equal(liveFallbackCoin.isApproximate, true);
});

test('future purchase date marks result as future approximate estimate', () => {
  const futureCoin = resolveCryptoPurchaseRate({
    ticker: 'ETH',
    amount: 0,
    quantity: 0,
    purchaseDate: '2027-01-01',
    todayDateKey: TODAY,
    coinUsdtRate: { rate: 2500, source: 'live', isFallbackLive: true, isFutureDate: true },
  });
  assert.equal(futureCoin.status, 'resolved');
  assert.equal(futureCoin.source, 'future');
  assert.equal(futureCoin.isApproximate, true);

  const futureAmount = resolveCryptoPurchaseRate({
    ticker: 'ETH',
    amount: 10000,
    quantity: 0.1,
    purchaseDate: '2027-01-01',
    todayDateKey: TODAY,
    usdtRubRate: { rate: 90, source: 'live', isFallbackLive: true, isFutureDate: true },
  });
  assert.equal(futureAmount.status, 'resolved');
  assert.equal(futureAmount.source, 'future');
  assert.equal(futureAmount.isApproximate, true);
});

test('unknown ticker without market history or amount returns unavailable (no NaN or false 0)', () => {
  const res = resolveCryptoPurchaseRate({
    ticker: 'UNKNOWNCOIN',
    amount: 0,
    quantity: 0,
    purchaseDate: '2026-05-01',
    todayDateKey: TODAY,
    coinUsdtRate: null,
    coinUsdtLoading: false,
  });

  assert.equal(res.status, 'unavailable');
  assert.equal(res.rate, null);
});

test('zero, negative, or non-finite amount/quantity do not trigger amount-based division', () => {
  for (const [amount, quantity] of [
    [0, 1],
    [1000, 0],
    [-1000, 1],
    [1000, -1],
    [Number.NaN, 1],
    [1000, Number.POSITIVE_INFINITY],
  ]) {
    const res = resolveCryptoPurchaseRate({
      ticker: 'BTC',
      amount,
      quantity,
      purchaseDate: '2026-05-01',
      todayDateKey: TODAY,
      coinUsdtRate: { rate: 60000, source: 'bybit' },
    });
    assert.equal(res.source, 'historical');
    assert.equal(res.rate, 60000);
    assert.equal(res.needsCoinHistory, true);
    assert.equal(res.needsUsdtRubHistory, false);
  }
});

test('classifyCryptoHistoryNeed skips coin history when amount & quantity are positive and skips all for manual/legacy', () => {
  const manual = classifyCryptoHistoryNeed({
    ticker: 'BTC',
    amount: 1000,
    quantity: 0.1,
    manualPurchaseRate: 50000,
  });
  assert.equal(manual.hasManualOrLegacyRate, true);
  assert.equal(manual.needsUsdtRubHistory, false);
  assert.equal(manual.needsCoinHistory, false);

  const legacy = classifyCryptoHistoryNeed({
    ticker: 'BTC',
    amount: 1000,
    quantity: 0.1,
    comment: 'Курс покупки: 50000',
  });
  assert.equal(legacy.hasManualOrLegacyRate, true);
  assert.equal(legacy.needsUsdtRubHistory, false);
  assert.equal(legacy.needsCoinHistory, false);

  const amountBased = classifyCryptoHistoryNeed({
    ticker: 'ETH',
    amount: 12000,
    quantity: 0.05,
  });
  assert.equal(amountBased.needsUsdtRubHistory, true);
  assert.equal(amountBased.needsCoinHistory, false);

  const marketBased = classifyCryptoHistoryNeed({
    ticker: 'ETH',
    amount: 0,
    quantity: 0,
  });
  assert.equal(marketBased.needsUsdtRubHistory, false);
  assert.equal(marketBased.needsCoinHistory, true);
});

test('formatCryptoRate preserves microcap precision without rounding small non-zero prices to 0', () => {
  assert.equal(formatCryptoRate(0.0000001, { isUsdt: false }), '0,0000001');
  assert.equal(formatCryptoRate(0.000001, { isUsdt: false }), '0,000001');
  assert.equal(formatCryptoRate(0.00001, { isUsdt: false }), '0,00001');
  assert.equal(formatCryptoRate(0.001, { isUsdt: false }), '0,001');
  assert.equal(formatCryptoRate(0.0000001, { isUsdt: false, minFractionDigits: 2 }), '0,0000001');
  assert.equal(formatCryptoRate(0.2451, { isUsdt: false }), '0,2451');
  assert.equal(formatCryptoRate(82.48, { isUsdt: true }), '82,48');
});
