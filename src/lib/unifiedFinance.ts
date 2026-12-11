import { Deposit, SimulationState, TaxBracket, TaxBracketDetail, TaxYearSettings, YearData } from '../types';
import { calculateIncomeByYears } from './depositCalculations';
import { calculateDepositInterestTax, calculateProgressiveTaxDetailed } from './taxCalculator';
import { calculateIncomeSchedule } from './incomeCalculations';

interface UnifiedFinanceInput {
  selectedYear: number;
  yearData?: YearData;
  deposits: Deposit[];
  taxSettings: TaxYearSettings[];
  taxBrackets: Record<number, TaxBracket[]>;
  simulation?: SimulationState;
  includeDeposits?: boolean;
}

export interface UnifiedFinanceResult {
  salaryGross: number;
  salaryTax: number;
  salaryNet: number;
  depositsIncome: number;
  depositsTax: number;
  depositsNet: number;
  taxableDepositIncome: number;
  totalDeductions: number;
  totalGross: number;
  totalTax: number;
  totalNet: number;
  effectiveRate: number;
  depositLimit: number;
  brackets: TaxBracketDetail[];
}

export function calculateUnifiedFinance({
  selectedYear,
  yearData,
  deposits,
  taxSettings,
  taxBrackets,
  simulation,
  includeDeposits = true
}: UnifiedFinanceInput): UnifiedFinanceResult {
  let depositsIncome = 0;
  if (includeDeposits) {
    for (const deposit of deposits) {
      if (deposit.isArchived) continue;
      const yearIncome = calculateIncomeByYears(deposit).find(yi => Number(yi.year) === Number(selectedYear))?.income || 0;
      depositsIncome += yearIncome;
    }
  }

  const currentYearSettings = taxSettings.find(s => Number(s.year) === Number(selectedYear)) || { year: Number(selectedYear), limit: 210000, ndflRate: 13 };
  const taxableDepositIncome = Math.max(0, depositsIncome - currentYearSettings.limit);

  const schedule = calculateIncomeSchedule({
    year: selectedYear,
    yearData,
    taxBrackets,
    simulation,
  });

  const salaryGross = schedule.totalSalaryGross;
  const totalDeductions = schedule.totalDeductions;

  // По ст. 224 п. 1.1 НК РФ проценты по вкладам облагаются по отдельной базе (13% до 2,4 млн / 15% свыше)
  // и не смешиваются с зарплатой, а зарплатные вычеты (ИИС, соц., имущ.) к вкладам не применяются.
  const { tax: salaryTax, brackets } = calculateProgressiveTaxDetailed(salaryGross, selectedYear, taxBrackets, totalDeductions);
  const depositsTax = includeDeposits
    ? calculateDepositInterestTax(taxableDepositIncome, selectedYear, currentYearSettings.ndflRate)
    : 0;
  const totalTax = salaryTax + depositsTax;

  const salaryNet = salaryGross - salaryTax;
  const depositsNet = depositsIncome - depositsTax;
  const totalGross = salaryGross + depositsIncome;
  const totalNet = salaryNet + depositsNet;
  const effectiveRate = totalGross > 0 ? (totalTax / totalGross) * 100 : 0;

  return {
    salaryGross,
    salaryTax,
    salaryNet,
    depositsIncome,
    depositsTax,
    depositsNet,
    taxableDepositIncome,
    totalDeductions,
    totalGross,
    totalTax,
    totalNet,
    effectiveRate,
    depositLimit: currentYearSettings.limit,
    brackets
  };
}
