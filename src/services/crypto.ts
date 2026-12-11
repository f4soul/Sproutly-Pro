import { logger } from '../lib/logger';
import { getExchangeRates, getCachedExchangeRates, convertToRub } from './currency';
import { toISOLocalDate } from '../lib/utils';

import {
  UsdtRubRateInfo,
  CoinUsdtRateInfo,
} from './cryptoPurchaseRate';

export type { UsdtRubRateInfo, CoinUsdtRateInfo };

export interface CryptoRates {
  [ticker: string]: {
    usd: number;
    rub: number;
  };
}

interface HistoricalUsdtCache {
  chartFetchedAt?: number;
  byDate: Record<string, { rate: number; source: 'coingecko' | 'cbr' }>;
}

let cachedCryptoRates: CryptoRates | null = null;
let lastCryptoFetchTime = 0;
const CRYPTO_CACHE_DURATION = 1000 * 60 * 60; // 1 hour

const HIST_USDT_CACHE_KEY = 'coingecko_hist_usdt_rub_v1';
const HIST_CHART_TTL = 1000 * 60 * 60 * 6; // 6 hours
let histUsdtCache: HistoricalUsdtCache = { byDate: {} };
let inFlightChartPromise: Promise<void> | null = null;
const inFlightCbrDatePromises: Record<string, Promise<UsdtRubRateInfo | null>> = {};

const COINGECKO_API_KEY = (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_COINGECKO_API_KEY;

if (typeof localStorage !== 'undefined') {
  try {
    const storedRates = localStorage.getItem('coingecko_cached_rates');
    const storedTime = localStorage.getItem('coingecko_fetch_time');
    if (storedRates) {
      cachedCryptoRates = JSON.parse(storedRates);
    }
    if (storedTime) {
      lastCryptoFetchTime = Number(storedTime) || 0;
    }
  } catch (e) {
    logger.error('Failed to load cached crypto rates from localStorage:', e);
  }

  try {
    const storedHist = localStorage.getItem(HIST_USDT_CACHE_KEY);
    if (storedHist) {
      const parsed = JSON.parse(storedHist);
      if (parsed && typeof parsed === 'object' && parsed.byDate && typeof parsed.byDate === 'object') {
        histUsdtCache = {
          chartFetchedAt: typeof parsed.chartFetchedAt === 'number' ? parsed.chartFetchedAt : undefined,
          byDate: parsed.byDate,
        };
      }
    }
  } catch (e) {
    logger.error('Failed to load cached historical USDT/RUB rates from localStorage:', e);
  }
}

function saveHistUsdtCache() {
  try {
    localStorage.setItem(HIST_USDT_CACHE_KEY, JSON.stringify(histUsdtCache));
  } catch (e) {
    logger.error('Failed to write historical USDT/RUB rates to localStorage:', e);
  }
}

const TICKER_TO_COINGECKO: Record<string, string> = {
  'BTC': 'bitcoin',
  'ETH': 'ethereum',
  'USDT': 'tether',
  'TON': 'the-open-network',
  'NOT': 'notcoin',
  'SOL': 'solana'
};

const TICKER_TO_BYBIT: Record<string, string> = {
  'BTC': 'BTCUSDT',
  'ETH': 'ETHUSDT',
  'TON': 'TONUSDT',
  'NOT': 'NOTUSDT',
  'SOL': 'SOLUSDT'
};

export function getCachedCryptoRates(): CryptoRates | null {
  return cachedCryptoRates;
}

export async function getCryptoRates(options?: { forceRefresh?: boolean }): Promise<CryptoRates | null> {
  const now = Date.now();
  const isSameDay = new Date(lastCryptoFetchTime).toDateString() === new Date().toDateString();
  const targetTickers = Object.keys(TICKER_TO_COINGECKO);
  const hasAllTickers = cachedCryptoRates && targetTickers.every(t => Boolean(cachedCryptoRates![t]?.rub && cachedCryptoRates![t].rub > 0));

  if (!options?.forceRefresh && cachedCryptoRates && hasAllTickers && isSameDay && now - lastCryptoFetchTime < CRYPTO_CACHE_DURATION) {
    return cachedCryptoRates;
  }

  let rates: CryptoRates = {};
  let fetchedRealQuote = false;

  // 1. CoinGecko (Primary) - Fetch all tickers with direct RUB conversion
  try {
    const ids = targetTickers.map(t => TICKER_TO_COINGECKO[t]).join(',');
    let url = `https://api.coingecko.com/api/v3/simple/price?ids=${ids}&vs_currencies=usd,rub`;
    
    if (COINGECKO_API_KEY) {
      url += `&x_cg_demo_api_key=${COINGECKO_API_KEY}`;
    }
    
    let res = await fetch(url, { cache: 'no-store' });
    
    // Fallback 1: Try without API key if unauthorized
    if (!res.ok && res.status === 401 && COINGECKO_API_KEY) {
      const fallbackUrl = `https://api.coingecko.com/api/v3/simple/price?ids=${ids}&vs_currencies=usd,rub`;
      res = await fetch(fallbackUrl, { cache: 'no-store' });
    }
    
    // Fallback 2: Try Pro API if still failing
    if (!res.ok && res.status === 401 && COINGECKO_API_KEY) {
      const proUrl = `https://pro-api.coingecko.com/api/v3/simple/price?ids=${ids}&vs_currencies=usd,rub&x_cg_pro_api_key=${COINGECKO_API_KEY}`;
      res = await fetch(proUrl, { cache: 'no-store' });
    }
    
    if (res.ok) {
      const data = await res.json();
      for (const ticker of targetTickers) {
        const id = TICKER_TO_COINGECKO[ticker];
        if (data[id] && typeof data[id].rub === 'number' && data[id].rub > 0) {
          rates[ticker] = {
            usd: data[id].usd,
            rub: data[id].rub
          };
          fetchedRealQuote = true;
        }
      }
    }
  } catch (err) {
    logger.error('CoinGecko fetch error:', err);
  }

  // 2. Bybit (Secondary) - Fetch any missing tickers
  const missingBybit = targetTickers.filter(t => !rates[t] && TICKER_TO_BYBIT[t]);
  if (missingBybit.length > 0 || !rates['USDT']) {
    let currencyRates = null;
    try {
      // Need currency rates to convert USD to RUB for Bybit
      currencyRates = await getExchangeRates();
    } catch (e) {
      logger.error('Failed to get currency rates for Bybit fallback');
    }
    
    // If USDT is missing, fallback to 1:1 USD and CBR RUB
    if (!rates['USDT']) {
      rates['USDT'] = {
        usd: 1,
        rub: convertToRub(1, 'USD', currencyRates)
      };
    }

    try {
      const promises = missingBybit.map(async (ticker) => {
        const symbol = TICKER_TO_BYBIT[ticker];
        try {
          const url = `https://api.bybit.com/v5/market/tickers?category=spot&symbol=${symbol}`;
          const res = await fetch(url, { cache: 'no-store' });
          if (!res.ok) return;
          const data = await res.json();
          if (data.retCode === 0 && data.result?.list?.[0]?.lastPrice) {
            const usdPrice = parseFloat(data.result.list[0].lastPrice);
            if (Number.isFinite(usdPrice) && usdPrice > 0) {
              rates[ticker] = { usd: usdPrice, rub: convertToRub(usdPrice, 'USD', currencyRates) };
              fetchedRealQuote = true;
            }
          }
        } catch (e) {
          // Silently ignore individual Bybit fetch failures
        }
      });
      await Promise.all(promises);
    } catch (e) {
      logger.error('Bybit fallback error:', e);
    }
  }

  // Only update persistent cache if at least one real market quote was fetched
  if (fetchedRealQuote && Object.keys(rates).length > 0) {
    cachedCryptoRates = rates;
    lastCryptoFetchTime = now;
    
    try {
      localStorage.setItem('coingecko_cached_rates', JSON.stringify(rates));
      localStorage.setItem('coingecko_fetch_time', String(lastCryptoFetchTime));
    } catch (e) {
      logger.error('Failed to write crypto rates to localStorage:', e);
    }
    return rates;
  }

  return cachedCryptoRates;
}

export function getCryptoRate(ticker: string, currency: 'usd' | 'rub', rates: CryptoRates | null): number | null {
  const activeRates = rates || cachedCryptoRates;
  if (!activeRates || !ticker) return null;
  const normalizedTicker = ticker.trim().toUpperCase();
  const entry = activeRates[normalizedTicker] || activeRates[ticker];
  if (entry && typeof entry[currency] === 'number' && Number.isFinite(entry[currency])) {
    return entry[currency];
  }
  return null;
}

function getLiveUsdtRubFallback(liveRates?: CryptoRates | null): UsdtRubRateInfo | null {
  const liveUsdt = getCryptoRate('USDT', 'rub', liveRates ?? null);
  if (liveUsdt && liveUsdt > 0) {
    return { rate: liveUsdt, source: 'live' };
  }
  const cbrUsd = getCachedExchangeRates()?.Valute?.USD;
  if (cbrUsd && cbrUsd.Value > 0 && cbrUsd.Nominal > 0) {
    return { rate: cbrUsd.Value / cbrUsd.Nominal, source: 'cbr' };
  }
  return null;
}

function normalizeDateKey(dateStr?: string): string | null {
  if (!dateStr) return null;
  const trimmed = dateStr.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null;
  return trimmed;
}

function daysBetweenUtc(olderDateKey: string, newerDateKey: string): number {
  const [y1, m1, d1] = olderDateKey.split('-').map(Number);
  const [y2, m2, d2] = newerDateKey.split('-').map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((t2 - t1) / 86400000);
}

export function getCachedUsdtRubRateOnDate(
  dateStr?: string,
  liveRates?: CryptoRates | null,
  options?: { allowLiveFallbackForPast?: boolean }
): UsdtRubRateInfo | null {
  const todayKey = toISOLocalDate(new Date());
  const dateKey = normalizeDateKey(dateStr);

  if (!dateKey || dateKey === todayKey) {
    return getLiveUsdtRubFallback(liveRates);
  }

  if (dateKey > todayKey) {
    const futureFallback = getLiveUsdtRubFallback(liveRates);
    return futureFallback ? { ...futureFallback, isFallbackLive: true, isFutureDate: true } : null;
  }

  const cached = histUsdtCache.byDate[dateKey];
  if (cached && cached.rate > 0) {
    return { rate: cached.rate, source: cached.source };
  }

  if (options?.allowLiveFallbackForPast === false) {
    return null;
  }

  const liveFallback = getLiveUsdtRubFallback(liveRates);
  return liveFallback ? { ...liveFallback, isFallbackLive: true } : null;
}

async function fetchTetherMarketChart365(): Promise<void> {
  if (inFlightChartPromise) {
    return inFlightChartPromise;
  }

  inFlightChartPromise = (async () => {
    try {
      let url = 'https://api.coingecko.com/api/v3/coins/tether/market_chart?vs_currency=rub&days=365&interval=daily';
      if (COINGECKO_API_KEY) {
        url += `&x_cg_demo_api_key=${COINGECKO_API_KEY}`;
      }

      let res = await fetch(url, { cache: 'no-store' });

      if (!res.ok && res.status === 401 && COINGECKO_API_KEY) {
        res = await fetch(
          'https://api.coingecko.com/api/v3/coins/tether/market_chart?vs_currency=rub&days=365&interval=daily',
          { cache: 'no-store' }
        );
      }

      if (!res.ok && res.status === 401 && COINGECKO_API_KEY) {
        res = await fetch(
          `https://pro-api.coingecko.com/api/v3/coins/tether/market_chart?vs_currency=rub&days=365&interval=daily&x_cg_pro_api_key=${COINGECKO_API_KEY}`,
          { cache: 'no-store' }
        );
      }

      if (!res.ok) return;

      const data = await res.json();
      const prices: unknown = data?.prices;
      if (!Array.isArray(prices)) return;

      const utcTodayKey = new Date().toISOString().split('T')[0];
      let updated = false;

      for (const entry of prices) {
        if (!Array.isArray(entry) || entry.length < 2) continue;
        const tsMs = Number(entry[0]);
        const price = Number(entry[1]);
        if (!isFinite(tsMs) || !isFinite(price) || price <= 0) continue;

        const iso = new Date(tsMs).toISOString();
        const isoDay = iso.split('T')[0];
        if (iso.endsWith('T00:00:00.000Z') && isoDay < utcTodayKey) {
          histUsdtCache.byDate[isoDay] = { rate: price, source: 'coingecko' };
          updated = true;
        }
      }

      histUsdtCache.chartFetchedAt = Date.now();
      if (updated || Object.keys(histUsdtCache.byDate).length > 0) {
        saveHistUsdtCache();
      }
    } catch (err) {
      logger.error('Failed to fetch CoinGecko historical USDT/RUB chart:', err);
    } finally {
      inFlightChartPromise = null;
    }
  })();

  return inFlightChartPromise;
}

async function fetchCbrHistoricalUsdRate(dateKey: string): Promise<UsdtRubRateInfo | null> {
  if (dateKey in inFlightCbrDatePromises) {
    return inFlightCbrDatePromises[dateKey];
  }

  inFlightCbrDatePromises[dateKey] = (async () => {
    try {
      const [y, m, d] = dateKey.split('-').map(Number);

      for (let offset = 0; offset <= 14; offset++) {
        const dt = new Date(Date.UTC(y, m - 1, d - offset));
        const yyyy = dt.getUTCFullYear();
        const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
        const dd = String(dt.getUTCDate()).padStart(2, '0');
        const url = `https://www.cbr-xml-daily.ru/archive/${yyyy}/${mm}/${dd}/daily_json.js`;

        try {
          const res = await fetch(url, { cache: 'force-cache' });
          if (!res.ok) continue;
          const data = await res.json();
          const usd = data?.Valute?.USD;
          if (usd && Number(usd.Value) > 0 && Number(usd.Nominal) > 0) {
            const rate = Number(usd.Value) / Number(usd.Nominal);
            histUsdtCache.byDate[dateKey] = { rate, source: 'cbr' };
            saveHistUsdtCache();
            return { rate, source: 'cbr' };
          }
        } catch {
          // Try preceding day if network/404
        }
      }
      return null;
    } finally {
      delete inFlightCbrDatePromises[dateKey];
    }
  })();

  return inFlightCbrDatePromises[dateKey];
}

export async function getUsdtRubRatesForDates(
  dateStrs: (string | undefined)[],
  liveRates?: CryptoRates | null
): Promise<Record<string, UsdtRubRateInfo>> {
  const todayKey = toISOLocalDate(new Date());
  const result: Record<string, UsdtRubRateInfo> = {};

  const uniqueKeys = Array.from(
    new Set(
      dateStrs
        .map((s) => normalizeDateKey(s))
        .filter((k): k is string => Boolean(k))
    )
  );

  let activeLiveRates = liveRates || cachedCryptoRates;
  const needsLive = dateStrs.some((s) => !normalizeDateKey(s) || (normalizeDateKey(s)! >= todayKey));
  if (needsLive && !getLiveUsdtRubFallback(activeLiveRates)) {
    activeLiveRates = await getCryptoRates();
  }

  const missingPastWithinYear: string[] = [];
  const missingPastOlder: string[] = [];

  for (const dateKey of uniqueKeys) {
    if (dateKey >= todayKey) {
      const liveInfo = getLiveUsdtRubFallback(activeLiveRates);
      if (liveInfo) {
        result[dateKey] = dateKey > todayKey
          ? { ...liveInfo, isFallbackLive: true, isFutureDate: true }
          : liveInfo;
      }
      continue;
    }

    const cached = histUsdtCache.byDate[dateKey];
    if (cached && cached.rate > 0) {
      result[dateKey] = { rate: cached.rate, source: cached.source };
      continue;
    }

    const ageDays = daysBetweenUtc(dateKey, todayKey);
    if (ageDays >= 0 && ageDays <= 364) {
      missingPastWithinYear.push(dateKey);
    } else {
      missingPastOlder.push(dateKey);
    }
  }

  if (missingPastWithinYear.length > 0) {
    const chartIsStale =
      !histUsdtCache.chartFetchedAt || Date.now() - histUsdtCache.chartFetchedAt > HIST_CHART_TTL;
    if (chartIsStale) {
      await fetchTetherMarketChart365();
    }

    for (const dateKey of missingPastWithinYear) {
      const afterChart = histUsdtCache.byDate[dateKey];
      if (afterChart && afterChart.rate > 0) {
        result[dateKey] = { rate: afterChart.rate, source: afterChart.source };
      } else {
        missingPastOlder.push(dateKey);
      }
    }
  }

  if (missingPastOlder.length > 0) {
    await Promise.all(
      missingPastOlder.map(async (dateKey) => {
        const cbrInfo = await fetchCbrHistoricalUsdRate(dateKey);
        if (cbrInfo) {
          result[dateKey] = cbrInfo;
        } else {
          const liveFallback = getLiveUsdtRubFallback(activeLiveRates);
          if (liveFallback) {
            result[dateKey] = { ...liveFallback, isFallbackLive: true };
          }
        }
      })
    );
  }

  return result;
}

export async function getUsdtRubRateOnDate(
  dateStr?: string,
  liveRates?: CryptoRates | null
): Promise<UsdtRubRateInfo | null> {
  const todayKey = toISOLocalDate(new Date());
  const dateKey = normalizeDateKey(dateStr);

  if (!dateKey || dateKey >= todayKey) {
    let liveInfo = getLiveUsdtRubFallback(liveRates);
    if (!liveInfo) {
      const fetched = await getCryptoRates();
      liveInfo = getLiveUsdtRubFallback(fetched);
    }
    if (!liveInfo) return null;
    return dateKey && dateKey > todayKey
      ? { ...liveInfo, isFallbackLive: true, isFutureDate: true }
      : liveInfo;
  }

  const map = await getUsdtRubRatesForDates([dateKey], liveRates);
  if (map[dateKey]) {
    return map[dateKey];
  }
  const fallback = getLiveUsdtRubFallback(liveRates);
  return fallback ? { ...fallback, isFallbackLive: true } : null;
}

// === Исторический курс 1 единицы монеты в USDT на дату покупки ===

interface TickerHistoricalCacheEntry {
  chartFetchedAt?: number;
  byDate: Record<string, { rate: number; source: 'bybit' | 'coingecko' }>;
}

interface HistoricalCoinUsdtCache {
  byTicker: Record<string, TickerHistoricalCacheEntry>;
}

const HIST_COIN_USDT_CACHE_KEY = 'hist_coin_usdt_v1';
let histCoinUsdtCache: HistoricalCoinUsdtCache = { byTicker: {} };
const inFlightBybitPromises: Record<string, Promise<void>> = {};
const inFlightCgUsdPromises: Record<string, Promise<void>> = {};

if (typeof localStorage !== 'undefined') {
  try {
    const storedCoinHist = localStorage.getItem(HIST_COIN_USDT_CACHE_KEY);
    if (storedCoinHist) {
      const parsed = JSON.parse(storedCoinHist);
      if (parsed && typeof parsed === 'object' && parsed.byTicker && typeof parsed.byTicker === 'object') {
        histCoinUsdtCache = { byTicker: parsed.byTicker };
      }
    }
  } catch (e) {
    logger.error('Failed to load cached historical coin/USDT rates from localStorage:', e);
  }
}

function saveHistCoinUsdtCache() {
  try {
    localStorage.setItem(HIST_COIN_USDT_CACHE_KEY, JSON.stringify(histCoinUsdtCache));
  } catch (e) {
    logger.error('Failed to write historical coin/USDT rates to localStorage:', e);
  }
}

function getTickerCacheEntry(tickerUpper: string): TickerHistoricalCacheEntry {
  if (!histCoinUsdtCache.byTicker[tickerUpper]) {
    histCoinUsdtCache.byTicker[tickerUpper] = { byDate: {} };
  }
  return histCoinUsdtCache.byTicker[tickerUpper];
}

function getLiveCoinUsdFallback(
  tickerUpper: string,
  liveRates?: CryptoRates | null
): CoinUsdtRateInfo | null {
  const liveUsd = getCryptoRate(tickerUpper, 'usd', liveRates ?? null);
  if (liveUsd && liveUsd > 0) {
    return { rate: liveUsd, source: 'live' };
  }
  return null;
}

export function getCachedCoinUsdtRateOnDate(
  ticker: string,
  dateStr?: string,
  liveRates?: CryptoRates | null,
  options?: { allowLiveFallbackForPast?: boolean }
): CoinUsdtRateInfo | null {
  const tickerUpper = (ticker || '').trim().toUpperCase();
  if (!tickerUpper || tickerUpper === 'USDT') return null;

  const todayKey = toISOLocalDate(new Date());
  const dateKey = normalizeDateKey(dateStr);

  if (!dateKey || dateKey === todayKey) {
    return getLiveCoinUsdFallback(tickerUpper, liveRates);
  }

  if (dateKey > todayKey) {
    const futureFallback = getLiveCoinUsdFallback(tickerUpper, liveRates);
    return futureFallback ? { ...futureFallback, isFallbackLive: true, isFutureDate: true } : null;
  }

  const cached = histCoinUsdtCache.byTicker[tickerUpper]?.byDate[dateKey];
  if (cached && cached.rate > 0) {
    return { rate: cached.rate, source: cached.source };
  }

  if (options?.allowLiveFallbackForPast === false) {
    return null;
  }

  const liveFallback = getLiveCoinUsdFallback(tickerUpper, liveRates);
  return liveFallback ? { ...liveFallback, isFallbackLive: true } : null;
}

async function fetchBybitDailyKlines(tickerUpper: string, targetDateKey?: string): Promise<void> {
  const symbol = TICKER_TO_BYBIT[tickerUpper];
  if (!symbol) return;

  const flightKey = targetDateKey ? `${tickerUpper}_${targetDateKey}` : tickerUpper;
  if (flightKey in inFlightBybitPromises) {
    return inFlightBybitPromises[flightKey];
  }

  inFlightBybitPromises[flightKey] = (async () => {
    try {
      let url = `https://api.bybit.com/v5/market/kline?category=spot&symbol=${symbol}&interval=D&limit=1000`;
      if (targetDateKey) {
        const [y, m, d] = targetDateKey.split('-').map(Number);
        const startMs = Date.UTC(y, m - 1, d - 3);
        const endMs = Date.UTC(y, m - 1, d + 1);
        url = `https://api.bybit.com/v5/market/kline?category=spot&symbol=${symbol}&interval=D&start=${startMs}&end=${endMs}&limit=10`;
      }

      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) return;

      const data = await res.json();
      const list: unknown = data?.result?.list;
      if (data?.retCode !== 0 || !Array.isArray(list)) return;

      const utcTodayKey = new Date().toISOString().split('T')[0];
      const entryCache = getTickerCacheEntry(tickerUpper);
      let updated = false;

      for (const candle of list) {
        if (!Array.isArray(candle) || candle.length < 5) continue;
        const tsMs = Number(candle[0]);
        const closePrice = Number(candle[4]);
        if (!isFinite(tsMs) || !isFinite(closePrice) || closePrice <= 0) continue;

        const isoDay = new Date(tsMs).toISOString().split('T')[0];
        if (isoDay < utcTodayKey) {
          entryCache.byDate[isoDay] = { rate: closePrice, source: 'bybit' };
          updated = true;
        }
      }

      if (!targetDateKey) {
        entryCache.chartFetchedAt = Date.now();
      }
      if (updated || Object.keys(entryCache.byDate).length > 0) {
        saveHistCoinUsdtCache();
      }
    } catch (err) {
      logger.error(`Failed to fetch Bybit daily klines for ${tickerUpper}:`, err);
    } finally {
      delete inFlightBybitPromises[flightKey];
    }
  })();

  return inFlightBybitPromises[flightKey];
}

async function fetchCoinGeckoUsdChart365(tickerUpper: string): Promise<void> {
  const coinId = TICKER_TO_COINGECKO[tickerUpper];
  if (!coinId) return;

  if (tickerUpper in inFlightCgUsdPromises) {
    return inFlightCgUsdPromises[tickerUpper];
  }

  inFlightCgUsdPromises[tickerUpper] = (async () => {
    try {
      let url = `https://api.coingecko.com/api/v3/coins/${coinId}/market_chart?vs_currency=usd&days=365&interval=daily`;
      if (COINGECKO_API_KEY) {
        url += `&x_cg_demo_api_key=${COINGECKO_API_KEY}`;
      }

      let res = await fetch(url, { cache: 'no-store' });
      if (!res.ok && res.status === 401 && COINGECKO_API_KEY) {
        res = await fetch(
          `https://api.coingecko.com/api/v3/coins/${coinId}/market_chart?vs_currency=usd&days=365&interval=daily`,
          { cache: 'no-store' }
        );
      }
      if (!res.ok && res.status === 401 && COINGECKO_API_KEY) {
        res = await fetch(
          `https://pro-api.coingecko.com/api/v3/coins/${coinId}/market_chart?vs_currency=usd&days=365&interval=daily&x_cg_pro_api_key=${COINGECKO_API_KEY}`,
          { cache: 'no-store' }
        );
      }

      if (!res.ok) return;

      const data = await res.json();
      const prices: unknown = data?.prices;
      if (!Array.isArray(prices)) return;

      const utcTodayKey = new Date().toISOString().split('T')[0];
      const entryCache = getTickerCacheEntry(tickerUpper);
      let updated = false;

      for (const entry of prices) {
        if (!Array.isArray(entry) || entry.length < 2) continue;
        const tsMs = Number(entry[0]);
        const price = Number(entry[1]);
        if (!isFinite(tsMs) || !isFinite(price) || price <= 0) continue;

        const iso = new Date(tsMs).toISOString();
        const isoDay = iso.split('T')[0];
        if (iso.endsWith('T00:00:00.000Z') && isoDay < utcTodayKey && !entryCache.byDate[isoDay]) {
          entryCache.byDate[isoDay] = { rate: price, source: 'coingecko' };
          updated = true;
        }
      }

      if (!entryCache.chartFetchedAt) {
        entryCache.chartFetchedAt = Date.now();
      }
      if (updated) {
        saveHistCoinUsdtCache();
      }
    } catch (err) {
      logger.error(`Failed to fetch CoinGecko USD chart for ${tickerUpper}:`, err);
    } finally {
      delete inFlightCgUsdPromises[tickerUpper];
    }
  })();

  return inFlightCgUsdPromises[tickerUpper];
}

export async function getCoinUsdtRatesForRequests(
  requests: { ticker: string; purchaseDate?: string }[],
  liveRates?: CryptoRates | null
): Promise<Record<string, CoinUsdtRateInfo>> {
  const todayKey = toISOLocalDate(new Date());
  const result: Record<string, CoinUsdtRateInfo> = {};

  let activeLiveRates = liveRates || cachedCryptoRates;
  const needsLive = requests.some((r) => {
    const t = (r.ticker || '').trim().toUpperCase();
    const dk = normalizeDateKey(r.purchaseDate);
    return t && t !== 'USDT' && (!dk || dk >= todayKey);
  });
  if (needsLive && !activeLiveRates) {
    activeLiveRates = await getCryptoRates();
  }

  const missingByTicker: Record<string, string[]> = {};

  for (const req of requests) {
    const tickerUpper = (req.ticker || '').trim().toUpperCase();
    if (!tickerUpper || tickerUpper === 'USDT') continue;

    const rawDate = req.purchaseDate?.trim() || '';
    const dateKey = normalizeDateKey(rawDate);
    const resultKey = `${tickerUpper}_${rawDate}`;

    if (!dateKey || dateKey >= todayKey) {
      const liveInfo = getLiveCoinUsdFallback(tickerUpper, activeLiveRates);
      if (liveInfo) {
        result[resultKey] = dateKey && dateKey > todayKey
          ? { ...liveInfo, isFallbackLive: true, isFutureDate: true }
          : liveInfo;
      }
      continue;
    }

    const cached = histCoinUsdtCache.byTicker[tickerUpper]?.byDate[dateKey];
    if (cached && cached.rate > 0) {
      result[resultKey] = { rate: cached.rate, source: cached.source };
      continue;
    }

    if (!missingByTicker[tickerUpper]) {
      missingByTicker[tickerUpper] = [];
    }
    if (!missingByTicker[tickerUpper].includes(dateKey)) {
      missingByTicker[tickerUpper].push(dateKey);
    }
  }

  await Promise.all(
    Object.entries(missingByTicker).map(async ([tickerUpper, dates]) => {
      const entryCache = getTickerCacheEntry(tickerUpper);
      const chartIsStale = !entryCache.chartFetchedAt || Date.now() - entryCache.chartFetchedAt > HIST_CHART_TTL;

      if (TICKER_TO_BYBIT[tickerUpper]) {
        const recentDates = dates.filter((d) => daysBetweenUtc(d, todayKey) <= 990);
        const olderDates = dates.filter((d) => daysBetweenUtc(d, todayKey) > 990);

        if (recentDates.length > 0 && chartIsStale) {
          await fetchBybitDailyKlines(tickerUpper);
        }

        if (olderDates.length > 0) {
          await Promise.all(olderDates.map((d) => fetchBybitDailyKlines(tickerUpper, d)));
        }
      }

      const stillMissingWithinYear = dates.filter((d) => {
        const found = entryCache.byDate[d];
        return (!found || found.rate <= 0) && daysBetweenUtc(d, todayKey) >= 0 && daysBetweenUtc(d, todayKey) <= 364;
      });

      if (stillMissingWithinYear.length > 0 && TICKER_TO_COINGECKO[tickerUpper]) {
        await fetchCoinGeckoUsdChart365(tickerUpper);
      }

      for (const dateKey of dates) {
        const resolved = entryCache.byDate[dateKey];
        const reqKeys = requests
          .filter((r) => (r.ticker || '').trim().toUpperCase() === tickerUpper && normalizeDateKey(r.purchaseDate) === dateKey)
          .map((r) => `${tickerUpper}_${r.purchaseDate?.trim() || ''}`);

        for (const rk of reqKeys) {
          if (resolved && resolved.rate > 0) {
            result[rk] = { rate: resolved.rate, source: resolved.source };
          } else {
            const liveFallback = getLiveCoinUsdFallback(tickerUpper, activeLiveRates);
            if (liveFallback) {
              result[rk] = { ...liveFallback, isFallbackLive: true };
            }
          }
        }
      }
    })
  );

  return result;
}

export async function getCoinUsdtRateOnDate(
  ticker: string,
  dateStr?: string,
  liveRates?: CryptoRates | null
): Promise<CoinUsdtRateInfo | null> {
  const tickerUpper = (ticker || '').trim().toUpperCase();
  if (!tickerUpper || tickerUpper === 'USDT') return null;

  const todayKey = toISOLocalDate(new Date());
  const dateKey = normalizeDateKey(dateStr);

  if (!dateKey || dateKey >= todayKey) {
    let liveInfo = getLiveCoinUsdFallback(tickerUpper, liveRates);
    if (!liveInfo) {
      const fetched = await getCryptoRates();
      liveInfo = getLiveCoinUsdFallback(tickerUpper, fetched);
    }
    return liveInfo;
  }

  const rawDate = dateStr?.trim() || '';
  const map = await getCoinUsdtRatesForRequests([{ ticker: tickerUpper, purchaseDate: rawDate }], liveRates);
  const resolved = map[`${tickerUpper}_${rawDate}`];
  if (resolved) {
    return resolved;
  }
  const fallback = getLiveCoinUsdFallback(tickerUpper, liveRates);
  return fallback ? { ...fallback, isFallbackLive: true } : null;
}
