import { logger } from '../lib/logger';
import { TaxBracket } from '../types';
import { getOfficialTaxBrackets } from './constants';

export const calculateProgressiveTaxDetailed = (
  gross: number, 
  year: number, 
  taxBrackets?: Record<number, TaxBracket[]>,
  deduction: number = 0
) => {
  // gross here is the main taxable income base (salary, bonuses, etc.)
  // deduction reduces the taxable base; NDFL is rounded to whole rubles per п. 6 ст. 52 НК РФ
  const safeGross = Number.isFinite(gross) ? Math.max(0, gross) : 0;
  const safeDeduction = Number.isFinite(deduction) ? Math.max(0, deduction) : 0;
  const taxableBase = Math.max(0, safeGross - safeDeduction);
  let remaining = taxableBase;
  let cumRawTax = 0;
  let prevRoundedCumTax = 0;
  const brackets = [];
  const scale = taxBrackets?.[year] || taxBrackets?.[2025] || getOfficialTaxBrackets(year);

  let previousLimit = 0;

  for (let index = 0; index < scale.length; index++) {
    const bracket = scale[index];
    const actualLimit =
      bracket.limit === null || bracket.limit === undefined || !Number.isFinite(bracket.limit)
        ? Infinity
        : bracket.limit;
    const safeRate = Number.isFinite(bracket.rate) ? Math.max(0, bracket.rate) : 0;

    if (remaining > 0) {
      const bracketSize = actualLimit === Infinity ? Infinity : Math.max(0, actualLimit - previousLimit);
      if (bracketSize > 0) {
        const amountInBracket = Math.min(remaining, bracketSize);
        cumRawTax += amountInBracket * safeRate;
        const roundedCumTax = Math.round(cumRawTax);
        const bracketTax = Math.max(0, roundedCumTax - prevRoundedCumTax);
        prevRoundedCumTax = roundedCumTax;
        brackets.push({ rate: safeRate * 100, amount: amountInBracket, tax: bracketTax, label: bracket.label });
        remaining -= amountInBracket;
      }
    }
    previousLimit = Math.max(previousLimit, actualLimit === Infinity ? previousLimit : actualLimit);
  }

  return { tax: prevRoundedCumTax, brackets };
};

/**
 * Calculates NDFL on bank deposit interest as a separate passive income tax base (п. 1.1 ст. 224 НК РФ):
 * - Does NOT combine with salary/bonuses and does NOT apply main-base deductions.
 * - 2025+: 13% up to 2,400,000 ₽ and 15% above 2,400,000 ₽ (<= 2024: threshold 5,000,000 ₽).
 * - If the user explicitly configured a higher base rate (e.g. 15%), it is respected.
 * - Result is rounded to whole rubles per п. 6 ст. 52 НК РФ.
 */
export const calculateDepositInterestTax = (
  taxableDepositIncome: number,
  year: number,
  configuredRatePercent: number = 13
): number => {
  const safeBase = Number.isFinite(taxableDepositIncome) ? Math.max(0, taxableDepositIncome) : 0;
  if (safeBase === 0) return 0;

  const threshold = year >= 2025 ? 2_400_000 : 5_000_000;
  const normalizedRate =
    Number.isFinite(configuredRatePercent) && configuredRatePercent > 0
      ? configuredRatePercent / 100
      : 0.13;
  const baseRate = normalizedRate;
  const upperRate = Math.max(0.15, baseRate);

  const lowerPart = Math.min(safeBase, threshold);
  const upperPart = Math.max(0, safeBase - threshold);

  return Math.round(lowerPart * baseRate + upperPart * upperRate);
};

const formatterCache = new Map<string, Intl.NumberFormat>();

function getCurrencyFormatter(currency: string) {
  if (!formatterCache.has(currency)) {
    formatterCache.set(currency, new Intl.NumberFormat('ru-RU', {
      style: 'currency',
      currency: currency,
      currencyDisplay: 'narrowSymbol',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }));
  }
  return formatterCache.get(currency)!;
}

const numberFormatter = new Intl.NumberFormat('ru-RU', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export const formatCurrency = (value: number, currencyCode: string = 'RUB') => {
  let validCurrency = currencyCode;
  
  if (validCurrency === '₽') {
    validCurrency = 'RUB'; // Map old stored values
  }

  try {
    return getCurrencyFormatter(validCurrency).format(value);
  } catch {
    logger.error('Invalid currency code:', validCurrency);
    // Fallback if the code is really invalid
    return getCurrencyFormatter('RUB').format(value);
  }
};

export const formatNumber = (value: number) => {
  return numberFormatter.format(value);
};
