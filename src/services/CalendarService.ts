import { logger } from '../lib/logger';
import { db } from '../config/db';
import { getFallbackWorkingDays, isLeapYear, parseIsDayOffPayload } from '../lib/calendarUtils';

export { getFallbackWorkingDays, isLeapYear, parseIsDayOffPayload };

const REQUEST_TIMEOUT_MS = 5000;

export class CalendarService {
  /**
   * Fetches working days from isdayoff.ru API with a strict timeout and payload validation.
   * Caches valid results in Dexie DB and falls back safely to official RF production calendars.
   */
  static async getWorkingDays(year: number): Promise<number[]> {
    if (!Number.isInteger(year) || year < 2000 || year > 2100) {
      return getFallbackWorkingDays(year);
    }

    try {
      const cached = await db.calendarData.get(year);
      if (
        cached &&
        Array.isArray(cached.workingDays) &&
        cached.workingDays.length === 12 &&
        cached.workingDays.every((d) => Number.isInteger(d) && d > 0 && d <= 31)
      ) {
        return cached.workingDays;
      }
    } catch (cacheReadError) {
      logger.warn('Failed to read cached calendar for ' + year, cacheReadError);
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const response = await fetch(`https://isdayoff.ru/api/getdata?year=${year}`, {
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new Error(`Calendar API returned HTTP ${response.status}`);
      }

      const dataStr = await response.text();
      const workingDays = parseIsDayOffPayload(year, dataStr);
      if (!workingDays) {
        throw new Error('Invalid calendar payload received from isdayoff.ru');
      }

      try {
        await db.calendarData.put({ year, workingDays });
      } catch (cacheWriteError) {
        logger.warn('Failed to cache calendar for ' + year, cacheWriteError);
      }

      return workingDays;
    } catch (error) {
      logger.warn('Failed to fetch calendar for ' + year + ', using fallback', error);
      return getFallbackWorkingDays(year);
    } finally {
      clearTimeout(timeoutId);
    }
  }
}
