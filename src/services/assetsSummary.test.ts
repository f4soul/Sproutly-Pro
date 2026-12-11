import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateCashCurrencyBreakdown,
  calculateCashFxStats,
  calculateCashTotalRub,
  calculateInvestmentStats,
  getEffectiveInvestmentDeductions,
  getSortableTime,
  groupCashAssets,
  groupInvestmentAssets,
  isInvestmentDeductionEligible,
} from './assetsSummary';
import { CurrencyRates } from './currency';
import { getCryptoRate } from './crypto';
import { CashAsset, InvestmentAsset } from '../types';

const MOCK_RATES: CurrencyRates = {
  Date: '2026-12-10T11:30:00+03:00',
  PreviousDate: '2026-12-09T11:30:00+03:00',
  PreviousURL: '',
  Timestamp: '2026-12-10T11:30:00+03:00',
  Valute: {
    USD: { ID: 'R01235', NumCode: '840', CharCode: 'USD', Nominal: 1, Name: 'USD', Value: 100, Previous: 99 },
    EUR: { ID: 'R01239', NumCode: '978', CharCode: 'EUR', Nominal: 1, Name: 'EUR', Value: 110, Previous: 109 },
    CNY: { ID: 'R01375', NumCode: '156', CharCode: 'CNY', Nominal: 1, Name: 'CNY', Value: 14, Previous: 13.9 },
  },
};

describe('assetsSummary', () => {
  describe('getSortableTime', () => {
    it('parses YYYY-MM-DD and Date values into finite timestamps', () => {
      const t1 = getSortableTime('2026-01-15');
      const t2 = getSortableTime('2026-02-20');
      assert.ok(Number.isFinite(t1) && t1 > 0);
      assert.ok(t2 > t1);

      const d = new Date(2026, 4, 1);
      assert.equal(getSortableTime(d), d.getTime());
    });

    it('falls back to updatedAt or 0 on invalid/missing dates and never returns NaN', () => {
      assert.equal(getSortableTime('not-a-date', 1700000000000), 1700000000000);
      assert.equal(getSortableTime(new Date('invalid'), 12345), 12345);
      assert.equal(getSortableTime(undefined, undefined), 0);
      assert.equal(Number.isNaN(getSortableTime('invalid', Number.NaN)), false);
    });
  });

  describe('investment grouping & stats', () => {
    it('separates accounts of the same broker by currency and computes native + RUB totals', () => {
      const assets: InvestmentAsset[] = [
        {
          id: 1,
          name: 'Т-Инвестиции',
          type: 'brokerage',
          amount: 100000,
          currentValue: 120000,
          currency: 'RUB',
          startDate: new Date(2026, 0, 10),
        },
        {
          id: 2,
          name: '  т-инвестиции ',
          type: 'brokerage',
          amount: 50000,
          currentValue: 60000,
          currency: 'RUB',
          startDate: new Date(2026, 1, 10),
        },
        {
          id: 3,
          name: 'Т-Инвестиции',
          type: 'brokerage',
          amount: 1000,
          currentValue: 1200,
          currency: 'USD',
          startDate: new Date(2026, 2, 10),
        },
      ];

      const groups = groupInvestmentAssets(assets, MOCK_RATES);
      assert.equal(groups.length, 2);

      // Newest first -> USD group (March 2026) then RUB group (Feb 2026)
      assert.equal(groups[0].aggregate.currency, 'USD');
      assert.equal(groups[0].aggregate.totalContributed, 1000);
      assert.equal(groups[0].aggregate.totalCurrent, 1200);
      assert.equal(groups[0].aggregate.totalCurrentRub, 120000);
      assert.equal(groups[0].aggregate.profitPercent, 20);

      assert.equal(groups[1].aggregate.currency, 'RUB');
      assert.equal(groups[1].items.length, 2);
      assert.equal(groups[1].aggregate.totalContributed, 150000);
      assert.equal(groups[1].aggregate.totalCurrent, 180000);

      const headerStats = calculateInvestmentStats(assets, MOCK_RATES);
      assert.equal(headerStats.totalContributed, 250000);
      assert.equal(headerStats.totalCurrent, 300000);
      assert.equal(headerStats.profit, 50000);
    });

    it('counts deductionsReceived only for IIS type A and type 3', () => {
      assert.equal(isInvestmentDeductionEligible({ type: 'iis', iisType: 'A' }), true);
      assert.equal(isInvestmentDeductionEligible({ type: 'iis', iisType: '3' }), true);
      assert.equal(isInvestmentDeductionEligible({ type: 'iis', iisType: 'B' }), false);
      assert.equal(isInvestmentDeductionEligible({ type: 'brokerage' }), false);

      const assets: InvestmentAsset[] = [
        {
          id: 1,
          name: 'Сбер',
          type: 'brokerage',
          amount: 100000,
          currentValue: 110000,
          currency: 'RUB',
          startDate: new Date(2026, 0, 1),
          deductionsReceived: 52000,
        },
        {
          id: 2,
          name: 'ВТБ',
          type: 'iis',
          iisType: 'B',
          amount: 100000,
          currentValue: 110000,
          currency: 'RUB',
          startDate: new Date(2026, 0, 1),
          deductionsReceived: 52000,
        },
        {
          id: 3,
          name: 'Т-Инвестиции',
          type: 'iis',
          iisType: 'A',
          amount: 400000,
          currentValue: 450000,
          currency: 'RUB',
          startDate: new Date(2026, 0, 1),
          deductionsReceived: 52000,
        },
      ];

      assert.equal(getEffectiveInvestmentDeductions(assets[0]), 0);
      assert.equal(getEffectiveInvestmentDeductions(assets[1]), 0);
      assert.equal(getEffectiveInvestmentDeductions(assets[2]), 52000);

      const stats = calculateInvestmentStats(assets, MOCK_RATES);
      assert.equal(stats.totalDeductions, 52000);
    });

    it('sorts stably even with null or invalid startDate', () => {
      const assets: InvestmentAsset[] = [
        {
          id: 1,
          name: 'Брокер 1',
          type: 'brokerage',
          amount: 100,
          currentValue: 100,
          currency: 'RUB',
          startDate: null,
          updatedAt: 1000,
        },
        {
          id: 2,
          name: 'Брокер 2',
          type: 'brokerage',
          amount: 100,
          currentValue: 100,
          currency: 'RUB',
          startDate: new Date('invalid'),
          updatedAt: 5000,
        },
      ];
      const groups = groupInvestmentAssets(assets, MOCK_RATES);
      assert.equal(groups.length, 2);
      assert.equal(groups[0].items[0].name, 'Брокер 2');
    });
  });

  describe('cash grouping & fx stats', () => {
    it('preserves historical contributed RUB even when live rates are null', () => {
      const cash: CashAsset[] = [
        {
          id: 1,
          name: 'USD',
          currency: 'USD',
          amount: 1000,
          exchangeRateOnOpen: 85,
          purchaseDate: '2026-01-10',
        },
      ];

      const offlineGroups = groupCashAssets(cash, null);
      assert.equal(offlineGroups[0].aggregate.totalContributedRub, 85000);
      assert.equal(offlineGroups[0].aggregate.hasDynamics, false);

      const onlineGroups = groupCashAssets(cash, MOCK_RATES);
      assert.equal(onlineGroups[0].aggregate.totalContributedRub, 85000);
      assert.equal(onlineGroups[0].aggregate.totalConvertedRub, 100000);
      assert.equal(onlineGroups[0].aggregate.hasDynamics, true);
      assert.equal(onlineGroups[0].aggregate.profitValue, 15000);

      const fx = calculateCashFxStats(cash, MOCK_RATES);
      assert.equal(fx.hasDynamics, true);
      assert.equal(fx.profit, 15000);
      assert.equal(calculateCashTotalRub(cash, MOCK_RATES), 100000);
    });

    it('orders currency breakdown chronologically and handles malformed dates safely', () => {
      const cash: CashAsset[] = [
        { id: 1, name: 'EUR', currency: 'EUR', amount: 500, purchaseDate: 'invalid-date', updatedAt: 3000 },
        { id: 2, name: 'USD', currency: 'USD', amount: 200, purchaseDate: '2026-03-01', updatedAt: 2000 },
        { id: 3, name: 'RUB', currency: 'RUB', amount: 10000, purchaseDate: '2026-01-01', updatedAt: 1000 },
      ];

      const breakdown = calculateCashCurrencyBreakdown(cash);
      assert.deepEqual(breakdown, [
        ['RUB', 10000],
        ['USD', 200],
        ['EUR', 500],
      ]);
    });
  });

  describe('crypto rate lookup normalization', () => {
    it('looks up tickers case-insensitively with whitespace trimmed', () => {
      const mockCryptoRates = {
        BTC: { rub: 8500000, usd: 92000 },
        USDT: { rub: 92.5, usd: 1 },
      };
      assert.equal(getCryptoRate('btc', 'rub', mockCryptoRates), 8500000);
      assert.equal(getCryptoRate(' BTC ', 'usd', mockCryptoRates), 92000);
      assert.equal(getCryptoRate('usdt', 'rub', mockCryptoRates), 92.5);
      assert.equal(getCryptoRate('UNKNOWN', 'rub', mockCryptoRates), null);
    });
  });
});
