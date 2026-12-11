import {
  CalculatedMonth,
  MonthData,
  SimulationState,
  TaxBracket,
  YearData,
} from '../types';
import { QUARTERS } from './constants';
import { calculateProgressiveTaxDetailed } from './taxCalculator';

export type MainBonusCalcType = 'rub' | 'percent' | 'coef';
export type QuarterBonusCalcType = 'rub' | 'percent' | 'coef';
export type AnnualBonusCalcType = 'rub' | 'percent' | 'coef' | 'percent_annual';

export interface IncomeCalculationRow {
  calculatedMonths: (CalculatedMonth & {
    v2Bonus: number;
    quarterBonus: number;
    totalBonus: number;
    isProjected?: boolean;
  })[];
  monthsGrossTotal: number;
  annualBonusGross: number;
  annualBonusTax: number;
  annualBonusNet: number;
  extraAnnualBonusGross: number;
  extraAnnualBonusTax: number;
  extraAnnualBonusNet: number;
  additionalIncomeGross: number;
  totalDeductions: number;
  totalSalaryGross: number;
  totalBonusColumn: number;
  customColumnTotals: Record<string, number>;
  quarterKrd: number[];
  yearKrd: number;
}

/**
 * Calculates effective monthly base salary with working days ratio and NaN/zero guards.
 */
export function calculateMonthBase(m: Pick<MonthData, 'salary' | 'factDays' | 'normDays'>): number {
  const salary = Number.isFinite(m.salary) && m.salary > 0 ? m.salary : 0;
  if (salary === 0) return 0;

  const norm = Number.isFinite(m.normDays) && m.normDays > 0 ? m.normDays : 0;
  if (norm === 0) return 0;

  const fact = Number.isFinite(m.factDays) && m.factDays > 0 ? m.factDays : 0;
  return fact < norm ? salary * (fact / norm) : salary;
}

/**
 * Calculates working days time coefficient (Крд = Фрд / Нрд, capped at 1) for a list of months.
 */
export function calculateKrd(months: Array<Pick<MonthData, 'factDays' | 'normDays'>>): number {
  const norm = months.reduce(
    (sum, m) => sum + (Number.isFinite(m.normDays) && m.normDays > 0 ? m.normDays : 0),
    0
  );
  if (norm <= 0) return 0;

  const fact = months.reduce(
    (sum, m) => sum + (Number.isFinite(m.factDays) && m.factDays > 0 ? m.factDays : 0),
    0
  );
  return fact < norm ? fact / norm : 1;
}

export function calculateQuarterKrd(months: MonthData[], qIndex: number): number {
  const quarter = QUARTERS[qIndex];
  if (!quarter) return 0;
  const qMonths = quarter.months
    .map((mi) => months[mi])
    .filter((m): m is MonthData => Boolean(m));
  return calculateKrd(qMonths);
}

export function calculateYearKrd(months: MonthData[]): number {
  return calculateKrd(months);
}

/**
 * Calculates monthly main bonus (system_main_bonus) respecting visibility flag and calculation mode.
 */
export function calculateMonthlyMainBonus(
  monthBase: number,
  rawValue: number,
  calcType: MainBonusCalcType = 'rub',
  isVisible: boolean = false
): number {
  if (!isVisible) return 0;
  const val = Number.isFinite(rawValue) && rawValue > 0 ? rawValue : 0;
  if (val === 0) return 0;

  if (calcType === 'percent') return monthBase * (val / 100);
  if (calcType === 'coef') return monthBase * val;
  return val;
}

/**
 * Calculates a single custom V2 column value for a month.
 */
export function calculateCustomColumnAmount(
  monthBase: number,
  rawValue: number,
  colType: 'rub' | 'percent_base'
): number {
  const val = Number.isFinite(rawValue) ? rawValue : 0;
  if (colType === 'percent_base') return monthBase * (val / 100);
  return val;
}

/**
 * Calculates quarterly bonus following HR formula:
 * - rub: rawValue
 * - percent: bonusBase * (rawValue / 100) * Крд_кв
 * - coef: bonusBase * rawValue * Крд_кв
 */
export function calculateQuarterBonus(
  bonusBase: number,
  rawValue: number,
  calcType: QuarterBonusCalcType = 'rub',
  quarterKrd: number = 1,
  isVisible: boolean = true
): number {
  if (!isVisible) return 0;
  const val = Number.isFinite(rawValue) && rawValue > 0 ? rawValue : 0;
  if (val === 0) return 0;

  const base = Number.isFinite(bonusBase) && bonusBase > 0 ? bonusBase : 0;
  const krd = Number.isFinite(quarterKrd) && quarterKrd > 0 ? quarterKrd : 0;

  if (calcType === 'percent') return base * (val / 100) * krd;
  if (calcType === 'coef') return base * val * krd;
  return val;
}

/**
 * Calculates annual or extra annual bonus following HR formula:
 * - rub: rawValue
 * - percent: bonusBase * (rawValue / 100) * Крд_год
 * - coef: bonusBase * rawValue * Крд_год
 * - percent_annual: annualGrossBase * (rawValue / 100)
 */
export function calculateAnnualBonusAmount(
  bonusBase: number,
  rawValue: number,
  calcType: AnnualBonusCalcType = 'rub',
  yearKrd: number = 1,
  annualGrossBase: number = 0,
  isVisible: boolean = true
): number {
  if (!isVisible) return 0;
  const val = Number.isFinite(rawValue) && rawValue > 0 ? rawValue : 0;
  if (val === 0) return 0;

  const base = Number.isFinite(bonusBase) && bonusBase > 0 ? bonusBase : 0;
  const krd = Number.isFinite(yearKrd) && yearKrd > 0 ? yearKrd : 0;
  const grossBase = Number.isFinite(annualGrossBase) && annualGrossBase > 0 ? annualGrossBase : 0;

  if (calcType === 'percent') return base * (val / 100) * krd;
  if (calcType === 'coef') return base * val * krd;
  if (calcType === 'percent_annual') return grossBase * (val / 100);
  return val;
}

export function getTotalDeductions(yearData?: YearData): number {
  if (!yearData) return 0;
  return (
    (Number.isFinite(yearData.iisContribution) ? yearData.iisContribution || 0 : 0) +
    (Number.isFinite(yearData.deductions?.social) ? yearData.deductions?.social || 0 : 0) +
    (Number.isFinite(yearData.deductions?.property) ? yearData.deductions?.property || 0 : 0) +
    (Number.isFinite(yearData.deductions?.standard) ? yearData.deductions?.standard || 0 : 0)
  );
}

/**
 * Computes marginal progressive tax for an incremental income slice using the configured year's tax brackets.
 */
export function calculateIncrementalTax(
  prevGross: number,
  sliceGross: number,
  year: number,
  taxBrackets: Record<number, TaxBracket[]>,
  deductions: number = 0
): number {
  if (!Number.isFinite(sliceGross) || sliceGross <= 0) return 0;
  const prevTax = calculateProgressiveTaxDetailed(prevGross, year, taxBrackets, deductions).tax;
  const nextTax = calculateProgressiveTaxDetailed(prevGross + sliceGross, year, taxBrackets, deductions).tax;
  return Math.max(0, nextTax - prevTax);
}

/**
 * Single source of truth for computing 12 months, annual bonuses, and progressive row-level tax
 * for both real data and autonomous What-If simulation mode.
 */
export function calculateIncomeSchedule({
  year,
  yearData,
  taxBrackets,
  simulation,
}: {
  year: number;
  yearData?: YearData;
  taxBrackets: Record<number, TaxBracket[]>;
  simulation?: SimulationState;
}): IncomeCalculationRow {
  const totalDeductions = getTotalDeductions(yearData);
  const isSimActive = Boolean(simulation?.isActive);

  if (isSimActive && simulation) {
    const salaryMult = 1 + (simulation.salaryIncrease || 0) / 100;
    const bonusMult = simulation.bonusMultiplier || 1;
    const projectionBaseSalary =
      simulation.projectedSalary !== undefined
        ? simulation.projectedSalary
        : yearData?.bonusBase || 0;
    const displaySalary = projectionBaseSalary * salaryMult;
    const extraSimIncome = Number.isFinite(simulation.extraIncome) ? simulation.extraIncome || 0 : 0;

    let runningGross = 0;
    let totalBonusColumn = 0;

    const calculatedMonths = Array.from({ length: 12 }).map((_, index) => {
      const monthNum = index + 1;
      let bonus = 0;
      const bonusVal = simulation.bonusValue ?? 0;

      if (simulation.bonusFrequency === 'monthly') {
        bonus = simulation.bonusType === 'fixed' ? bonusVal : projectionBaseSalary * bonusVal;
      } else if (simulation.bonusFrequency === 'quarterly' && monthNum % 3 === 0) {
        bonus = simulation.bonusType === 'fixed' ? bonusVal : projectionBaseSalary * bonusVal;
      } else if (simulation.bonusFrequency === 'annual' && monthNum === 12) {
        bonus = simulation.bonusType === 'fixed' ? bonusVal : projectionBaseSalary * bonusVal;
      }

      bonus *= bonusMult;
      totalBonusColumn += bonus;

      const gross = displaySalary + bonus;
      const tax = calculateIncrementalTax(runningGross, gross, year, taxBrackets, totalDeductions);
      runningGross += gross;

      return {
        normDays: yearData?.months?.[index]?.normDays ?? 20,
        factDays: yearData?.months?.[index]?.normDays ?? 20,
        salary: displaySalary,
        base: displaySalary,
        bonus,
        quarterBonus: simulation.bonusFrequency === 'quarterly' ? bonus : 0,
        v2Bonus: simulation.bonusFrequency === 'monthly' ? bonus : 0,
        totalBonus: bonus,
        gross,
        tax13: tax,
        net13: gross - tax,
        isProjected: true,
      };
    });

    return {
      calculatedMonths,
      monthsGrossTotal: runningGross,
      annualBonusGross: 0,
      annualBonusTax: 0,
      annualBonusNet: 0,
      extraAnnualBonusGross: 0,
      extraAnnualBonusTax: 0,
      extraAnnualBonusNet: 0,
      additionalIncomeGross: extraSimIncome,
      totalDeductions,
      totalSalaryGross: runningGross + extraSimIncome,
      totalBonusColumn,
      customColumnTotals: {},
      quarterKrd: [1, 1, 1, 1],
      yearKrd: 1,
    };
  }

  if (!yearData) {
    return {
      calculatedMonths: [],
      monthsGrossTotal: 0,
      annualBonusGross: 0,
      annualBonusTax: 0,
      annualBonusNet: 0,
      extraAnnualBonusGross: 0,
      extraAnnualBonusTax: 0,
      extraAnnualBonusNet: 0,
      additionalIncomeGross: 0,
      totalDeductions: 0,
      totalSalaryGross: 0,
      totalBonusColumn: 0,
      customColumnTotals: {},
      quarterKrd: [1, 1, 1, 1],
      yearKrd: 1,
    };
  }

  const settings = yearData.v2?.settings;
  const showQuarterly = settings?.showQuarterly ?? true;
  const showMonthly = settings?.showMonthly ?? false;
  const showAnnual = settings?.showAnnual ?? true;
  const showExtraAnnual = settings?.showExtraAnnual ?? true;
  const quarterCalcType: QuarterBonusCalcType = settings?.quarterCalcType || 'rub';
  const mainCalcType: MainBonusCalcType = settings?.mainCalcType || 'rub';
  const annualCalcType: AnnualBonusCalcType = settings?.annualCalcType || 'rub';
  const extraAnnualCalcType: AnnualBonusCalcType = settings?.extraAnnualCalcType || 'rub';
  const bonusBase = yearData.bonusBase || 0;

  const quarterKrd = [0, 1, 2, 3].map((qIdx) => calculateQuarterKrd(yearData.months, qIdx));
  const yearKrd = calculateYearKrd(yearData.months);

  let runningGross = 0;
  let totalBonusColumn = 0;
  const customColumnTotals: Record<string, number> = {};
  yearData.v2?.columns.forEach((col) => {
    customColumnTotals[col.id] = 0;
  });

  const calculatedMonths = yearData.months.map((m, index) => {
    const base = calculateMonthBase(m);

    let quarterBonus = 0;
    if (index % 3 === 2) {
      const qIndex = Math.floor(index / 3);
      const rawQVal = yearData.quarters?.[qIndex]?.bonusAmount || 0;
      quarterBonus = calculateQuarterBonus(
        bonusBase,
        rawQVal,
        quarterCalcType,
        quarterKrd[qIndex],
        showQuarterly
      );
    }

    let mainBonus = 0;
    let customColsTotal = 0;
    if (yearData.v2) {
      const v2Month = yearData.v2.months[index];
      const rawMainVal = v2Month?.values?.['system_main_bonus'] || 0;
      mainBonus = calculateMonthlyMainBonus(base, rawMainVal, mainCalcType, showMonthly);

      yearData.v2.columns.forEach((col) => {
        const rawColVal = v2Month?.values?.[col.id] || 0;
        const colAmount = calculateCustomColumnAmount(base, rawColVal, col.type);
        customColsTotal += colAmount;
        customColumnTotals[col.id] = (customColumnTotals[col.id] || 0) + colAmount;
      });
    }

    const v2Bonus = mainBonus + customColsTotal;
    const totalBonus = quarterBonus + mainBonus;
    totalBonusColumn += totalBonus;

    const gross = base + quarterBonus + v2Bonus;
    const tax = calculateIncrementalTax(runningGross, gross, year, taxBrackets, totalDeductions);
    runningGross += gross;

    return {
      ...m,
      base,
      bonus: quarterBonus + v2Bonus,
      quarterBonus,
      v2Bonus,
      totalBonus,
      gross,
      tax13: tax,
      net13: gross - tax,
      isProjected: false,
    };
  });

  const monthsGrossTotal = runningGross;

  const annualBonusGross = calculateAnnualBonusAmount(
    bonusBase,
    yearData.annualBonusAmount || 0,
    annualCalcType,
    yearKrd,
    monthsGrossTotal,
    showAnnual
  );
  const annualBonusTax = calculateIncrementalTax(
    runningGross,
    annualBonusGross,
    year,
    taxBrackets,
    totalDeductions
  );
  const annualBonusNet = annualBonusGross - annualBonusTax;
  runningGross += annualBonusGross;

  const extraAnnualBonusGross = calculateAnnualBonusAmount(
    bonusBase,
    yearData.extraBonusAmount || 0,
    extraAnnualCalcType,
    yearKrd,
    monthsGrossTotal + annualBonusGross,
    showExtraAnnual
  );
  const extraAnnualBonusTax = calculateIncrementalTax(
    runningGross,
    extraAnnualBonusGross,
    year,
    taxBrackets,
    totalDeductions
  );
  const extraAnnualBonusNet = extraAnnualBonusGross - extraAnnualBonusTax;
  runningGross += extraAnnualBonusGross;

  const additionalIncomeGross = Number.isFinite(yearData.additionalIncome)
    ? yearData.additionalIncome || 0
    : 0;
  runningGross += additionalIncomeGross;

  totalBonusColumn += annualBonusGross + extraAnnualBonusGross;

  return {
    calculatedMonths,
    monthsGrossTotal,
    annualBonusGross,
    annualBonusTax,
    annualBonusNet,
    extraAnnualBonusGross,
    extraAnnualBonusTax,
    extraAnnualBonusNet,
    additionalIncomeGross,
    totalDeductions,
    totalSalaryGross: runningGross,
    totalBonusColumn,
    customColumnTotals,
    quarterKrd,
    yearKrd,
  };
}
