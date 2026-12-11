import { CalculatedMonth, YearData, YearlyTotals } from '../types';
import { calculateCustomColumnAmount, IncomeCalculationRow } from './incomeCalculations';
import { MONTH_NAMES } from './constants';

export interface IncomeExportOptions {
  yearData?: YearData;
  schedule?: IncomeCalculationRow;
}

export function roundMoney(value: number): number {
  return Math.round((Number.isFinite(value) ? value : 0) * 100) / 100;
}

export function buildIncomeExportRows(
  months: CalculatedMonth[],
  totals: Partial<YearlyTotals>,
  options?: IncomeExportOptions
): { rows: Record<string, string | number>[]; rubColIndices: number[] } {
  const yearData = options?.yearData;
  const schedule = options?.schedule;
  const customColumns = yearData?.v2?.columns ?? [];

  let totalBase = 0;
  let totalPremia = 0;
  const customTotals: Record<string, number> = {};
  for (const col of customColumns) {
    customTotals[col.id] = 0;
  }

  const rows: Record<string, string | number>[] = months.map((m, i) => {
    const base = roundMoney(m.base || 0);
    totalBase = roundMoney(totalBase + base);

    const row: Record<string, string | number> = {
      'Месяц': MONTH_NAMES[i] || '',
      'Дни (Норма)': m.normDays,
      'Дни (Факт)': m.factDays,
      'Оклад (Gross)': base,
    };

    let monthCustomSum = 0;
    if (customColumns.length > 0 && yearData?.v2) {
      const v2Month = yearData.v2.months[i];
      for (const col of customColumns) {
        const rawVal = v2Month?.values?.[col.id] || 0;
        const computed = roundMoney(calculateCustomColumnAmount(base, rawVal, col.type));
        const colHeader = col.name.trim() || 'Доплата';
        row[colHeader] = computed;
        monthCustomSum = roundMoney(monthCustomSum + computed);
        customTotals[col.id] = roundMoney((customTotals[col.id] || 0) + computed);
      }
    }

    const premia = roundMoney(Math.max(0, (m.bonus || 0) - monthCustomSum));
    totalPremia = roundMoney(totalPremia + premia);

    row['Премия (Gross)'] = premia;
    row['Итого (Gross)'] = roundMoney(m.gross || 0);
    row['НДФЛ'] = roundMoney(m.tax13 || 0);
    row['На руки (Net)'] = roundMoney(m.net13 || 0);
    return row;
  });

  const makeExtraRow = (
    label: string,
    amount: number,
    tax?: number,
    net?: number
  ): Record<string, string | number> => {
    const row: Record<string, string | number> = {
      'Месяц': label,
      'Дни (Норма)': '',
      'Дни (Факт)': '',
      'Оклад (Gross)': '',
    };
    for (const col of customColumns) {
      row[col.name.trim() || 'Доплата'] = '';
    }
    row['Премия (Gross)'] = roundMoney(amount);
    row['Итого (Gross)'] = roundMoney(amount);
    row['НДФЛ'] = tax !== undefined ? roundMoney(tax) : '';
    row['На руки (Net)'] = net !== undefined ? roundMoney(net) : '';
    return row;
  };

  const annualBonus = roundMoney(schedule?.annualBonusGross ?? 0);
  const extraAnnualBonus = roundMoney(schedule?.extraAnnualBonusGross ?? 0);
  const additionalIncome = roundMoney(yearData?.additionalIncome ?? 0);

  if (annualBonus > 0) {
    rows.push(
      makeExtraRow(
        'Годовая премия',
        annualBonus,
        schedule?.annualBonusTax,
        schedule?.annualBonusNet
      )
    );
    totalPremia = roundMoney(totalPremia + annualBonus);
  }
  if (extraAnnualBonus > 0) {
    rows.push(
      makeExtraRow(
        'Доп. премия',
        extraAnnualBonus,
        schedule?.extraAnnualBonusTax,
        schedule?.extraAnnualBonusNet
      )
    );
    totalPremia = roundMoney(totalPremia + extraAnnualBonus);
  }
  if (additionalIncome > 0) {
    rows.push(makeExtraRow('Доп. доход за год', additionalIncome));
    totalPremia = roundMoney(totalPremia + additionalIncome);
  }

  const totalRow: Record<string, string | number> = {
    'Месяц': 'ИТОГО',
    'Дни (Норма)': '',
    'Дни (Факт)': '',
    'Оклад (Gross)': totalBase,
  };
  for (const col of customColumns) {
    totalRow[col.name.trim() || 'Доплата'] = customTotals[col.id] || 0;
  }
  totalRow['Премия (Gross)'] = totalPremia;
  totalRow['Итого (Gross)'] = roundMoney(totals.totalGross ?? 0);
  totalRow['НДФЛ'] = roundMoney(totals.progressiveTax ?? 0);
  totalRow['На руки (Net)'] = roundMoney(totals.finalNet ?? 0);
  rows.push(totalRow);

  const headerKeys = Object.keys(rows[0] || {});
  const rubColIndices: number[] = [];
  headerKeys.forEach((key, idx) => {
    if (key !== 'Месяц' && key !== 'Дни (Норма)' && key !== 'Дни (Факт)') {
      rubColIndices.push(idx);
    }
  });

  return { rows, rubColIndices };
}
