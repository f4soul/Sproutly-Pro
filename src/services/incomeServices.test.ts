import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  getFallbackWorkingDays,
  isLeapYear,
  parseIsDayOffPayload,
} from '../lib/calendarUtils';
import { buildIncomeExportRows } from '../lib/incomeExportUtils';
import { calculateIncomeSchedule } from '../lib/incomeCalculations';
import { YearData } from '../types';

describe('CalendarService helpers', () => {
  it('detects leap years accurately', () => {
    assert.equal(isLeapYear(2024), true);
    assert.equal(isLeapYear(2025), false);
    assert.equal(isLeapYear(2026), false);
    assert.equal(isLeapYear(2000), true);
    assert.equal(isLeapYear(1900), false);
  });

  it('returns official 12-month fallbacks for 2024, 2025, 2026', () => {
    const d2024 = getFallbackWorkingDays(2024);
    const d2025 = getFallbackWorkingDays(2025);
    const d2026 = getFallbackWorkingDays(2026);

    assert.equal(d2024.length, 12);
    assert.equal(d2025.length, 12);
    assert.equal(d2026.length, 12);
    assert.equal(d2024.reduce((a, b) => a + b, 0), 248);
    assert.equal(d2025.reduce((a, b) => a + b, 0), 247);
    assert.equal(d2026.reduce((a, b) => a + b, 0), 247);
  });

  it('parses valid 365-day and 366-day isdayoff.ru payloads', () => {
    // 2026 is non-leap (365 days), all working ('0')
    const allWorking2026 = '0'.repeat(365);
    const parsed2026 = parseIsDayOffPayload(2026, allWorking2026);
    assert.deepEqual(parsed2026, [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]);

    // 2024 is leap (366 days), mix of '0', '2', '4', '1'
    const mix2024 = '0241'.repeat(91) + '01';
    assert.equal(mix2024.length, 366);
    const parsed2024 = parseIsDayOffPayload(2024, `  ${mix2024}\n`);
    assert.ok(parsed2024 !== null);
    assert.equal(parsed2024!.length, 12);
    assert.equal(parsed2024!.reduce((a, b) => a + b, 0), 91 * 3 + 1);
  });

  it('rejects malformed payloads, wrong lengths, and API error codes', () => {
    assert.equal(parseIsDayOffPayload(2026, '100'), null);
    assert.equal(parseIsDayOffPayload(2026, '<html>error</html>'), null);
    assert.equal(parseIsDayOffPayload(2026, '0'.repeat(366)), null); // 2026 is not leap
    assert.equal(parseIsDayOffPayload(2024, '0'.repeat(365)), null); // 2024 is leap
    assert.equal(parseIsDayOffPayload(2026, '1'.repeat(365)), null); // 0 working days invalid
    assert.equal(parseIsDayOffPayload(2026, '9'.repeat(365)), null); // invalid code
  });
});

describe('ExportService buildIncomeExportRows', () => {
  it('reconciles custom columns, annual bonuses, and progressive NDFL into ИТОГО', () => {
    const yearData: YearData = {
      year: 2026,
      months: Array.from({ length: 12 }, () => ({
        normDays: 20,
        factDays: 20,
        salary: 200_000,
      })),
      quarters: [
        { bonusCoef: 0, bonusAmount: 0 },
        { bonusCoef: 0, bonusAmount: 0 },
        { bonusCoef: 0, bonusAmount: 0 },
        { bonusCoef: 0, bonusAmount: 0 },
      ],
      bonusBase: 200_000,
      annualBonusCoef: 0,
      annualBonusAmount: 1, // coef 1.0 -> 200 000 ₽
      extraBonusAmount: 50_000,
      additionalIncome: 10_000,
      v2: {
        columns: [
          { id: 'c_nad', name: 'Надбавка', type: 'percent_base', group: 'other' },
        ],
        settings: {
          showMonthly: false,
          showQuarterly: false,
          showAnnual: true,
          showExtraAnnual: true,
          annualCalcType: 'coef',
          extraAnnualCalcType: 'rub',
        },
        months: Array.from({ length: 12 }, () => ({
          normDays: 20,
          factDays: 20,
          salary: 200_000,
          values: { c_nad: 10 }, // 10% of 200k = 20 000 ₽ / month -> 240 000 ₽ / year
        })),
      },
    };

    const schedule = calculateIncomeSchedule({ year: 2026, yearData, taxBrackets: {} });
    const totalGross = schedule.totalSalaryGross;
    const progressiveTax =
      schedule.calculatedMonths.reduce((sum, m) => sum + m.tax13, 0) +
      schedule.annualBonusTax +
      schedule.extraAnnualBonusTax;
    const finalNet = totalGross - progressiveTax;

    const { rows, rubColIndices } = buildIncomeExportRows(
      schedule.calculatedMonths,
      { totalGross, progressiveTax, finalNet },
      { yearData, schedule }
    );

    // 12 months + annual bonus + extra bonus + additional income + ИТОГО = 16 rows
    assert.equal(rows.length, 16);
    assert.equal(rows[0]['Надбавка'], 20_000);
    assert.equal(rows[0]['Оклад (Gross)'], 200_000);
    assert.equal(rows[0]['Премия (Gross)'], 0);
    assert.equal(rows[0]['Итого (Gross)'], 220_000);
    assert.ok('НДФЛ' in rows[0]);
    assert.ok(!('Налог (13%)' in rows[0]));

    const annualRow = rows.find((r) => r['Месяц'] === 'Годовая премия');
    assert.equal(annualRow?.['Итого (Gross)'], 200_000);

    const totalRow = rows[rows.length - 1];
    assert.equal(totalRow['Месяц'], 'ИТОГО');
    assert.equal(totalRow['Оклад (Gross)'], 2_400_000);
    assert.equal(totalRow['Надбавка'], 240_000);
    assert.equal(totalRow['Премия (Gross)'], 260_000);
    assert.equal(totalRow['Итого (Gross)'], 2_900_000);
    assert.equal(totalRow['НДФЛ'], progressiveTax);
    assert.equal(totalRow['На руки (Net)'], finalNet);

    // Non-currency columns (0: Месяц, 1: Норма, 2: Факт) excluded from rubColIndices
    assert.ok(!rubColIndices.includes(0));
    assert.ok(!rubColIndices.includes(1));
    assert.ok(!rubColIndices.includes(2));
    assert.ok(rubColIndices.includes(3));
  });
});
