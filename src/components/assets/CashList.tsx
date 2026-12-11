import { logger } from '../../lib/logger';
import React, { useState, useMemo, useCallback } from "react";
import { Plus, Edit3, Trash2, Lock, Vault } from "lucide-react";
import { AnimatePresence } from "motion/react";
import { CashAsset } from "../../types";
import { deleteSyncedAsset } from "../../config/db";
import { CashForm } from "./CashForm";
import { cn, formatCurrency, getPlural, parseISOLocalDate } from "../../lib/utils";
import { PrivacyBlur } from "../ui/PrivacyBlur";
import {
  getExchangeRates,
  getCachedExchangeRates,
  convertToRub,
  isFallbackRateUsed,
  CurrencyRates,
} from "../../services/currency";
import {
  calculateCashCurrencyBreakdown,
  calculateCashFxStats,
  calculateCashTotalRub,
  getValuteRate,
  groupCashAssets,
  CashGroup as CashGroupData,
} from "../../services/assetsSummary";
import { AssetStack } from "./stack/AssetStack";
import { ConfirmActionModal } from "../ui/ConfirmActionModal";
import { EmptyState } from "../ui/EmptyState";
import { ListSkeleton } from "../ui/ListSkeleton";
import { RatesStatusBanner } from "./RatesStatusBanner";

interface CashListProps {
  cashAssets: CashAsset[];
  isPrivate?: boolean;
  isLoading?: boolean;
}

const getCashAssetKey = (asset: CashAsset) => String(asset.id);

interface CashGroupCardProps {
  groupData: CashGroupData;
  rates: CurrencyRates | null;
  isPrivate: boolean;
  onEdit: (asset: CashAsset) => void;
  onDelete: (asset: CashAsset) => void;
}

const CashGroupCard = React.memo(function CashGroupCard({
  groupData,
  rates,
  isPrivate,
  onEdit,
  onDelete,
}: CashGroupCardProps) {
  const { key: groupKey, items: group, aggregate } = groupData;

  const groupIcon = useMemo(
    () => (
      <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-slate-100 dark:bg-white/5 flex items-center justify-center shrink-0 text-cash-500">
        <Vault className="w-6 h-6 sm:w-7 sm:h-7 stroke-[2px]" />
      </div>
    ),
    []
  );

  const renderAggregate = useCallback(() => {
    const { totalAmount, totalConvertedRub, totalContributedRub, currentRate, hasDynamics, profitPercent } = aggregate;
    const isPositive = profitPercent >= 0;
    const isRub = groupKey === "RUB";

    return (
      <div className="group relative flex flex-col justify-between p-5 rounded-[1.8rem] bg-white dark:bg-slate-950 border border-slate-200/60 dark:border-white/[0.08] shadow-lg transition-[border-color,box-shadow] duration-200 min-h-[160px] h-full overflow-hidden">
        <div className="absolute inset-x-0 bottom-0 h-0.5 bg-gradient-to-r from-cash-500/40 to-transparent opacity-0 pointer-fine:group-hover:opacity-100 transition-opacity pointer-events-none" />

        <div className="absolute top-5 right-4 z-20 flex flex-col items-end gap-1.5">
          <span className="text-[10px] font-black tracking-tight px-2 py-1 rounded-lg shadow-sm uppercase border text-cash-500 dark:text-cash-400 bg-cash-500/10 border-cash-500/20 leading-none inline-flex items-center">
            {group.length} {getPlural(group.length, ['счет', 'счета', 'счетов'])}
          </span>
        </div>

        <div className="flex items-start gap-3.5 min-w-0 pr-24 mt-1">
          <div className="w-10 h-10 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700/50 flex items-center justify-center text-cash-500 shrink-0 shadow-sm overflow-hidden p-1">
            <Vault className="w-8 h-8 stroke-[2px]" />
          </div>

          <div className="flex-1 min-w-0">
            <h4 className="flex items-center text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest leading-none mt-0.5">
              <span className="inline-flex items-center leading-none">Наличные {groupKey}</span>
            </h4>

            <div className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight mt-2 px-0.5 tabular-nums leading-none">
              <PrivacyBlur isPrivate={isPrivate} className="inline-flex items-center leading-none tabular-nums">
                {formatCurrency(totalAmount, groupKey)}
              </PrivacyBlur>
            </div>

            {!isRub && (
              <div className="flex items-center gap-1.5 text-xs font-bold leading-none mt-1.5 px-0.5">
                <span className="inline-flex items-center leading-none text-slate-400 dark:text-slate-500">ЦБ:</span>
                <PrivacyBlur
                  isPrivate={isPrivate}
                  className="inline-flex items-center leading-none text-slate-500 dark:text-slate-300 tabular-nums whitespace-nowrap"
                >
                  {formatCurrency(totalConvertedRub, "RUB")}
                </PrivacyBlur>
              </div>
            )}
          </div>
        </div>

        <div className="mt-4 pt-3 border-t border-slate-200/40 dark:border-white/[0.04] flex items-center justify-between relative z-10 gap-3">
          <div className="flex flex-col justify-center gap-1.5 min-w-0">
            {isRub ? (
              <>
                <div className="flex items-center gap-1.5 flex-wrap text-xs leading-none">
                  <span className="inline-flex items-center font-bold leading-none text-slate-400 dark:text-slate-500">Номинал:</span>
                  <PrivacyBlur
                    isPrivate={isPrivate}
                    className="inline-flex items-center font-black leading-none text-cash-500 dark:text-cash-400 tracking-tight whitespace-nowrap tabular-nums"
                  >
                    {formatCurrency(totalAmount, "RUB")}
                  </PrivacyBlur>
                </div>
                <div className="flex items-center gap-1.5 text-[10px] font-bold leading-none text-slate-400 dark:text-slate-500">
                  <span className="inline-flex items-center leading-none">Базовая валюта учета</span>
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center gap-1.5 flex-wrap text-xs leading-none">
                  <span className="inline-flex items-center font-bold leading-none text-slate-400 dark:text-slate-500">Вложено:</span>
                  <PrivacyBlur
                    isPrivate={isPrivate}
                    className="inline-flex items-center font-black leading-none text-cash-500 dark:text-cash-400 tracking-tight whitespace-nowrap tabular-nums"
                  >
                    {formatCurrency(totalContributedRub, "RUB")}
                  </PrivacyBlur>
                </div>

                {currentRate > 0 && (
                  <div className="flex items-center gap-1.5 flex-wrap text-[10px] font-bold leading-none">
                    <span className="inline-flex items-center leading-none text-slate-400 dark:text-slate-500">Курс ЦБ:</span>
                    <span className="inline-flex items-center leading-none text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                      {currentRate.toFixed(2)} ₽
                    </span>
                  </div>
                )}
              </>
            )}
          </div>

          {!isRub && hasDynamics && profitPercent !== 0 && (
            <div className="flex items-center shrink-0">
              <span className={cn(
                "text-[10px] font-black tracking-tight px-2 py-1 rounded-lg shadow-sm tabular-nums border leading-none inline-flex items-center",
                isPositive
                  ? "text-cash-500 dark:text-cash-400 bg-cash-500/10 border-cash-500/20"
                  : "text-rose-500 bg-rose-500/10 border-rose-500/20"
              )}>
                {isPositive ? "+" : ""}{profitPercent.toFixed(2)}%
              </span>
            </div>
          )}
        </div>
      </div>
    );
  }, [aggregate, group.length, groupKey, isPrivate]);

  const renderItem = useCallback((asset: CashAsset) => {
    const isRub = asset.currency === "RUB";
    const convertedRub = convertToRub(asset.amount, asset.currency, rates);

    let percentageChange = 0;
    let hasDynamics = false;
    let isPositive = true;
    const currentRate = !isRub ? getValuteRate(asset.currency, rates) : 0;
    if (!isRub && currentRate > 0 && asset.exchangeRateOnOpen && asset.exchangeRateOnOpen > 0) {
      percentageChange = ((currentRate - asset.exchangeRateOnOpen) / asset.exchangeRateOnOpen) * 100;
      hasDynamics = true;
      isPositive = percentageChange >= 0;
    }

    const parsedPurchaseDate = !isRub ? parseISOLocalDate(asset.purchaseDate) : null;
    const formattedPurchaseDate = parsedPurchaseDate
      ? `${String(parsedPurchaseDate.getDate()).padStart(2, "0")}.${String(parsedPurchaseDate.getMonth() + 1).padStart(2, "0")}.${parsedPurchaseDate.getFullYear()}`
      : null;

    const hasPurchaseRate = !isRub && Boolean(asset.exchangeRateOnOpen && asset.exchangeRateOnOpen > 0);
    const contributedRub = hasPurchaseRate ? asset.amount * asset.exchangeRateOnOpen! : convertedRub;
    const showCbrRate = group.length === 1 && !isRub && currentRate > 0;

    return (
      <div className={cn(
        "group relative flex flex-col justify-between p-5 rounded-[1.8rem] border border-slate-200/50 dark:border-white/[0.05] pointer-fine:hover:border-cash-500/30 dark:pointer-fine:hover:border-cash-500/20 shadow-sm pointer-fine:hover:shadow-md transition-[border-color,box-shadow] duration-200 min-h-[160px] h-full overflow-hidden",
        group.length === 1
          ? "bg-white/80 dark:bg-slate-950/60"
          : "bg-slate-50/60 dark:bg-slate-950/40"
      )}>
        <div className="absolute inset-x-0 bottom-0 h-0.5 bg-gradient-to-r from-cash-500/40 to-transparent opacity-0 pointer-fine:group-hover:opacity-100 transition-opacity pointer-events-none" />

        {!isRub && hasDynamics && percentageChange !== 0 && (
          <div className="absolute top-5 right-4 z-20 flex items-center">
            <span className={cn(
              "text-[10px] font-black tracking-tight px-2 py-1 rounded-lg shadow-sm tabular-nums border leading-none inline-flex items-center",
              isPositive
                ? "text-cash-500 dark:text-cash-400 bg-cash-500/10 border-cash-500/20"
                : "text-rose-500 bg-rose-500/10 border-rose-500/20"
            )}>
              {isPositive ? "+" : ""}{percentageChange.toFixed(2)}%
            </span>
          </div>
        )}

        <div className="flex items-start gap-3.5 min-w-0 pr-16 mt-1">
          <div className="w-10 h-10 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700/50 flex items-center justify-center text-cash-500 shrink-0 shadow-sm overflow-hidden p-1">
            <Vault className="w-8 h-8 stroke-[2px]" />
          </div>

          <div className="flex-1 min-w-0">
            <h4 className="flex items-center flex-wrap gap-x-2 gap-y-1 text-xs font-bold leading-none mt-0.5">
              <span className="inline-flex items-center text-slate-500 dark:text-slate-400 uppercase tracking-widest -mr-[0.1em] leading-none">
                {asset.name.trim()}
              </span>
              {formattedPurchaseDate && (
                <>
                  <span className="w-1 h-1 rounded-full bg-slate-400 dark:bg-slate-600 shrink-0" />
                  <span className="inline-flex items-center text-slate-400 dark:text-slate-500 tabular-nums tracking-normal leading-none">
                    {formattedPurchaseDate}
                  </span>
                </>
              )}
            </h4>

            <div className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight mt-2 px-0.5 tabular-nums leading-none">
              <PrivacyBlur isPrivate={isPrivate} className="inline-flex items-center leading-none tabular-nums">
                {formatCurrency(asset.amount, asset.currency)}
              </PrivacyBlur>
            </div>

            {!isRub && (
              <div className="flex items-center gap-1.5 text-xs font-bold leading-none mt-1.5 px-0.5">
                <span className="inline-flex items-center leading-none text-slate-400 dark:text-slate-500">ЦБ:</span>
                <PrivacyBlur
                  isPrivate={isPrivate}
                  className="inline-flex items-center leading-none text-slate-500 dark:text-slate-300 tabular-nums whitespace-nowrap"
                >
                  {formatCurrency(convertedRub, "RUB")}
                </PrivacyBlur>
              </div>
            )}

            {asset.comment && (
              <p className="text-[10px] text-slate-400 dark:text-slate-500 truncate italic mt-1 font-normal w-full" title={asset.comment}>
                {asset.comment}
              </p>
            )}
          </div>
        </div>

        <div className="mt-4 pt-3 border-t border-slate-200/40 dark:border-white/[0.04] flex items-center justify-between relative z-10 gap-3">
          <div className="flex flex-col justify-center gap-1.5 min-w-0">
            {isRub ? (
              <>
                <div className="flex items-center gap-1.5 flex-wrap text-xs leading-none">
                  <span className="inline-flex items-center font-bold leading-none text-slate-400 dark:text-slate-500">Номинал:</span>
                  <PrivacyBlur
                    isPrivate={isPrivate}
                    className="inline-flex items-center font-black leading-none text-cash-500 dark:text-cash-400 tracking-tight whitespace-nowrap tabular-nums"
                  >
                    {formatCurrency(asset.amount, "RUB")}
                  </PrivacyBlur>
                </div>
                <div className="flex items-center gap-1.5 text-[10px] font-bold leading-none text-slate-400 dark:text-slate-500">
                  <span className="inline-flex items-center leading-none">Базовая валюта учета</span>
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center gap-1.5 flex-wrap text-xs leading-none">
                  <span className="inline-flex items-center font-bold leading-none text-slate-400 dark:text-slate-500">Вложено:</span>
                  <PrivacyBlur
                    isPrivate={isPrivate}
                    className="inline-flex items-center font-black leading-none text-cash-500 dark:text-cash-400 tracking-tight whitespace-nowrap tabular-nums"
                  >
                    {formatCurrency(contributedRub, "RUB")}
                  </PrivacyBlur>
                </div>

                {(hasPurchaseRate || showCbrRate) && (
                  <div className="flex items-center gap-1.5 flex-wrap text-[10px] font-bold leading-none">
                    {hasPurchaseRate && showCbrRate ? (
                      <>
                        <span className="inline-flex items-center leading-none text-slate-400 dark:text-slate-500">Покупка:</span>
                        <span className="inline-flex items-center leading-none text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                          {asset.exchangeRateOnOpen!.toFixed(2)} ₽
                        </span>
                        <span className="w-1 h-1 rounded-full bg-slate-300 dark:bg-slate-600 mx-0.5 shrink-0" />
                        <span className="inline-flex items-center leading-none text-slate-400 dark:text-slate-500">ЦБ:</span>
                        <span className="inline-flex items-center leading-none text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                          {currentRate.toFixed(2)} ₽
                        </span>
                      </>
                    ) : hasPurchaseRate ? (
                      <>
                        <span className="inline-flex items-center leading-none text-slate-400 dark:text-slate-500">Курс покупки:</span>
                        <span className="inline-flex items-center leading-none text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                          {asset.exchangeRateOnOpen!.toFixed(2)} ₽
                        </span>
                      </>
                    ) : (
                      <>
                        <span className="inline-flex items-center leading-none text-slate-400 dark:text-slate-500">Курс ЦБ:</span>
                        <span className="inline-flex items-center leading-none text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                          {currentRate.toFixed(2)} ₽
                        </span>
                      </>
                    )}
                  </div>
                )}
              </>
            )}
          </div>

          <div className="flex items-center gap-0.5 opacity-70 hover:opacity-100 pointer-fine:xl:opacity-0 pointer-fine:xl:group-hover:opacity-100 pointer-fine:xl:group-focus-within:opacity-100 pointer-fine:xl:hover:!opacity-100 transition-opacity duration-200 pr-1.5 shrink-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                e.preventDefault();
                onEdit(asset);
              }}
              className="relative p-1.5 text-slate-400 hover:text-cash-500 dark:hover:text-cash-400 hover:bg-cash-500/10 rounded-xl transition-all cursor-pointer active:scale-95 after:content-[''] after:absolute after:-inset-y-2.5 after:-left-2.5 after:right-0"
              title="Редактировать"
              aria-label="Редактировать"
            >
              <Edit3 size={13.5} className="stroke-[2.5px]" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                e.preventDefault();
                onDelete(asset);
              }}
              className="relative p-1.5 text-slate-400 hover:text-rose-500 dark:hover:text-rose-400 hover:bg-rose-500/10 rounded-xl transition-all cursor-pointer active:scale-95 after:content-[''] after:absolute after:-inset-y-2.5 after:left-0 after:-right-2.5"
              title="Удалить"
              aria-label="Удалить"
            >
              <Trash2 size={13.5} className="stroke-[2.5px]" />
            </button>
          </div>
        </div>
      </div>
    );
  }, [group.length, isPrivate, onDelete, onEdit, rates]);

  return (
    <AssetStack
      accentClassName="bg-cash-500"
      items={group}
      groupTitle={groupKey}
      groupSubtitle={`${group.length} ${getPlural(group.length, ['счет', 'счета', 'счетов'])}`}
      groupIcon={groupIcon}
      getItemKey={getCashAssetKey}
      renderAggregate={renderAggregate}
      renderItem={renderItem}
    />
  );
});

export function CashList({ cashAssets, isPrivate = false, isLoading = false }: CashListProps) {
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingAsset, setEditingAsset] = useState<CashAsset | undefined>();
  const [deletingAsset, setDeletingAsset] = useState<CashAsset | undefined>();
  const [rates, setRates] = useState<CurrencyRates | null>(() => getCachedExchangeRates());
  const [ratesSettled, setRatesSettled] = useState(false);
  const [isRefreshingRates, setIsRefreshingRates] = useState(false);

  const loadRates = useCallback(async (forceRefresh = false) => {
    if (forceRefresh) setIsRefreshingRates(true);
    try {
      const nextRates = await getExchangeRates({ forceRefresh });
      if (nextRates) {
        setRates((prev) => (prev === nextRates ? prev : nextRates));
      }
    } finally {
      setRatesSettled(true);
      setIsRefreshingRates(false);
    }
  }, []);

  React.useEffect(() => {
    loadRates(false);
  }, [loadRates]);

  const activeAssets = useMemo(() => {
    return cashAssets.filter((a) => !a.isArchived);
  }, [cashAssets]);

  const usesFallbackRate = useMemo(() => {
    return activeAssets.some((a) => isFallbackRateUsed(a.currency, rates));
  }, [activeAssets, rates]);

  const totalInRub = useMemo(() => {
    return calculateCashTotalRub(activeAssets, rates);
  }, [activeAssets, rates]);

  const groupedAssets = useMemo(() => {
    return groupCashAssets(activeAssets, rates);
  }, [activeAssets, rates]);

  const currencyBreakdown = useMemo(() => {
    return calculateCashCurrencyBreakdown(activeAssets);
  }, [activeAssets]);

  const fxStats = useMemo(() => {
    return calculateCashFxStats(activeAssets, rates);
  }, [activeAssets, rates]);

  const handleEdit = useCallback((asset: CashAsset) => {
    setEditingAsset(asset);
    setIsFormOpen(true);
  }, []);

  const handleDelete = useCallback((asset: CashAsset) => {
    setDeletingAsset(asset);
  }, []);

  const handleOpenAddForm = useCallback(() => {
    setEditingAsset(undefined);
    setIsFormOpen(true);
  }, []);

  const handleRetryRates = useCallback(() => {
    loadRates(true);
  }, [loadRates]);

  const confirmDelete = async () => {
    if (!deletingAsset || deletingAsset.id === undefined || deletingAsset.id === null) return;
    try {
      await deleteSyncedAsset("cashAssets", deletingAsset.id);
    } catch (err) {
      logger.error("Failed to delete cash asset", err);
    } finally {
      setDeletingAsset(undefined);
    }
  };

  return (
    <div className="w-full">
      {/* Header Stats / Safe Overview Card Wrapper */}
      <div className="relative mb-8">
        <div className="relative overflow-hidden bg-gradient-to-tr from-white/95 to-white dark:from-slate-900/95 dark:to-slate-950 rounded-[2rem] p-6 lg:p-8 border border-white/20 dark:border-[rgba(255,255,255,0.05)] shadow-[0_12px_40px_rgba(0,0,0,0.04)] z-10">
          <div className="absolute top-1/2 right-1/4 w-72 h-72 bg-cash-500/15 dark:bg-cash-500/5 blur-3xl rounded-full pointer-events-none transform-gpu" />
          <div className="absolute -bottom-10 -left-10 w-48 h-48 bg-primary-500/10 dark:bg-primary-500/5 blur-2xl rounded-full pointer-events-none transform-gpu" />

          <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="space-y-4 lg:w-[60%]">
              <div>
                <h2 className="text-[10px] font-black uppercase tracking-widest text-slate-600 dark:text-cash-400 mb-2 flex items-center gap-2">
                  <Lock className="w-3.5 h-3.5 text-cash-500 shadow-sm shrink-0 stroke-[2.5px]" />
                  Всего средств
                </h2>
                <div className="text-3xl sm:text-4xl lg:text-[2.5rem] font-black uppercase tracking-tight text-slate-900 dark:text-cash-100 leading-none flex items-baseline gap-2 drop-shadow-sm dark:drop-shadow-[0_0_15px_rgba(16,185,129,0.3)]">
                  <span className="tabular-nums"><PrivacyBlur isPrivate={isPrivate}>{formatCurrency(totalInRub)}</PrivacyBlur></span>
                </div>
              </div>

              {fxStats.hasDynamics && (
                <div className="flex flex-wrap gap-4 pt-0.5">
                  <div className="flex items-center gap-2 px-3 py-1.5 bg-white/80 dark:bg-slate-800/80 border border-slate-200/80 dark:border-cash-500/20 rounded-xl">
                    <span className="text-[10px] font-black uppercase text-slate-500 dark:text-slate-400 tracking-wider">Курсовая разница:</span>
                    <span className={cn("text-xs font-bold tabular-nums tracking-tight", fxStats.profit >= 0 ? "text-cash-500" : "text-rose-500")}>
                      <PrivacyBlur isPrivate={isPrivate} className="inline-flex items-center leading-none tabular-nums">
                        {fxStats.profit > 0 ? "+" : ""}{formatCurrency(fxStats.profit)}
                      </PrivacyBlur>
                    </span>
                    <span className={cn("text-[10px] font-bold tabular-nums px-1.5 py-0.5 rounded-md", fxStats.profit >= 0 ? "bg-cash-50 text-cash-600 dark:bg-cash-500/10 dark:text-cash-400" : "bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-400")}>
                      {fxStats.profit > 0 ? "+" : ""}{fxStats.profitPercent.toFixed(2)}%
                    </span>
                  </div>
                </div>
              )}

              {currencyBreakdown.length > 0 && (
                <div className="space-y-1.5 pt-0.5">
                  <p className="text-[10px] font-black uppercase text-slate-500 dark:text-cash-500/80 tracking-wider">Содержимое сейфа по валютам:</p>
                  <div className="flex flex-wrap gap-2">
                    {currencyBreakdown.map(([currency, amount]) => (
                      <div
                        key={currency}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white/80 dark:bg-slate-800/80 border border-slate-200/80 dark:border-cash-500/20 rounded-xl text-xs font-bold tabular-nums text-slate-900 dark:text-cash-100 shadow-[0_2px_8px_rgba(0,0,0,0.04)] dark:shadow-[0_2px_12px_rgba(16,185,129,0.1)]"
                      >
                        <span className="w-2 h-2 rounded-full bg-cash-500 shadow-[0_0_8px_rgba(16,185,129,0.6)]" />
                        <PrivacyBlur isPrivate={isPrivate}>
                          {formatCurrency(amount, currency)}
                        </PrivacyBlur>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-col items-start lg:items-end justify-center lg:justify-between h-full gap-5 lg:w-[40%]">
              <button
                type="button"
                onClick={handleOpenAddForm}
                className="flex items-center justify-center gap-2 px-6 py-3.5 bg-cash-500 hover:bg-cash-600 text-white rounded-2xl font-black uppercase tracking-widest text-[10px] sm:text-xs transition-all shadow-[0_4px_16px_rgba(16,185,129,0.35)] hover:shadow-[0_4px_24px_rgba(16,185,129,0.5)] active:scale-95 group shrink-0 lg:ml-auto w-full sm:w-auto"
              >
                <Plus className="w-4 h-4 stroke-[3px] group-hover:rotate-90 transition-transform shrink-0" />
                Добавить в сейф
              </button>

              {rates && (
                <p className="text-[10px] text-slate-500 dark:text-slate-400/80 font-bold uppercase tracking-widest max-w-[280px] lg:text-right leading-relaxed mt-auto">
                  * Иностранные валюты автоматически пересчитаны по курсу ЦБ РФ
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      {ratesSettled && usesFallbackRate && (
        <RatesStatusBanner
          accent="cash"
          message="Не удалось загрузить актуальные курсы ЦБ РФ — используется ориентировочный пересчёт."
          onRetry={handleRetryRates}
          isRetrying={isRefreshingRates}
        />
      )}

      {isLoading && activeAssets.length === 0 ? (
        <ListSkeleton rows={3} />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 2xl:grid-cols-3 gap-2 lg:gap-6 md:gap-3 sm:gap-2 items-stretch">
          {groupedAssets.map((groupData) => (
            <CashGroupCard
              key={groupData.key}
              groupData={groupData}
              rates={rates}
              isPrivate={isPrivate}
              onEdit={handleEdit}
              onDelete={handleDelete}
            />
          ))}
          {activeAssets.length === 0 && (
            <div className="col-span-full py-12 px-6 bg-white/40 dark:bg-slate-950/30 backdrop-blur-md rounded-[2rem] border border-dashed border-slate-200/80 dark:border-white/[0.08]">
              <EmptyState
                accent="cash"
                icon={<Vault className="w-5 h-5 stroke-[2px]" />}
                title="Сейф пуст"
                description="Зафиксируйте валютные или рублевые средства для учета полной картины капитала."
                action={
                  <button
                    type="button"
                    onClick={handleOpenAddForm}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-cash-500/10 hover:bg-cash-500/15 border border-cash-500/25 text-cash-600 dark:text-cash-400 text-[10px] font-black uppercase tracking-widest transition-all active:scale-95 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 stroke-[2.5px]" />
                    Добавить в сейф
                  </button>
                }
              />
            </div>
          )}
        </div>
      )}

      <AnimatePresence>
        {isFormOpen && (
          <CashForm
            onClose={() => {
              setIsFormOpen(false);
              setEditingAsset(undefined);
            }}
            assetToEdit={editingAsset}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {deletingAsset && (
          <ConfirmActionModal
            icon={<Trash2 className="w-6 h-6 text-rose-500 stroke-[1.5px]" />}
            title="Удалить из сейфа?"
            message={
              <>
                Вы уверены, что хотите навсегда удалить «<strong className="text-slate-950 dark:text-white">{deletingAsset.name}</strong>» на сумму{" "}
                <strong className="text-slate-950 dark:text-white">
                  {formatCurrency(deletingAsset.amount, deletingAsset.currency)}
                </strong>{" "}
                из сейфа? Это действие нельзя отменить.
              </>
            }
            onConfirm={confirmDelete}
            onCancel={() => setDeletingAsset(undefined)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
