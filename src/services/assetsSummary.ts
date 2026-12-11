import { CashAsset, InvestmentAsset } from '../types';
import { convertToRub, CurrencyRates } from './currency';
import { parseISOLocalDate } from '../lib/utils';

/**
 * Safely converts a Date, YYYY-MM-DD string, or ISO string into a finite epoch timestamp.
 * Falls back to updatedAt or 0 so Array.prototype.sort never receives NaN.
 */
export function getSortableTime(
  dateVal?: string | Date | null,
  updatedAt?: number
): number {
  if (dateVal instanceof Date) {
    const t = dateVal.getTime();
    if (Number.isFinite(t)) return t;
  } else if (typeof dateVal === 'string' && dateVal.trim() !== '') {
    const trimmed = dateVal.trim();
    const localDate = /^\d{4}-\d{2}-\d{2}$/.test(trimmed)
      ? parseISOLocalDate(trimmed)
      : null;
    if (localDate) {
      const t = localDate.getTime();
      if (Number.isFinite(t)) return t;
    }
    const parsed = new Date(trimmed).getTime();
    if (Number.isFinite(parsed)) return parsed;
  }

  if (typeof updatedAt === 'number' && Number.isFinite(updatedAt)) {
    return updatedAt;
  }
  return 0;
}

export interface CashGroupAggregate {
  totalAmount: number;
  totalConvertedRub: number;
  totalContributedRub: number;
  currentRate: number;
  hasDynamics: boolean;
  profitValue: number;
  profitPercent: number;
}

export interface CashGroup {
  key: string;
  items: CashAsset[];
  aggregate: CashGroupAggregate;
}

export interface CashFxStats {
  hasDynamics: boolean;
  totalContributed: number;
  totalCurrent: number;
  profit: number;
  profitPercent: number;
}

export function getValuteRate(currency: string, rates: CurrencyRates | null): number {
  if (!currency || currency === 'RUB' || !rates?.Valute) return 0;
  const valute = rates.Valute[currency];
  if (
    !valute ||
    !Number.isFinite(valute.Value) ||
    !Number.isFinite(valute.Nominal) ||
    valute.Nominal <= 0 ||
    valute.Value <= 0
  ) {
    return 0;
  }
  return valute.Value / valute.Nominal;
}

export function calculateCashTotalRub(
  activeAssets: CashAsset[],
  rates: CurrencyRates | null
): number {
  return activeAssets.reduce((sum, asset) => {
    const amount = Number.isFinite(asset.amount) ? asset.amount : 0;
    return sum + convertToRub(amount, asset.currency || 'RUB', rates);
  }, 0);
}

export function groupCashAssets(
  activeAssets: CashAsset[],
  rates: CurrencyRates | null
): CashGroup[] {
  const groups: Record<string, CashAsset[]> = {};
  activeAssets.forEach((asset) => {
    const key = (asset.currency || 'RUB').toUpperCase();
    if (!groups[key]) groups[key] = [];
    groups[key].push(asset);
  });

  return Object.entries(groups)
    .map(([key, group]) => {
      const sortedGroup = [...group].sort((a, b) => {
        const timeA = getSortableTime(a.purchaseDate, a.updatedAt);
        const timeB = getSortableTime(b.purchaseDate, b.updatedAt);
        return timeB - timeA;
      });

      let totalAmount = 0;
      let totalConvertedRub = 0;
      let totalContributedRub = 0;
      const currentRate = getValuteRate(key, rates);
      let hasDynamics = false;

      sortedGroup.forEach((asset) => {
        const amount = Number.isFinite(asset.amount) ? asset.amount : 0;
        const currency = (asset.currency || 'RUB').toUpperCase();
        totalAmount += amount;
        const currentRub = convertToRub(amount, currency, rates);
        totalConvertedRub += currentRub;

        const hasPurchaseRate =
          currency !== 'RUB' &&
          typeof asset.exchangeRateOnOpen === 'number' &&
          Number.isFinite(asset.exchangeRateOnOpen) &&
          asset.exchangeRateOnOpen > 0;

        if (hasPurchaseRate) {
          totalContributedRub += amount * asset.exchangeRateOnOpen!;
          if (currentRate > 0) {
            hasDynamics = true;
          }
        } else {
          totalContributedRub += currentRub;
        }
      });

      const profitValue = totalConvertedRub - totalContributedRub;
      const profitPercent =
        totalContributedRub > 0 ? (profitValue / totalContributedRub) * 100 : 0;

      return {
        key,
        items: sortedGroup,
        aggregate: {
          totalAmount,
          totalConvertedRub,
          totalContributedRub,
          currentRate,
          hasDynamics,
          profitValue,
          profitPercent,
        },
      };
    })
    .sort((a, b) => {
      const timeA = getSortableTime(a.items[0]?.purchaseDate, a.items[0]?.updatedAt);
      const timeB = getSortableTime(b.items[0]?.purchaseDate, b.items[0]?.updatedAt);
      return timeB - timeA;
    });
}

export function calculateCashCurrencyBreakdown(
  activeAssets: CashAsset[]
): [string, number][] {
  const map: Record<
    string,
    { amount: number; earliestTime: number; earliestUpdated: number }
  > = {};

  activeAssets.forEach((asset) => {
    const currency = (asset.currency || 'RUB').toUpperCase();
    const parsedPurchaseTime = getSortableTime(asset.purchaseDate);
    const purchaseTime =
      parsedPurchaseTime > 0 ? parsedPurchaseTime : Number.MAX_SAFE_INTEGER;
    const updatedTime =
      typeof asset.updatedAt === 'number' && Number.isFinite(asset.updatedAt) && asset.updatedAt > 0
        ? asset.updatedAt
        : Number.MAX_SAFE_INTEGER;
    const amount = Number.isFinite(asset.amount) ? asset.amount : 0;

    if (!map[currency]) {
      map[currency] = {
        amount: 0,
        earliestTime: purchaseTime,
        earliestUpdated: updatedTime,
      };
    }

    map[currency].amount += amount;
    if (purchaseTime < map[currency].earliestTime) {
      map[currency].earliestTime = purchaseTime;
    }
    if (updatedTime < map[currency].earliestUpdated) {
      map[currency].earliestUpdated = updatedTime;
    }
  });

  return Object.entries(map)
    .sort(([, a], [, b]) => {
      if (a.earliestTime !== b.earliestTime) {
        return a.earliestTime - b.earliestTime;
      }
      return a.earliestUpdated - b.earliestUpdated;
    })
    .map(([currency, data]) => [currency, data.amount] as [string, number]);
}

export function calculateCashFxStats(
  activeAssets: CashAsset[],
  rates: CurrencyRates | null
): CashFxStats {
  let totalContributed = 0;
  let totalCurrent = 0;
  let hasDynamics = false;

  activeAssets.forEach((asset) => {
    const currency = (asset.currency || 'RUB').toUpperCase();
    const amount = Number.isFinite(asset.amount) ? asset.amount : 0;
    const rate = getValuteRate(currency, rates);

    if (
      currency !== 'RUB' &&
      typeof asset.exchangeRateOnOpen === 'number' &&
      Number.isFinite(asset.exchangeRateOnOpen) &&
      asset.exchangeRateOnOpen > 0 &&
      rate > 0
    ) {
      totalContributed += amount * asset.exchangeRateOnOpen;
      totalCurrent += convertToRub(amount, currency, rates);
      hasDynamics = true;
    }
  });

  const profit = totalCurrent - totalContributed;
  const profitPercent =
    totalContributed > 0 ? (profit / totalContributed) * 100 : 0;

  return {
    hasDynamics,
    totalContributed,
    totalCurrent,
    profit,
    profitPercent,
  };
}

// === Exchange / Investments ===

export function isInvestmentDeductionEligible(asset: Pick<InvestmentAsset, 'type' | 'iisType'>): boolean {
  return asset.type === 'iis' && (asset.iisType === 'A' || asset.iisType === '3');
}

export function getEffectiveInvestmentDeductions(asset: InvestmentAsset): number {
  if (!isInvestmentDeductionEligible(asset)) return 0;
  const val = asset.deductionsReceived;
  return typeof val === 'number' && Number.isFinite(val) && val > 0 ? val : 0;
}

export interface InvestmentStats {
  totalContributed: number;
  totalCurrent: number;
  totalDeductions: number;
  profit: number;
  profitPercent: number;
}

export interface InvestmentGroupAggregate {
  currency: string;
  totalContributed: number;
  totalCurrent: number;
  totalDeductions: number;
  totalContributedRub: number;
  totalCurrentRub: number;
  totalDeductionsRub: number;
  currentRate: number;
  profitValue: number;
  profitPercent: number;
}

export interface InvestmentGroup {
  key: string;
  items: InvestmentAsset[];
  aggregate: InvestmentGroupAggregate;
}

export function calculateInvestmentStats(
  activeAssets: InvestmentAsset[],
  rates: CurrencyRates | null
): InvestmentStats {
  let totalContributed = 0;
  let totalCurrent = 0;
  let totalDeductions = 0;

  activeAssets.forEach((asset) => {
    const currency = (asset.currency || 'RUB').toUpperCase();
    const amount = Number.isFinite(asset.amount) ? asset.amount : 0;
    const currentValue = Number.isFinite(asset.currentValue) ? asset.currentValue : 0;
    const deductions = getEffectiveInvestmentDeductions(asset);

    totalContributed += convertToRub(amount, currency, rates);
    totalCurrent += convertToRub(currentValue, currency, rates);
    totalDeductions += convertToRub(deductions, currency, rates);
  });

  const profit = totalCurrent - totalContributed;
  const profitPercent =
    totalContributed > 0 ? (profit / totalContributed) * 100 : 0;

  return {
    totalContributed,
    totalCurrent,
    totalDeductions,
    profit,
    profitPercent,
  };
}

export function groupInvestmentAssets(
  activeAssets: InvestmentAsset[],
  rates: CurrencyRates | null
): InvestmentGroup[] {
  const groups: Record<string, InvestmentAsset[]> = {};

  activeAssets.forEach((asset) => {
    const normalizedName = (asset.name || '').trim().toLowerCase();
    const currency = (asset.currency || 'RUB').toUpperCase();
    const iisPart = asset.type === 'iis' ? asset.iisType || '' : '';
    const key = `${normalizedName}|${asset.type}|${iisPart}|${currency}`;
    if (!groups[key]) groups[key] = [];
    groups[key].push(asset);
  });

  return Object.entries(groups)
    .map(([key, group]) => {
      const sortedGroup = [...group].sort((a, b) => {
        const timeA = getSortableTime(a.startDate, a.updatedAt);
        const timeB = getSortableTime(b.startDate, b.updatedAt);
        return timeB - timeA;
      });

      const currency = (sortedGroup[0]?.currency || 'RUB').toUpperCase();
      const currentRate = getValuteRate(currency, rates);

      let totalContributed = 0;
      let totalCurrent = 0;
      let totalDeductions = 0;
      let totalContributedRub = 0;
      let totalCurrentRub = 0;
      let totalDeductionsRub = 0;

      sortedGroup.forEach((asset) => {
        const amount = Number.isFinite(asset.amount) ? asset.amount : 0;
        const currentValue = Number.isFinite(asset.currentValue) ? asset.currentValue : 0;
        const deductions = getEffectiveInvestmentDeductions(asset);

        totalContributed += amount;
        totalCurrent += currentValue;
        totalDeductions += deductions;

        totalContributedRub += convertToRub(amount, currency, rates);
        totalCurrentRub += convertToRub(currentValue, currency, rates);
        totalDeductionsRub += convertToRub(deductions, currency, rates);
      });

      const profitValue = totalCurrent - totalContributed;
      const profitPercent =
        totalContributed > 0 ? (profitValue / totalContributed) * 100 : 0;

      return {
        key,
        items: sortedGroup,
        aggregate: {
          currency,
          totalContributed,
          totalCurrent,
          totalDeductions,
          totalContributedRub,
          totalCurrentRub,
          totalDeductionsRub,
          currentRate,
          profitValue,
          profitPercent,
        },
      };
    })
    .sort((a, b) => {
      const timeA = getSortableTime(a.items[0]?.startDate, a.items[0]?.updatedAt);
      const timeB = getSortableTime(b.items[0]?.startDate, b.items[0]?.updatedAt);
      return timeB - timeA;
    });
}
