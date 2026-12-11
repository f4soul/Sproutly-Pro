import { logger } from '../lib/logger';
export interface CurrencyRates {
  Date: string;
  PreviousDate: string;
  PreviousURL: string;
  Timestamp: string;
  Valute: {
    [key: string]: {
      ID: string;
      NumCode: string;
      CharCode: string;
      Nominal: number;
      Name: string;
      Value: number;
      Previous: number;
    }
  }
}

let cachedRates: CurrencyRates | null = null;
let lastFetchTime = 0;
const CACHE_DURATION = 1000 * 60 * 60; // 1 hour

export function isValidCurrencyRates(data: unknown): data is CurrencyRates {
  if (!data || typeof data !== 'object') return false;
  const candidate = data as Partial<CurrencyRates>;
  if (!candidate.Valute || typeof candidate.Valute !== 'object' || Array.isArray(candidate.Valute)) {
    return false;
  }
  const entries = Object.values(candidate.Valute);
  if (entries.length === 0) return false;
  return entries.some(
    (entry) =>
      Boolean(entry) &&
      typeof entry === 'object' &&
      typeof entry.Value === 'number' &&
      Number.isFinite(entry.Value) &&
      entry.Value > 0 &&
      typeof entry.Nominal === 'number' &&
      Number.isFinite(entry.Nominal) &&
      entry.Nominal > 0
  );
}

export function parseErApiToCurrencyRates(erData: unknown): CurrencyRates | null {
  if (!erData || typeof erData !== 'object') return null;
  const payload = erData as { rates?: Record<string, unknown>; time_last_update_utc?: string };
  if (!payload.rates || typeof payload.rates !== 'object') return null;

  const valute: CurrencyRates['Valute'] = {};
  for (const [currency, rate] of Object.entries(payload.rates)) {
    if (currency === 'RUB') continue;
    const numRate = typeof rate === 'number' ? rate : Number(rate);
    if (!Number.isFinite(numRate) || numRate <= 0) continue;
    const rubPerUnit = 1 / numRate;
    valute[currency] = {
      ID: currency,
      NumCode: '',
      CharCode: currency,
      Nominal: 1,
      Name: currency,
      Value: rubPerUnit,
      Previous: rubPerUnit,
    };
  }

  const timestamp = payload.time_last_update_utc || new Date().toISOString();
  const data: CurrencyRates = {
    Date: timestamp,
    PreviousDate: timestamp,
    PreviousURL: '',
    Timestamp: timestamp,
    Valute: valute,
  };

  return isValidCurrencyRates(data) ? data : null;
}

// Try to hydrate cached rates from localStorage immediately on load
if (typeof localStorage !== 'undefined') {
  try {
    const storedRates = localStorage.getItem('cbr_cached_rates_v2');
    const storedTime = localStorage.getItem('cbr_rates_fetch_time_v2');
    if (storedRates) {
      const parsed = JSON.parse(storedRates);
      if (isValidCurrencyRates(parsed)) {
        cachedRates = parsed;
      }
    }
    if (storedTime) {
      lastFetchTime = Number(storedTime) || 0;
    }
  } catch (e) {
    logger.error('Failed to load cached exchange rates from localStorage:', e);
  }
}

export function getCachedExchangeRates(): CurrencyRates | null {
  return cachedRates;
}

export function isFallbackRateUsed(currency: string, rates: CurrencyRates | null): boolean {
  const normalizedCurrency = (currency || 'RUB').trim().toUpperCase();
  if (normalizedCurrency === 'RUB') return false;
  const activeRates = rates || cachedRates;
  const valute = activeRates?.Valute?.[normalizedCurrency];
  if (!valute) return true;
  return !(
    typeof valute.Value === 'number' &&
    Number.isFinite(valute.Value) &&
    valute.Value > 0 &&
    typeof valute.Nominal === 'number' &&
    Number.isFinite(valute.Nominal) &&
    valute.Nominal > 0
  );
}

export async function getExchangeRates(options?: { forceRefresh?: boolean }): Promise<CurrencyRates | null> {
  const now = Date.now();
  const isSameDay = new Date(lastFetchTime).toDateString() === new Date().toDateString();
  
  if (!options?.forceRefresh && cachedRates && isSameDay && now - lastFetchTime < CACHE_DURATION) {
    return cachedRates;
  }

  try {
    const res = await fetch('https://www.cbr-xml-daily.ru/daily_json.js', { cache: 'no-store' }).catch(() => null);
    
    if (res && res.ok) {
      const cbrData: unknown = await res.json().catch(() => null);
      if (isValidCurrencyRates(cbrData)) {
        cachedRates = cbrData;
        lastFetchTime = now;

        try {
          localStorage.setItem('cbr_cached_rates_v2', JSON.stringify(cbrData));
          localStorage.setItem('cbr_rates_fetch_time_v2', String(lastFetchTime));
        } catch (e) {
          logger.error('Failed to write exchange rates to localStorage:', e);
        }

        return cbrData;
      }
    }

    // Fallback to open.er-api.com if CBR fails (e.g., due to adblockers or CORS)
    const erRes = await fetch('https://open.er-api.com/v6/latest/RUB', { cache: 'no-store' }).catch(() => null);
    if (erRes && erRes.ok) {
      const erData: unknown = await erRes.json().catch(() => null);
      const parsed = parseErApiToCurrencyRates(erData);
      if (parsed) {
        cachedRates = parsed;
        lastFetchTime = now;
        
        try {
          localStorage.setItem('cbr_cached_rates_v2', JSON.stringify(parsed));
          localStorage.setItem('cbr_rates_fetch_time_v2', String(lastFetchTime));
        } catch (e) {
          logger.error('Failed to write exchange rates to localStorage:', e);
        }
        
        return parsed;
      }
    }

    throw new Error('Exchange rates unavailable from direct sources');
  } catch (err) {
    logger.error('Failed to load CBR exchange rates:', err);
    return cachedRates;
  }
}

export function convertToRub(amount: number, currency: string, rates: CurrencyRates | null): number {
  if (!Number.isFinite(amount)) return 0;
  const normalizedCurrency = (currency || 'RUB').trim().toUpperCase();
  if (normalizedCurrency === 'RUB') return amount;
  
  // Use loaded or cached rates if available
  const activeRates = rates || cachedRates;
  if (activeRates && activeRates.Valute && activeRates.Valute[normalizedCurrency]) {
    const valute = activeRates.Valute[normalizedCurrency];
    if (
      Number.isFinite(valute.Value) &&
      Number.isFinite(valute.Nominal) &&
      valute.Nominal > 0 &&
      valute.Value > 0
    ) {
      const rateForOne = valute.Value / valute.Nominal;
      return amount * rateForOne;
    }
  }
  
  // Hardcoded realistic approximate fallback rates for first-time render before API completes
  const fallbacks: { [key: string]: number } = {
    USD: 90.0,
    EUR: 98.0,
    CNY: 12.5,
  };
  return amount * (fallbacks[normalizedCurrency] || 1);
}
