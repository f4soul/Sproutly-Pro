import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateMonthBase,
  calculateKrd,
  calculateQuarterKrd,
  calculateYearKrd,
  calculateMonthlyMainBonus,
  calculateCustomColumnAmount,
  calculateQuarterBonus,
  calculateAnnualBonusAmount,
  calculateIncomeSchedule,
} from './incomeCalculations';
import { calculateProgressiveTaxDetailed } from './taxCalculator';
import { calculateUnifiedFinance } from './unifiedFinance';
import { SimulationState, TaxBracket, YearData } from '../types';

const taxBrackets2026: Record<number, TaxBracket[]> = {
  2026: [
    { limit: 2_400_000, rate: 0.13, label: '13%' },
    { limit: 5_000_000, rate: 0.15, label: '15%' },
    { limit: 20_000_000, rate: 0.18, label: '18%' },
    { limit: 50_000_000, rate: 0.20, label: '20%' },
    { limit: Infinity, rate: 0.22, label: '22%' },
  ],
};

function makeYearData(overrides: Partial<YearData> = {}): YearData {
  const months = Array.from({ length: 12 }, () => ({
    normDays: 20,
    factDays: 20,
    salary: 200_000,
  }));
  return {
    year: 2026,
    bonusBase: 200_000,
    months,
    quarters: [
      { bonusCoef: 0, bonusAmount: 0 },
      { bonusCoef: 0, bonusAmount: 0 },
      { bonusCoef: 0, bonusAmount: 0 },
      { bonusCoef: 0, bonusAmount: 0 },
    ],
    annualBonusCoef: 0,
    annualBonusAmount: 0,
    extraBonusAmount: 0,
    additionalIncome: 0,
    v2: {
      columns: [],
      months: months.map((m) => ({ ...m, values: {} })),
      settings: {
        showMonthly: false,
        showQuarterly: true,
        showAnnual: true,
        showExtraAnnual: true,
        mainCalcType: 'rub',
        quarterCalcType: 'rub',
        annualCalcType: 'rub',
        extraAnnualCalcType: 'rub',
      },
    },
    ...overrides,
  };
}

test('calculateMonthBase: full days, partial days, overtime cap, zero normDays and NaN guards', () => {
  assert.equal(calculateMonthBase({ salary: 100_000, normDays: 20, factDays: 20 }), 100_000);
  assert.equal(calculateMonthBase({ salary: 100_000, normDays: 20, factDays: 10 }), 50_000);
  assert.equal(calculateMonthBase({ salary: 100_000, normDays: 20, factDays: 25 }), 100_000);
  assert.equal(calculateMonthBase({ salary: 100_000, normDays: 0, factDays: 10 }), 0);
  assert.equal(calculateMonthBase({ salary: -50_000, normDays: 20, factDays: 10 }), 0);
  assert.equal(calculateMonthBase({ salary: Number.NaN, normDays: 20, factDays: 10 }), 0);
  assert.equal(calculateMonthBase({ salary: 100_000, normDays: 20, factDays: Number.NaN }), 0);
});

test('calculateKrd / calculateQuarterKrd / calculateYearKrd: proportional ratio capped at 1', () => {
  const months = Array.from({ length: 12 }, (_, idx) => ({
    normDays: 20,
    factDays: idx === 0 ? 10 : idx === 3 ? 25 : 20,
    salary: 100_000,
  }));

  // Q1: (10 + 20 + 20) / 60 = 50 / 60
  assert.ok(Math.abs(calculateQuarterKrd(months, 0) - 50 / 60) < 1e-9);
  // Q2: (25 + 20 + 20) / 60 > 1 => capped at 1
  assert.equal(calculateQuarterKrd(months, 1), 1);
  // Year: (10 + 25 + 10*20) / 240 = 235 / 240
  assert.ok(Math.abs(calculateYearKrd(months) - 235 / 240) < 1e-9);
  // Zero norm days => 0 (no NaN)
  assert.equal(calculateKrd([{ normDays: 0, factDays: 0 }]), 0);
});

test('calculateQuarterBonus: rub, percent, coef with quarterKrd and visibility toggle', () => {
  assert.equal(calculateQuarterBonus(200_000, 50_000, 'rub', 0.5, true), 50_000);
  assert.equal(calculateQuarterBonus(200_000, 25, 'percent', 0.8, true), 40_000);
  assert.equal(calculateQuarterBonus(200_000, 0.75, 'coef', 0.5, true), 75_000);
  assert.equal(calculateQuarterBonus(200_000, 0.75, 'coef', 1, false), 0);
});

test('calculateAnnualBonusAmount: rub, percent, coef with yearKrd, percent_annual and visibility', () => {
  assert.equal(calculateAnnualBonusAmount(200_000, 300_000, 'rub', 0.5, 2_400_000, true), 300_000);
  assert.equal(calculateAnnualBonusAmount(200_000, 150, 'percent', 0.5, 2_400_000, true), 150_000);
  assert.equal(calculateAnnualBonusAmount(200_000, 2.5, 'coef', 0.8, 2_400_000, true), 400_000);
  assert.equal(calculateAnnualBonusAmount(200_000, 10, 'percent_annual', 0.5, 3_000_000, true), 300_000);
  assert.equal(calculateAnnualBonusAmount(200_000, 2.5, 'coef', 1, 2_400_000, false), 0);
});

test('calculateMonthlyMainBonus & calculateCustomColumnAmount: rub, percent, coef, percent_base', () => {
  assert.equal(calculateMonthlyMainBonus(150_000, 30_000, 'rub', true), 30_000);
  assert.equal(calculateMonthlyMainBonus(150_000, 20, 'percent', true), 30_000);
  assert.equal(calculateMonthlyMainBonus(150_000, 0.5, 'coef', true), 75_000);
  assert.equal(calculateMonthlyMainBonus(150_000, 0.5, 'coef', false), 0);

  assert.equal(calculateCustomColumnAmount(150_000, 10_000, 'rub'), 10_000);
  assert.equal(calculateCustomColumnAmount(150_000, 10, 'percent_base'), 15_000);
});

test('calculateIncomeSchedule: progressive row-level taxes sum to annual progressive tax across 2.4M & 5M brackets with deductions and Krd', () => {
  const yearData = makeYearData({
    bonusBase: 300_000,
    months: Array.from({ length: 12 }, (_, i) => ({
      normDays: 20,
      factDays: i === 0 ? 10 : 20, // Jan half-month => Q1 Krd = 50/60, Year Krd = 230/240
      salary: 400_000,
    })),
    quarters: [
      { bonusCoef: 1, bonusAmount: 1 }, // 300k * 1 * (50/60) = 250_000
      { bonusCoef: 1, bonusAmount: 1 }, // 300k * 1 * 1 = 300_000
      { bonusCoef: 0, bonusAmount: 0 },
      { bonusCoef: 0, bonusAmount: 0 },
    ],
    annualBonusAmount: 1.2, // 300k * 1.2 * (230/240) = 345_000
    extraBonusAmount: 10, // 10% of (monthsGrossTotal + annualBonusGross)
    iisContribution: 400_000,
    deductions: { social: 150_000, property: 0, standard: 0 },
    v2: {
      columns: [{ id: 'col_1', name: 'Надбавка', type: 'percent_base', group: 'allowance' }],
      months: Array.from({ length: 12 }, (_, i) => ({
        normDays: 20,
        factDays: i === 0 ? 10 : 20,
        salary: 400_000,
        values: { system_main_bonus: 10, col_1: 5 },
      })),
      settings: {
        showMonthly: true,
        showQuarterly: true,
        showAnnual: true,
        showExtraAnnual: true,
        mainCalcType: 'percent',
        quarterCalcType: 'coef',
        annualCalcType: 'coef',
        extraAnnualCalcType: 'percent_annual',
      },
    },
  });

  const schedule = calculateIncomeSchedule({
    year: 2026,
    yearData,
    taxBrackets: taxBrackets2026,
  });

  // Verify Krd-weighted quarterly and annual bonuses
  assert.ok(Math.abs(schedule.calculatedMonths[2].quarterBonus - 250_000) < 1e-6);
  assert.ok(Math.abs(schedule.calculatedMonths[5].quarterBonus - 300_000) < 1e-6);
  assert.ok(Math.abs(schedule.annualBonusGross - 345_000) < 1e-6);
  assert.ok(
    Math.abs(
      schedule.extraAnnualBonusGross - (schedule.monthsGrossTotal + schedule.annualBonusGross) * 0.1
    ) < 1e-6
  );

  // Sum of row-level progressive taxes (12 months + annual + extra annual) MUST equal annual progressive tax
  const sumRowTax =
    schedule.calculatedMonths.reduce((s, m) => s + m.tax13, 0) +
    schedule.annualBonusTax +
    schedule.extraAnnualBonusTax;
  const annualProgressive = calculateProgressiveTaxDetailed(
    schedule.totalSalaryGross,
    2026,
    taxBrackets2026,
    schedule.totalDeductions
  );

  assert.equal(sumRowTax, annualProgressive.tax);
  assert.ok(schedule.calculatedMonths.every((m) => Number.isInteger(m.tax13)));
  assert.ok(Number.isInteger(schedule.annualBonusTax));
  assert.ok(Number.isInteger(schedule.extraAnnualBonusTax));
  // Custom column col_1 (5% of base): Jan base 200k => 10k, Feb-Dec base 400k => 11 * 20k = 220k; total = 230k
  assert.equal(schedule.customColumnTotals['col_1'], 230_000);
  // Annual bonus crosses above 5M => marginal tax > 13%
  assert.ok(schedule.annualBonusTax > schedule.annualBonusGross * 0.13);
});

test('calculateIncomeSchedule: toggling visibility off excludes hidden bonuses and stays in parity with calculateUnifiedFinance', () => {
  const yearData = makeYearData({
    annualBonusAmount: 500_000,
    extraBonusAmount: 250_000,
    quarters: [
      { bonusCoef: 0, bonusAmount: 100_000 },
      { bonusCoef: 0, bonusAmount: 100_000 },
      { bonusCoef: 0, bonusAmount: 100_000 },
      { bonusCoef: 0, bonusAmount: 100_000 },
    ],
    v2: {
      columns: [],
      months: Array.from({ length: 12 }, () => ({
        normDays: 20,
        factDays: 20,
        salary: 200_000,
        values: { system_main_bonus: 50_000 },
      })),
      settings: {
        showMonthly: false,
        showQuarterly: false,
        showAnnual: false,
        showExtraAnnual: true,
        mainCalcType: 'rub',
        quarterCalcType: 'rub',
        annualCalcType: 'rub',
        extraAnnualCalcType: 'rub',
      },
    },
  });

  const schedule = calculateIncomeSchedule({ year: 2026, yearData, taxBrackets: taxBrackets2026 });
  const unified = calculateUnifiedFinance({
    selectedYear: 2026,
    yearData,
    deposits: [],
    taxSettings: [],
    taxBrackets: taxBrackets2026,
    includeDeposits: false,
  });

  assert.equal(schedule.annualBonusGross, 0);
  assert.equal(schedule.extraAnnualBonusGross, 250_000);
  assert.equal(schedule.calculatedMonths[2].quarterBonus, 0);
  assert.equal(schedule.calculatedMonths[0].v2Bonus, 0);
  assert.equal(schedule.totalSalaryGross, 12 * 200_000 + 250_000);
  assert.equal(unified.totalGross, schedule.totalSalaryGross);
});

test('calculateIncomeSchedule: What-If simulation matches calculateUnifiedFinance across frequencies', () => {
  const yearData = makeYearData();
  const frequencies: SimulationState['bonusFrequency'][] = ['monthly', 'quarterly', 'annual'];

  for (const bonusFrequency of frequencies) {
    const simulation: SimulationState = {
      isActive: true,
      salaryIncrease: 10,
      bonusMultiplier: 1.5,
      extraIncome: 120_000,
      projectedSalary: 250_000,
      bonusFrequency,
      bonusType: 'coef',
      bonusValue: 0.5,
    };

    const schedule = calculateIncomeSchedule({
      year: 2026,
      yearData,
      taxBrackets: taxBrackets2026,
      simulation,
    });
    const unified = calculateUnifiedFinance({
      selectedYear: 2026,
      yearData,
      deposits: [],
      taxSettings: [],
      taxBrackets: taxBrackets2026,
      simulation,
      includeDeposits: false,
    });

    assert.equal(schedule.totalSalaryGross, unified.totalGross);
    assert.equal(schedule.calculatedMonths.length, 12);
    assert.ok(schedule.calculatedMonths.every((m) => m.isProjected));
  }
});

test('calculateIncomeSchedule: whole-ruble cumulative tax rounding keeps zero drift on fractional salaries', () => {
  const yearData = makeYearData({
    months: Array.from({ length: 12 }, () => ({
      normDays: 21,
      factDays: 20,
      salary: 234_567.89,
    })),
    v2: {
      columns: [{ id: 'col_food', name: 'Питание', type: 'rub', group: 'allowance' }],
      months: Array.from({ length: 12 }, () => ({
        normDays: 21,
        factDays: 20,
        salary: 234_567.89,
        values: { col_food: 12_345.67 },
      })),
      settings: {
        showMonthly: false,
        showQuarterly: false,
        showAnnual: false,
        showExtraAnnual: false,
        mainCalcType: 'rub',
        quarterCalcType: 'rub',
        annualCalcType: 'rub',
        extraAnnualCalcType: 'rub',
      },
    },
  });

  const schedule = calculateIncomeSchedule({ year: 2026, yearData, taxBrackets: taxBrackets2026 });
  const annualProgressive = calculateProgressiveTaxDetailed(
    schedule.totalSalaryGross,
    2026,
    taxBrackets2026,
    schedule.totalDeductions
  );
  const sumRowTax = schedule.calculatedMonths.reduce((s, m) => s + m.tax13, 0);

  assert.ok(schedule.calculatedMonths.every((m) => Number.isInteger(m.tax13)));
  assert.equal(sumRowTax, annualProgressive.tax);
  assert.ok(Math.abs(schedule.customColumnTotals['col_food'] - 12 * 12_345.67) < 1e-6);
});

