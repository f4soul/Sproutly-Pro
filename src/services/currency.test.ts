import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  convertToRub,
  isFallbackRateUsed,
  isValidCurrencyRates,
  parseErApiToCurrencyRates,
  CurrencyRates,
} from './currency';

const MOCK_CBR_RATES: CurrencyRates = {
  Date: '2026-12-10T11:30:00+03:00',
  PreviousDate: '2026-12-09T11:30:00+03:00',
  PreviousURL: '',
  Timestamp: '2026-12-10T11:30:00+03:00',
  Valute: {
    USD: { ID: 'R01235', NumCode: '840', CharCode: 'USD', Nominal: 1, Name: 'USD', Value: 92.5, Previous: 91.8 },
    EUR: { ID: 'R01239', NumCode: '978', CharCode: 'EUR', Nominal: 1, Name: 'EUR', Value: 100.2, Previous: 99.5 },
    CNY: { ID: 'R01375', NumCode: '156', CharCode: 'CNY', Nominal: 1, Name: 'CNY', Value: 12.8, Previous: 12.7 },
    JPY: { ID: 'R01820', NumCode: '392', CharCode: 'JPY', Nominal: 100, Name: 'JPY', Value: 61.5, Previous: 61.0 },
  },
};

describe('currency service', () => {
  describe('isValidCurrencyRates', () => {
    it('accepts a valid CBR payload', () => {
      assert.equal(isValidCurrencyRates(MOCK_CBR_RATES), true);
    });

    it('rejects null, primitives, and malformed payloads', () => {
      assert.equal(isValidCurrencyRates(null), false);
      assert.equal(isValidCurrencyRates('<html>error</html>'), false);
      assert.equal(isValidCurrencyRates({}), false);
      assert.equal(isValidCurrencyRates({ Valute: {} }), false);
      assert.equal(
        isValidCurrencyRates({
          Valute: {
            USD: { CharCode: 'USD', Nominal: 0, Value: 90 },
          },
        }),
        false
      );
    });
  });

  describe('parseErApiToCurrencyRates', () => {
    it('inverts RUB rates from open.er-api.com into CBR-compatible format', () => {
      const parsed = parseErApiToCurrencyRates({
        result: 'success',
        time_last_update_utc: 'Thu, 10 Dec 2026 00:00:01 +0000',
        rates: {
          RUB: 1,
          USD: 0.01,
          EUR: 0.008,
          BAD: 0,
          NEG: -5,
        },
      });

      assert.ok(parsed);
      assert.equal(parsed.Valute.USD.Value, 100);
      assert.equal(parsed.Valute.USD.Nominal, 1);
      assert.equal(parsed.Valute.EUR.Value, 125);
      assert.equal(parsed.Valute.BAD, undefined);
      assert.equal(parsed.Valute.NEG, undefined);
    });

    it('returns null for unsuccessful or empty responses', () => {
      assert.equal(parseErApiToCurrencyRates({ result: 'error' }), null);
      assert.equal(parseErApiToCurrencyRates({ result: 'success', rates: {} }), null);
    });
  });

  describe('convertToRub', () => {
    it('returns RUB amount directly and guards against non-finite amounts', () => {
      assert.equal(convertToRub(15000, 'RUB', MOCK_CBR_RATES), 15000);
      assert.equal(convertToRub(15000, ' rub ', MOCK_CBR_RATES), 15000);
      assert.equal(convertToRub(Number.NaN, 'USD', MOCK_CBR_RATES), 0);
      assert.equal(convertToRub(Number.POSITIVE_INFINITY, 'USD', MOCK_CBR_RATES), 0);
    });

    it('converts currencies with Nominal = 1 and Nominal = 100 accurately', () => {
      assert.equal(convertToRub(100, 'USD', MOCK_CBR_RATES), 9250);
      assert.equal(convertToRub(100, 'usd', MOCK_CBR_RATES), 9250);
      assert.equal(convertToRub(1000, 'JPY', MOCK_CBR_RATES), 615);
    });

    it('falls back safely when rates are null or nominal is invalid', () => {
      assert.equal(convertToRub(100, 'USD', null), 9000);
      assert.equal(convertToRub(100, 'EUR', null), 9800);
      assert.equal(convertToRub(100, 'CNY', null), 1250);
      assert.equal(convertToRub(100, 'GBP', null), 100);

      const brokenRates: CurrencyRates = {
        Date: '2026-12-10',
        PreviousDate: '2026-12-09',
        PreviousURL: '',
        Timestamp: '2026-12-10',
        Valute: {
          USD: { ID: '1', NumCode: '840', CharCode: 'USD', Nominal: 0, Name: 'USD', Value: 90, Previous: 90 },
        },
      };
      assert.equal(convertToRub(100, 'USD', brokenRates), 9000);
    });
  });

  describe('isFallbackRateUsed', () => {
    it('returns false for RUB regardless of rates availability', () => {
      assert.equal(isFallbackRateUsed('RUB', null), false);
      assert.equal(isFallbackRateUsed(' rub ', null), false);
      assert.equal(isFallbackRateUsed('RUB', MOCK_CBR_RATES), false);
    });

    it('returns false when live rates contain a valid quote for the currency', () => {
      assert.equal(isFallbackRateUsed('USD', MOCK_CBR_RATES), false);
      assert.equal(isFallbackRateUsed('usd', MOCK_CBR_RATES), false);
      assert.equal(isFallbackRateUsed('JPY', MOCK_CBR_RATES), false);
    });

    it('returns true when rates are missing, currency is absent, or quote is invalid', () => {
      assert.equal(isFallbackRateUsed('USD', null), true);
      assert.equal(isFallbackRateUsed('GBP', MOCK_CBR_RATES), true);

      const brokenRates: CurrencyRates = {
        Date: '2026-12-10',
        PreviousDate: '2026-12-09',
        PreviousURL: '',
        Timestamp: '2026-12-10',
        Valute: {
          USD: { ID: '1', NumCode: '840', CharCode: 'USD', Nominal: 0, Name: 'USD', Value: 90, Previous: 90 },
          EUR: { ID: '2', NumCode: '978', CharCode: 'EUR', Nominal: 1, Name: 'EUR', Value: 0, Previous: 90 },
        },
      };
      assert.equal(isFallbackRateUsed('USD', brokenRates), true);
      assert.equal(isFallbackRateUsed('EUR', brokenRates), true);
    });
  });
});
