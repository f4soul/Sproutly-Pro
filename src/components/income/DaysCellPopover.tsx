import React, { useId } from 'react';
import { Popover, Transition } from '@headlessui/react';
import { TableInput } from '../ui/TableInput';
import { cn } from '../../lib/utils';
import { MonthData } from '../../types';

interface DaysCellPopoverProps {
  m: MonthData;
  monthIndex: number;
  handleMonthChange: (monthIndex: number, field: keyof MonthData, value: number) => void;
  isPrivate?: boolean;
}

const clampDays = (val: number) => Math.max(0, Math.min(31, Math.round(val)));

export const DaysCellPopover = ({ m, monthIndex, handleMonthChange, isPrivate }: DaysCellPopoverProps) => {
  const isDefault = m.factDays === m.normDays;
  const baseId = useId();
  const factId = `${baseId}-fact`;
  const normId = `${baseId}-norm`;

  if (isPrivate) {
    return (
      <div
        className={cn(
          "flex items-center justify-center gap-0.5 px-2 py-1 rounded-md text-[11px] lg:text-xs xl:text-sm font-bold mx-auto border transition-colors",
          isDefault
            ? "bg-slate-50/50 dark:bg-slate-900/50 border-slate-200/50 dark:border-slate-800/50 text-slate-600 dark:text-slate-400"
            : "bg-amber-50/50 dark:bg-amber-950/30 border-amber-200/50 dark:border-amber-800/30 text-amber-700 dark:text-amber-400"
        )}
      >
        <span className="w-12 text-center">**</span>
      </div>
    );
  }

  return (
    <Popover className="relative flex justify-center">
      {({ open }) => (
        <>
          <Popover.Button
            className={cn(
              "relative flex items-center justify-center px-1.5 md:px-2 py-1 rounded-md text-[11px] lg:text-xs xl:text-sm font-bold mx-auto border outline-none transition-colors after:content-[''] after:absolute after:-inset-y-2 after:-inset-x-1",
              open
                ? "ring-2 ring-primary-500/50 border-primary-500"
                : isDefault
                  ? "bg-slate-50/50 hover:bg-slate-100/50 dark:bg-slate-900/50 dark:hover:bg-slate-800/50 border-slate-200/50 dark:border-slate-800/50 text-slate-600 dark:text-slate-400"
                  : "bg-amber-50/50 hover:bg-amber-100/50 dark:bg-amber-950/30 dark:hover:bg-amber-900/40 border-amber-200/50 dark:border-amber-800/30 text-amber-700 dark:text-amber-400",
              "min-w-[40px] md:min-w-[45px]"
            )}
            title="Изменить отработанные дни"
            aria-label={`Отработанные дни: ${m.factDays} из ${m.normDays}`}
          >
            {isDefault ? m.factDays : `${m.factDays}/${m.normDays}`}
          </Popover.Button>

          <Transition
            as={React.Fragment}
            enter="transition ease-out duration-200"
            enterFrom="opacity-0 translate-y-1 scale-95"
            enterTo="opacity-100 translate-y-0 scale-100"
            leave="transition ease-in duration-150"
            leaveFrom="opacity-100 translate-y-0 scale-100"
            leaveTo="opacity-0 translate-y-1 scale-95"
          >
            <Popover.Panel className="absolute z-[100] mt-1 sm:mt-2 bg-white dark:bg-[#0B0F19] border border-slate-200/80 dark:border-white/[0.08] rounded-2xl shadow-[0_8px_30px_rgb(0,0,0,0.12)] dark:shadow-[0_12px_36px_rgb(0,0,0,0.5)] p-3 flex flex-col gap-3 w-[164px] top-full right-1/2 translate-x-1/2">
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor={factId}
                    className="text-[10px] font-bold text-slate-500 uppercase tracking-widest leading-none"
                  >
                    Факт
                  </label>
                  <TableInput
                    id={factId}
                    ariaLabel="Фактические рабочие дни"
                    value={m.factDays}
                    onChange={(v) => handleMonthChange(monthIndex, 'factDays', clampDays(v))}
                    className="w-16 h-7 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800 text-center font-bold focus:ring-2 focus:ring-primary-500 focus:border-primary-500 px-1"
                    isInteger={true}
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor={normId}
                    className="text-[10px] font-bold text-slate-500 uppercase tracking-widest leading-none"
                  >
                    Норма
                  </label>
                  <TableInput
                    id={normId}
                    ariaLabel="Норма рабочих дней"
                    value={m.normDays}
                    onChange={(v) => handleMonthChange(monthIndex, 'normDays', clampDays(v))}
                    className="w-16 h-7 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800 text-center font-bold focus:ring-2 focus:ring-primary-500 focus:border-primary-500 px-1"
                    isInteger={true}
                  />
                </div>
              </div>
            </Popover.Panel>
          </Transition>
        </>
      )}
    </Popover>
  );
};
