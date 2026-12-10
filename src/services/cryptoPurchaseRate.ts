export interface UsdtRubRateInfo {
  rate: number;
  source: 'coingecko' | 'cbr' | 'live';
  isFallbackLive?: boolean;
  isFutureDate?: boolean;
}

export interface CoinUsdtRateInfo {
  rate: number;
  source: 'bybit' | 'coingecko' | 'live';
  isFallbackLive?: boolean;
  isFutureDate?: boolean;
}

export type PurchaseRateSource =
  | 'manual'
  | 'legacy'
  | 'amount'
  | 'amount_cbr'
  | 'amount_live'
  | 'historical'
  | 'live'
  | 'future';

export type PurchaseRateStatus = 'resolved' | 'loading' | 'unavailable';

export interface ResolvedPurchaseRate {
  rate: number | null;
  unit: 'RUB' | 'USDT';
  source: PurchaseRateSource | null;
  isApproximate: boolean;
  status: PurchaseRateStatus;
  needsUsdtRubHistory: boolean;
  needsCoinHistory: boolean;
}

export interface ResolvePurchaseRateInput {
  ticker?: string;
  amount?: number;
  quantity?: number;
  purchaseDate?: string;
  todayDateKey: string;
  manualPurchaseRate?: number;
  comment?: string;
  usdtRubRate?: UsdtRubRateInfo | null;
  usdtRubLoading?: boolean;
  coinUsdtRate?: CoinUsdtRateInfo | null;
  coinUsdtLoading?: boolean;
}

export interface CryptoHistoryNeed {
  hasManualOrLegacyRate: boolean;
  needsUsdtRubHistory: boolean;
  needsCoinHistory: boolean;
  legacyRate?: number;
}

function isPositiveFinite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

export function normalizePurchaseDateKey(dateStr?: string): string | null {
  if (!dateStr) return null;
  const trimmed = dateStr.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null;
  return trimmed;
}

export function extractLegacyPurchaseRate(comment?: string): { rate?: number; cleanComment: string } {
  if (!comment) return { cleanComment: '' };
  const match = comment.match(/курс\s*покупки\s*[:\-—]?\s*([0-9]+(?:[\s.,][0-9]+)*)/i);
  if (!match) return { cleanComment: comment };

  const rawNum = match[1].replace(/\s+/g, '').replace(',', '.');
  const parsed = Number(rawNum);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return { cleanComment: comment };
  }

  const cleaned = comment
    .replace(match[0], '')
    .replace(/^[\s,;•\-—]+|[\s,;•\-—]+$/g, '')
    .trim();

  return { rate: parsed, cleanComment: cleaned };
}

export function classifyCryptoHistoryNeed(params: {
  ticker?: string;
  amount?: number;
  quantity?: number;
  manualPurchaseRate?: number;
  comment?: string;
}): CryptoHistoryNeed {
  const tickerUpper = (params.ticker || '').trim().toUpperCase();
  const legacy = extractLegacyPurchaseRate(params.comment);
  const hasManual = isPositiveFinite(params.manualPurchaseRate);
  const hasLegacy = isPositiveFinite(legacy.rate);

  if (hasManual || hasLegacy || !tickerUpper || tickerUpper === 'USDT') {
    return {
      hasManualOrLegacyRate: hasManual || hasLegacy,
      needsUsdtRubHistory: false,
      needsCoinHistory: false,
      legacyRate: legacy.rate,
    };
  }

  const hasValidAmountAndQty = isPositiveFinite(params.amount) && isPositiveFinite(params.quantity);
  return {
    hasManualOrLegacyRate: false,
    needsUsdtRubHistory: hasValidAmountAndQty,
    needsCoinHistory: !hasValidAmountAndQty,
    legacyRate: undefined,
  };
}

export function resolveCryptoPurchaseRate(input: ResolvePurchaseRateInput): ResolvedPurchaseRate {
  const tickerUpper = (input.ticker || '').trim().toUpperCase();
  const isUsdt = tickerUpper === 'USDT';
  const unit: 'RUB' | 'USDT' = isUsdt ? 'RUB' : 'USDT';

  if (isPositiveFinite(input.manualPurchaseRate)) {
    return {
      rate: input.manualPurchaseRate,
      unit,
      source: 'manual',
      isApproximate: false,
      status: 'resolved',
      needsUsdtRubHistory: false,
      needsCoinHistory: false,
    };
  }

  const legacyRate = extractLegacyPurchaseRate(input.comment).rate;
  if (isPositiveFinite(legacyRate)) {
    return {
      rate: legacyRate,
      unit,
      source: 'legacy',
      isApproximate: false,
      status: 'resolved',
      needsUsdtRubHistory: false,
      needsCoinHistory: false,
    };
  }

  if (!tickerUpper) {
    return {
      rate: null,
      unit: 'USDT',
      source: null,
      isApproximate: false,
      status: 'unavailable',
      needsUsdtRubHistory: false,
      needsCoinHistory: false,
    };
  }

  const hasValidAmountAndQty = isPositiveFinite(input.amount) && isPositiveFinite(input.quantity);

  if (isUsdt) {
    if (hasValidAmountAndQty) {
      const calc = input.amount! / input.quantity!;
      if (isPositiveFinite(calc)) {
        return {
          rate: calc,
          unit: 'RUB',
          source: 'amount',
          isApproximate: false,
          status: 'resolved',
          needsUsdtRubHistory: false,
          needsCoinHistory: false,
        };
      }
    }
    return {
      rate: null,
      unit: 'RUB',
      source: null,
      isApproximate: false,
      status: 'unavailable',
      needsUsdtRubHistory: false,
      needsCoinHistory: false,
    };
  }

  const dateKey = normalizePurchaseDateKey(input.purchaseDate);
  const isFutureDate = Boolean(dateKey && dateKey > input.todayDateKey);

  // Non-USDT priority 3: actual RUB cost divided by USDT/RUB on purchase date
  if (hasValidAmountAndQty) {
    if (input.usdtRubLoading) {
      return {
        rate: null,
        unit: 'USDT',
        source: null,
        isApproximate: false,
        status: 'loading',
        needsUsdtRubHistory: true,
        needsCoinHistory: false,
      };
    }

    if (input.usdtRubRate && isPositiveFinite(input.usdtRubRate.rate)) {
      const calc = (input.amount! / input.quantity!) / input.usdtRubRate.rate;
      if (isPositiveFinite(calc)) {
        let source: PurchaseRateSource = 'amount';
        let isApproximate = false;

        if (isFutureDate || input.usdtRubRate.isFutureDate) {
          source = 'future';
          isApproximate = true;
        } else if (input.usdtRubRate.isFallbackLive) {
          source = 'amount_live';
          isApproximate = true;
        } else if (input.usdtRubRate.source === 'cbr') {
          source = 'amount_cbr';
          isApproximate = true;
        }

        return {
          rate: calc,
          unit: 'USDT',
          source,
          isApproximate,
          status: 'resolved',
          needsUsdtRubHistory: true,
          needsCoinHistory: false,
        };
      }
    }

    return {
      rate: null,
      unit: 'USDT',
      source: null,
      isApproximate: false,
      status: 'unavailable',
      needsUsdtRubHistory: true,
      needsCoinHistory: false,
    };
  }

  // Non-USDT priority 4: historical or market price of 1 coin in USDT
  if (input.coinUsdtLoading) {
    return {
      rate: null,
      unit: 'USDT',
      source: null,
      isApproximate: false,
      status: 'loading',
      needsUsdtRubHistory: false,
      needsCoinHistory: true,
    };
  }

  if (input.coinUsdtRate && isPositiveFinite(input.coinUsdtRate.rate)) {
    let source: PurchaseRateSource = 'historical';
    let isApproximate = false;

    if (isFutureDate || input.coinUsdtRate.isFutureDate) {
      source = 'future';
      isApproximate = true;
    } else if (input.coinUsdtRate.isFallbackLive) {
      source = 'live';
      isApproximate = true;
    } else if (input.coinUsdtRate.source === 'live') {
      source = 'live';
      isApproximate = false;
    }

    return {
      rate: input.coinUsdtRate.rate,
      unit: 'USDT',
      source,
      isApproximate,
      status: 'resolved',
      needsUsdtRubHistory: false,
      needsCoinHistory: true,
    };
  }

  return {
    rate: null,
    unit: 'USDT',
    source: null,
    isApproximate: false,
    status: 'unavailable',
    needsUsdtRubHistory: false,
    needsCoinHistory: true,
  };
}

export function formatCryptoRate(
  val: number,
  options?: { isUsdt?: boolean; minFractionDigits?: number }
): string {
  if (!Number.isFinite(val)) return '0';
  const isUsdt = Boolean(options?.isUsdt);
  const requestedMin = options?.minFractionDigits ?? 0;

  if (isUsdt) {
    return val.toLocaleString('ru-RU', {
      minimumFractionDigits: options?.minFractionDigits ?? 2,
      maximumFractionDigits: 2,
    });
  }

  const abs = Math.abs(val);
  let maxFrac = 2;
  if (abs === 0) {
    maxFrac = Math.max(2, requestedMin);
  } else if (abs < 0.01) {
    const leadingZeros = Math.max(0, Math.floor(-Math.log10(abs)));
    maxFrac = Math.max(6, Math.min(12, leadingZeros + 4));
  } else if (abs < 1) {
    maxFrac = 4;
  }

  const minFrac = abs > 0 && abs < 0.01
    ? Math.min(requestedMin, maxFrac)
    : Math.min(requestedMin, maxFrac);

  return val.toLocaleString('ru-RU', {
    minimumFractionDigits: minFrac,
    maximumFractionDigits: maxFrac,
  });
}

export function getPurchaseRateApproximateTooltip(source: PurchaseRateSource | null): string | undefined {
  switch (source) {
    case 'amount_cbr':
      return 'Оценка из суммы и количества по архивному курсу USD ЦБ РФ';
    case 'amount_live':
      return 'Оценка из суммы и количества по текущему курсу USDT (история недоступна)';
    case 'live':
      return 'Оценка по текущему рыночному курсу монеты (история на дату недоступна)';
    case 'future':
      return 'Предварительная оценка по текущему курсу для будущей даты';
    default:
      return undefined;
  }
}
