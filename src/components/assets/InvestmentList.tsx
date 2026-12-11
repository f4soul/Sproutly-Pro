import { logger } from '../../lib/logger';
import React, { useState, useMemo, useCallback } from "react";
import { Plus, Edit3, Trash2, ChartNoAxesCombined } from "lucide-react";
import { AnimatePresence } from "motion/react";
import { InvestmentAsset } from "../../types";
import { deleteSyncedAsset } from "../../config/db";
import { InvestmentForm, getBrokerLogoUrl } from "./InvestmentForm";
import { cn, formatCurrency, getPlural } from "../../lib/utils";
import { PrivacyBlur } from "../ui/PrivacyBlur";
import {
  getExchangeRates,
  getCachedExchangeRates,
  convertToRub,
  isFallbackRateUsed,
  CurrencyRates,
} from "../../services/currency";
import {
  calculateInvestmentStats,
  getEffectiveInvestmentDeductions,
  groupInvestmentAssets,
  InvestmentGroup as InvestmentGroupData,
} from "../../services/assetsSummary";
import { BankLogo } from "../deposits/BankLogo";
import { AssetStack } from "./stack/AssetStack";
import { ConfirmActionModal } from "../ui/ConfirmActionModal";
import { EmptyState } from "../ui/EmptyState";
import { ListSkeleton } from "../ui/ListSkeleton";
import { RatesStatusBanner } from "./RatesStatusBanner";

const getInvestmentAssetKey = (asset: InvestmentAsset) => String(asset.id);

const getAccountTypeLabel = (asset: InvestmentAsset) =>
  asset.type === "iis"
    ? `ИИС${asset.iisType ? ` тип ${asset.iisType}` : ""}`
    : "Брокерский счёт";

const getAggregateAccountTypeLabel = (items: InvestmentAsset[]) => {
  const sample = items[0];
  if (!sample || sample.type !== "iis") return "Брокерский счёт";
  const distinctTypes = new Set(items.map((item) => item.iisType).filter(Boolean));
  if (distinctTypes.size === 1) {
    return `ИИС тип ${Array.from(distinctTypes)[0]}`;
  }
  return "ИИС";
};

interface InvestmentGroupCardProps {
  groupData: InvestmentGroupData;
  rates: CurrencyRates | null;
  isPrivate: boolean;
  onEdit: (asset: InvestmentAsset) => void;
  onDelete: (asset: InvestmentAsset) => void;
}

const InvestmentGroupCard = React.memo(function InvestmentGroupCard({
  groupData,
  rates,
  isPrivate,
  onEdit,
  onDelete,
}: InvestmentGroupCardProps) {
  const { items: group, aggregate } = groupData;
  const brokerName = group[0]?.name || "";
  const brokerLogoUrl = getBrokerLogoUrl(brokerName);

  const groupIcon = useMemo(
    () => (
      <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-slate-100 dark:bg-white/5 flex items-center justify-center shrink-0 text-invest-500 overflow-hidden">
        {brokerLogoUrl ? (
          <BankLogo logoUrl={brokerLogoUrl} className="w-full h-full object-contain p-1.5 sm:p-2" />
        ) : (
          <ChartNoAxesCombined className="w-6 h-6 sm:w-7 sm:h-7 stroke-[2px]" />
        )}
      </div>
    ),
    [brokerLogoUrl]
  );

  const renderAggregate = useCallback(() => {
    const sampleAsset = group[0];
    const { currency, totalContributed, totalCurrent, totalCurrentRub, totalDeductions, profitPercent } = aggregate;
    const isPositive = profitPercent >= 0;
    const isRub = currency === "RUB";
    const accountTypeLabel = getAggregateAccountTypeLabel(group);

    return (
      <div className="group relative flex flex-col justify-between p-5 rounded-[1.8rem] bg-white dark:bg-slate-950 border border-slate-200/60 dark:border-white/[0.08] shadow-lg transition-[border-color,box-shadow] duration-200 min-h-[160px] h-full overflow-hidden">
        <div className="absolute inset-x-0 bottom-0 h-0.5 bg-gradient-to-r from-invest-500/40 to-transparent opacity-0 pointer-fine:group-hover:opacity-100 transition-opacity pointer-events-none" />

        <div className="absolute top-5 right-4 z-20 flex flex-col items-end gap-1.5">
          <span className="text-[10px] font-black tracking-tight px-2 py-1 rounded-lg shadow-sm uppercase border text-invest-600 dark:text-invest-400 bg-invest-500/10 border-invest-500/20 leading-none inline-flex items-center shrink-0">
            {group.length} {sampleAsset.type === 'iis' ? 'ИИС' : getPlural(group.length, ['счет', 'счета', 'счетов'])}
          </span>
        </div>

        <div className="flex items-start gap-3.5 min-w-0 pr-20 mt-1">
          <div className="w-10 h-10 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700/50 flex items-center justify-center text-invest-500 shrink-0 shadow-sm overflow-hidden p-1">
            {getBrokerLogoUrl(sampleAsset.name) ? (
              <BankLogo logoUrl={getBrokerLogoUrl(sampleAsset.name)} className="w-8 h-8 object-contain" />
            ) : (
              <ChartNoAxesCombined className="w-8 h-8 stroke-[2px]" />
            )}
          </div>

          <div className="flex-1 min-w-0">
            <h4
              className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider leading-none mt-0.5 truncate"
              title={sampleAsset.name}
            >
              {sampleAsset.name}
            </h4>

            <div className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight mt-2 px-0.5 tabular-nums leading-none">
              <PrivacyBlur isPrivate={isPrivate} className="inline-flex items-center leading-none tabular-nums">
                {formatCurrency(totalCurrent, currency)}
              </PrivacyBlur>
            </div>

            {!isRub && (
              <div className="flex items-center gap-1.5 text-xs font-bold leading-none mt-1.5 px-0.5">
                <span className="inline-flex items-center leading-none text-slate-400 dark:text-slate-500">ЦБ:</span>
                <PrivacyBlur
                  isPrivate={isPrivate}
                  className="inline-flex items-center leading-none text-slate-500 dark:text-slate-300 tabular-nums whitespace-nowrap"
                >
                  {formatCurrency(totalCurrentRub, "RUB")}
                </PrivacyBlur>
              </div>
            )}
          </div>
        </div>

        <div className="mt-4 pt-3 border-t border-slate-200/40 dark:border-white/[0.04] flex items-center justify-between relative z-10 gap-3">
          <div className="flex flex-col justify-center gap-1.5 min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap text-xs leading-none">
              <span className="inline-flex items-center font-bold leading-none text-slate-400 dark:text-slate-500">Вложено:</span>
              <PrivacyBlur
                isPrivate={isPrivate}
                className="inline-flex items-center font-black leading-none text-invest-500 dark:text-invest-400 tracking-tight whitespace-nowrap tabular-nums"
              >
                {formatCurrency(totalContributed, currency)}
              </PrivacyBlur>
            </div>
            <div className="flex items-center gap-1.5 flex-wrap text-[10px] font-bold leading-none">
              <span
                className={cn(
                  "inline-flex items-center leading-none whitespace-nowrap",
                  sampleAsset.type === 'iis'
                    ? "text-invest-600/80 dark:text-invest-400/80"
                    : "text-slate-400 dark:text-slate-500"
                )}
              >
                {accountTypeLabel}
              </span>
              {totalDeductions > 0 && (
                <>
                  <span className="w-1 h-1 rounded-full bg-slate-300 dark:bg-slate-600 mx-0.5 shrink-0" />
                  <span className="inline-flex items-center leading-none text-slate-400 dark:text-slate-500">Вычеты:</span>
                  <PrivacyBlur
                    isPrivate={isPrivate}
                    className="inline-flex items-center leading-none text-slate-500 dark:text-slate-300 tabular-nums whitespace-nowrap"
                  >
                    {formatCurrency(totalDeductions, currency)}
                  </PrivacyBlur>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center shrink-0">
            <span className={cn(
              "text-[10px] font-black tracking-tight px-2 py-1 rounded-lg shadow-sm tabular-nums border leading-none inline-flex items-center shrink-0",
              isPositive
                ? "text-invest-600 dark:text-invest-400 bg-invest-500/10 border-invest-500/20"
                : "text-rose-500 bg-rose-500/10 border-rose-500/20"
            )}>
              {isPositive ? "+" : ""}{profitPercent.toFixed(2)}%
            </span>
          </div>
        </div>
      </div>
    );
  }, [aggregate, group, isPrivate]);

  const renderItem = useCallback((asset: InvestmentAsset) => {
    const currency = (asset.currency || "RUB").toUpperCase();
    const isRub = currency === "RUB";
    const currentRub = convertToRub(asset.currentValue, currency, rates);
    const profitValue = asset.currentValue - asset.amount;
    const profitPercent = asset.amount > 0 ? (profitValue / asset.amount) * 100 : 0;
    const isPositive = profitPercent >= 0;
    const effectiveDeductions = getEffectiveInvestmentDeductions(asset);
    const accountTypeLabel = getAccountTypeLabel(asset);

    return (
      <div className={cn(
        "group relative flex flex-col justify-between p-5 rounded-[1.8rem] border border-slate-200/50 dark:border-white/[0.05] pointer-fine:hover:border-invest-500/30 dark:pointer-fine:hover:border-invest-500/20 shadow-sm pointer-fine:hover:shadow-md transition-[border-color,box-shadow] duration-200 min-h-[160px] h-full overflow-hidden",
        group.length === 1
          ? "bg-white/80 dark:bg-slate-950/60"
          : "bg-slate-50/60 dark:bg-slate-950/40"
      )}>
        <div className="absolute inset-x-0 bottom-0 h-0.5 bg-gradient-to-r from-invest-500/40 to-transparent opacity-0 pointer-fine:group-hover:opacity-100 transition-opacity pointer-events-none" />

        <div className="absolute top-5 right-4 z-20 flex items-center">
          <span className={cn(
            "text-[10px] font-black tracking-tight px-2 py-1 rounded-lg shadow-sm tabular-nums border leading-none inline-flex items-center shrink-0",
            isPositive
              ? "text-invest-600 dark:text-invest-400 bg-invest-500/10 border-invest-500/20"
              : "text-rose-500 bg-rose-500/10 border-rose-500/20"
          )}>
            {isPositive ? "+" : ""}{profitPercent.toFixed(2)}%
          </span>
        </div>

        <div className="flex items-start gap-3.5 min-w-0 pr-16 mt-1">
          <div className="w-10 h-10 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700/50 flex items-center justify-center text-invest-500 shrink-0 shadow-sm overflow-hidden p-1">
            {getBrokerLogoUrl(asset.name) ? (
              <BankLogo logoUrl={getBrokerLogoUrl(asset.name)} className="w-8 h-8 object-contain" />
            ) : (
              <ChartNoAxesCombined className="w-8 h-8 stroke-[2px]" />
            )}
          </div>

          <div className="flex-1 min-w-0">
            <h4
              className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider leading-none mt-0.5 truncate"
              title={asset.name}
            >
              {asset.name}
            </h4>

            <div className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight mt-2 px-0.5 tabular-nums leading-none">
              <PrivacyBlur isPrivate={isPrivate} className="inline-flex items-center leading-none tabular-nums">
                {formatCurrency(asset.currentValue, currency)}
              </PrivacyBlur>
            </div>

            {!isRub && (
              <div className="flex items-center gap-1.5 text-xs font-bold leading-none mt-1.5 px-0.5">
                <span className="inline-flex items-center leading-none text-slate-400 dark:text-slate-500">ЦБ:</span>
                <PrivacyBlur
                  isPrivate={isPrivate}
                  className="inline-flex items-center leading-none text-slate-500 dark:text-slate-300 tabular-nums whitespace-nowrap"
                >
                  {formatCurrency(currentRub, "RUB")}
                </PrivacyBlur>
              </div>
            )}

            {asset.comment && (
              <p className="text-[10px] text-slate-400 dark:text-slate-500 truncate italic mt-1.5 px-0.5 font-normal w-full" title={asset.comment}>
                {asset.comment}
              </p>
            )}
          </div>
        </div>

        <div className="mt-4 pt-3 border-t border-slate-200/40 dark:border-white/[0.04] flex items-center justify-between relative z-10 gap-3">
          <div className="flex flex-col justify-center gap-1.5 min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap text-xs leading-none">
              <span className="inline-flex items-center font-bold leading-none text-slate-400 dark:text-slate-500">Вложено:</span>
              <PrivacyBlur
                isPrivate={isPrivate}
                className="inline-flex items-center font-black leading-none text-invest-500 dark:text-invest-400 tracking-tight whitespace-nowrap tabular-nums"
              >
                {formatCurrency(asset.amount, currency)}
              </PrivacyBlur>
            </div>
            <div className="flex items-center gap-1.5 flex-wrap text-[10px] font-bold leading-none">
              <span
                className={cn(
                  "inline-flex items-center leading-none whitespace-nowrap",
                  asset.type === 'iis'
                    ? "text-invest-600/80 dark:text-invest-400/80"
                    : "text-slate-400 dark:text-slate-500"
                )}
              >
                {accountTypeLabel}
              </span>
              {effectiveDeductions > 0 && (
                <>
                  <span className="w-1 h-1 rounded-full bg-slate-300 dark:bg-slate-600 mx-0.5 shrink-0" />
                  <span className="inline-flex items-center leading-none text-slate-400 dark:text-slate-500">Вычеты:</span>
                  <PrivacyBlur
                    isPrivate={isPrivate}
                    className="inline-flex items-center leading-none text-slate-500 dark:text-slate-300 tabular-nums whitespace-nowrap"
                  >
                    {formatCurrency(effectiveDeductions, currency)}
                  </PrivacyBlur>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-0.5 opacity-70 hover:opacity-100 pointer-fine:xl:opacity-0 pointer-fine:xl:group-hover:opacity-100 pointer-fine:xl:group-focus-within:opacity-100 pointer-fine:xl:hover:!opacity-100 transition-opacity duration-200 pr-1.5 shrink-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                e.preventDefault();
                onEdit(asset);
              }}
              className="relative p-1.5 text-slate-400 hover:text-invest-500 dark:hover:text-invest-400 hover:bg-invest-500/10 rounded-xl transition-all cursor-pointer active:scale-95 after:content-[''] after:absolute after:-inset-y-2.5 after:-left-2.5 after:right-0"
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
      accentClassName="bg-invest-500"
      items={group}
      groupTitle={brokerName}
      groupSubtitle={`${group.length} ${group[0]?.type === 'iis' ? 'ИИС' : getPlural(group.length, ['счет', 'счета', 'счетов'])}${aggregate.currency !== 'RUB' ? ` • ${aggregate.currency}` : ''}`}
      groupIcon={groupIcon}
      getItemKey={getInvestmentAssetKey}
      renderAggregate={renderAggregate}
      renderItem={renderItem}
    />
  );
});

interface InvestmentListProps {
  investmentAssets: InvestmentAsset[];
  isPrivate?: boolean;
  isLoading?: boolean;
}

export function InvestmentList({ investmentAssets, isPrivate = false, isLoading = false }: InvestmentListProps) {
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingAsset, setEditingAsset] = useState<InvestmentAsset | undefined>();
  const [deletingAsset, setDeletingAsset] = useState<InvestmentAsset | undefined>();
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
    return investmentAssets ? investmentAssets.filter((a) => !a.isArchived) : [];
  }, [investmentAssets]);

  const usesFallbackRate = useMemo(() => {
    return activeAssets.some((a) => isFallbackRateUsed(a.currency || "RUB", rates));
  }, [activeAssets, rates]);

  const stats = useMemo(() => {
    return calculateInvestmentStats(activeAssets, rates);
  }, [activeAssets, rates]);

  const groupedAssets = useMemo(() => {
    return groupInvestmentAssets(activeAssets, rates);
  }, [activeAssets, rates]);

  const handleEdit = useCallback((asset: InvestmentAsset) => {
    setEditingAsset(asset);
    setIsFormOpen(true);
  }, []);

  const handleDelete = useCallback((asset: InvestmentAsset) => {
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
      await deleteSyncedAsset("investmentAssets", deletingAsset.id);
    } catch (err) {
      logger.error("Failed to delete investment asset", err);
    } finally {
      setDeletingAsset(undefined);
    }
  };

  return (
    <div className="w-full">
      {/* Header Stats */}
      <div className="relative mb-8">
        <div className="relative overflow-hidden bg-gradient-to-tr from-white/95 to-white dark:from-slate-900/95 dark:to-slate-950 rounded-[2rem] p-6 lg:p-8 border border-white/20 dark:border-[rgba(255,255,255,0.05)] shadow-[0_12px_40px_rgba(0,0,0,0.04)] z-10">
          <div className="absolute top-1/2 right-1/4 w-72 h-72 bg-invest-500/15 dark:bg-invest-500/5 blur-3xl rounded-full pointer-events-none transform-gpu" />
          <div className="absolute -bottom-10 -left-10 w-48 h-48 bg-primary-500/10 dark:bg-primary-500/5 blur-2xl rounded-full pointer-events-none transform-gpu" />

          <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="space-y-5 lg:w-[60%]">
              <div>
                <h2 className="text-[10px] font-black uppercase tracking-widest text-slate-600 dark:text-invest-400 mb-2 flex items-center gap-2">
                  <ChartNoAxesCombined className="w-3.5 h-3.5 text-invest-500 shadow-sm shrink-0 stroke-[2.5px]" />
                  Биржевые активы
                </h2>
                <div className="text-3xl sm:text-4xl lg:text-[2.5rem] font-black uppercase tracking-tight text-slate-900 dark:text-invest-100 leading-none flex items-baseline gap-2 drop-shadow-sm dark:drop-shadow-[0_0_15px_rgba(6,182,212,0.3)]">
                  <span className="tabular-nums"><PrivacyBlur isPrivate={isPrivate}>{formatCurrency(stats.totalCurrent)}</PrivacyBlur></span>
                </div>
              </div>

              {activeAssets.length > 0 && (
                <div className="flex flex-wrap gap-4 pt-1">
                  <div className="flex items-center gap-2 px-3 py-1.5 bg-white/80 dark:bg-slate-800/80 border border-slate-200/80 dark:border-invest-500/20 rounded-xl">
                    <span className="text-[10px] font-black uppercase text-slate-500 dark:text-slate-400 tracking-wider">Доходность:</span>
                    <span className={cn("text-xs font-bold tabular-nums tracking-tight", stats.profit >= 0 ? "text-invest-500" : "text-rose-500")}>
                      <PrivacyBlur isPrivate={isPrivate} className="inline-flex items-center leading-none tabular-nums">
                        {stats.profit > 0 ? "+" : ""}{formatCurrency(stats.profit)}
                      </PrivacyBlur>
                    </span>
                    <span className={cn("text-[10px] font-bold tabular-nums px-1.5 py-0.5 rounded-md", stats.profit >= 0 ? "bg-invest-50 text-invest-600 dark:bg-invest-500/10 dark:text-invest-400" : "bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-400")}>
                      {stats.profit > 0 ? "+" : ""}{stats.profitPercent.toFixed(2)}%
                    </span>
                  </div>
                  {stats.totalDeductions > 0 && (
                    <div className="flex items-center gap-2 px-3 py-1.5 bg-white/80 dark:bg-slate-800/80 border border-slate-200/80 dark:border-invest-500/20 rounded-xl">
                      <span className="text-[10px] font-black uppercase text-slate-500 dark:text-slate-400 tracking-wider">Вычеты НДФЛ:</span>
                      <span className="text-xs font-bold tabular-nums text-slate-900 dark:text-white tracking-tight">
                        <PrivacyBlur isPrivate={isPrivate}>
                          <span className="tabular-nums">{formatCurrency(stats.totalDeductions)}</span>
                        </PrivacyBlur>
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="flex flex-col items-start lg:items-end justify-center lg:justify-between h-full gap-5 lg:w-[40%]">
              <button
                type="button"
                onClick={handleOpenAddForm}
                className="flex items-center justify-center gap-2 px-6 py-3.5 bg-invest-500 hover:bg-invest-600 text-white rounded-2xl font-black uppercase tracking-widest text-[10px] sm:text-xs transition-all shadow-[0_4px_16px_rgba(6,182,212,0.35)] hover:shadow-[0_4px_24px_rgba(6,182,212,0.5)] active:scale-95 group shrink-0 lg:ml-auto w-full sm:w-auto"
              >
                <Plus className="w-4 h-4 stroke-[3px] group-hover:rotate-90 transition-transform shrink-0" />
                Добавить счет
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
          accent="invest"
          message="Не удалось загрузить актуальные курсы ЦБ РФ — валютные счета пересчитаны ориентировочно."
          onRetry={handleRetryRates}
          isRetrying={isRefreshingRates}
        />
      )}

      {isLoading && activeAssets.length === 0 ? (
        <ListSkeleton rows={3} />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 2xl:grid-cols-3 gap-2 lg:gap-6 md:gap-3 sm:gap-2 items-stretch">
          {groupedAssets.map((groupData) => (
            <InvestmentGroupCard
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
                accent="invest"
                icon={<ChartNoAxesCombined className="w-5 h-5 stroke-[2px]" />}
                title="Счета не добавлены"
                description="Запишите свои брокерские счета и ИИС для учета полной картины капитала."
                action={
                  <button
                    type="button"
                    onClick={handleOpenAddForm}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-invest-500/10 hover:bg-invest-500/15 border border-invest-500/25 text-invest-600 dark:text-invest-400 text-[10px] font-black uppercase tracking-widest transition-all active:scale-95 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 stroke-[2.5px]" />
                    Добавить счет
                  </button>
                }
              />
            </div>
          )}
        </div>
      )}

      <AnimatePresence>
        {isFormOpen && (
          <InvestmentForm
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
            title="Удалить счет?"
            message={
              <>
                Вы уверены, что хотите навсегда удалить счет «<strong className="text-slate-950 dark:text-white">{deletingAsset.name}</strong>»? Это действие нельзя отменить.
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
