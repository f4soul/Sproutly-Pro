import { logger } from '../../lib/logger';
import React, { useState, Fragment, useEffect, useRef } from "react";
import { Dialog, Combobox, Transition } from "@headlessui/react";
import { Bitcoin, ChevronDown, X, Calendar as CalendarIcon , Save } from "lucide-react";
import { CryptoAsset } from "../../types";
import { db, emitSyncEvent, syncWithFirebase } from "../../config/db";
import { cn, maskDateInput, toISOLocalDate, parseISOLocalDate } from "../../lib/utils";
import { auth } from "../../config/firebase";
import { motion } from "motion/react";
import { CryptoLogo } from "./CryptoLogo";
import DatePicker, { registerLocale } from "react-datepicker";
import "react-datepicker/dist/react-datepicker.css";
import { ru } from "date-fns/locale/ru";
import { DropdownPortal } from "../ui/DropdownPortal";
import { ClearButton } from "../ui/ClearButton";
import { StepperButton } from "../ui/StepperButton";
import { getCryptoRates, getCachedCryptoRates, getCryptoRate, CryptoRates } from "../../services/crypto";
import { formatCurrency } from "../../lib/taxCalculator";
import { useSafeModalClose } from "../../hooks/useSafeModalClose";
import { useModalScrollLock } from "../../lib/useModalScrollLock";

registerLocale("ru", ru);

const POPULAR_TICKERS = ["USDT", "BTC", "ETH", "TON"];

interface CryptoFormProps {
  onClose: () => void;
  assetToEdit?: CryptoAsset;
}

function extractLegacyCommentRate(comment?: string): { rate?: number; cleanComment: string } {
  if (!comment) return { cleanComment: "" };
  const match = comment.match(/курс\s*покупки\s*[:\-—]?\s*([0-9]+(?:[\s.,][0-9]+)*)/i);
  if (!match) return { cleanComment: comment };
  const rawNum = match[1].replace(/\s+/g, "").replace(",", ".");
  const parsed = Number(rawNum);
  if (isNaN(parsed) || parsed <= 0) return { cleanComment: comment };
  const cleaned = comment
    .replace(match[0], "")
    .replace(/^[\s,;•\-—]+|[\s,;•\-—]+$/g, "")
    .trim();
  return { rate: parsed, cleanComment: cleaned };
}

export function CryptoForm({ onClose, assetToEdit }: CryptoFormProps) {
  const { safeClose, isSubmitting } = useSafeModalClose(onClose);
  const comboboxRef = useRef<HTMLDivElement>(null);
  const modalBodyRef = useRef<HTMLDivElement>(null);
  useModalScrollLock(true, modalBodyRef);

  const initialLegacy = assetToEdit && !assetToEdit.purchaseRate
    ? extractLegacyCommentRate(assetToEdit.comment)
    : null;

  const [formData, setFormData] = useState<Partial<CryptoAsset>>(
    assetToEdit
      ? {
          ...assetToEdit,
          purchaseRate: assetToEdit.purchaseRate ?? initialLegacy?.rate,
          comment: initialLegacy?.rate !== undefined ? initialLegacy.cleanComment : assetToEdit.comment,
        }
      : {
          ticker: "",
          quantity: 0,
          amount: 0,
          purchaseRate: undefined,
          comment: "",
          purchaseDate: new Date().toISOString().split('T')[0],
        },
  );

  const [query, setQuery] = useState("");
  const [rates, setRates] = useState<CryptoRates | null>(() => getCachedCryptoRates());

  useEffect(() => {
    getCryptoRates().then((nextRates) => {
      if (nextRates) {
        setRates((prev) => (prev === nextRates ? prev : nextRates));
      }
    });
  }, []);
  const [quantityStr, setQuantityStr] = useState<string>(
    assetToEdit ? assetToEdit.quantity.toString() : "",
  );
  const [amountStr, setAmountStr] = useState<string>(
    assetToEdit ? assetToEdit.amount.toString() : "",
  );
  const [purchaseRateStr, setPurchaseRateStr] = useState<string>(() => {
    const initialRate = assetToEdit?.purchaseRate ?? initialLegacy?.rate;
    return initialRate !== undefined && initialRate !== null && initialRate > 0
      ? initialRate.toString()
      : "";
  });
  const [isPurchaseDateOpen, setIsPurchaseDateOpen] = useState(false);

  const filteredTickers = query === "" 
    ? POPULAR_TICKERS 
    : POPULAR_TICKERS.filter(b => b.toLowerCase().includes(query.toLowerCase()));

  const handleAmountChange = (val: string, setter: (val: string) => void, field: keyof CryptoAsset) => {
    const formatted = val.replace(",", ".");
    if (/^[0-9]*[.,]?[0-9]*$/.test(formatted) || formatted === "") {
      setter(formatted);
      const parsed = formatted === "" ? 0 : Number(formatted);
      if (!isNaN(parsed)) {
        setFormData((prev) => ({
          ...prev,
          [field]: parsed,
        }));
      }
    }
  };

  const handleStepQuantity = (delta: number) => {
    const current = Number(quantityStr.replace(",", ".")) || 0;
    const step = current < 1 && delta > 0 ? 0.1 : current <= 1 && delta < 0 ? 0.1 : 1;
    const effectiveDelta = delta > 0 ? step : -step;
    const next = Math.max(0, Math.round((current + effectiveDelta) * 10000) / 10000);
    const nextStr = next === 0 ? "0" : String(next);
    setQuantityStr(nextStr);
    setFormData((prev) => ({ ...prev, quantity: next }));
  };

  const handleClearQuantity = () => {
    setQuantityStr("");
    setFormData((prev) => ({ ...prev, quantity: 0 }));
  };

  
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.ticker) {
      alert("Укажите тикер");
      return;
    }

    safeClose(async () => {
      try {
        const dataToSave = {
          ...formData,
          userId: auth.currentUser?.uid || "local",
          updatedAt: Date.now()
        } as CryptoAsset;

        if (assetToEdit && assetToEdit.id) {
          await db.cryptoAssets.put({ ...dataToSave, id: assetToEdit.id });
        } else {
          await db.cryptoAssets.add(dataToSave);
        }
        emitSyncEvent("syncing");
        syncWithFirebase().catch(logger.error);
      } catch (err) {
        logger.error("Error saving crypto asset:", err);
        alert("Ошибка при сохранении");
        throw err;
      }
    });
  };

  return (
    <Dialog as="div" className="fixed inset-0 z-[110] pointer-events-none" open={true} onClose={() => safeClose()} static __demoMode>
      <motion.div 
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2 }}
        className="fixed inset-y-0 right-0 left-0 md:left-68 bg-slate-950/60 dark:bg-slate-950/90 pointer-events-auto cursor-pointer"
        onClick={() => safeClose()}
        aria-hidden="true"
      />
      <div className="fixed inset-y-0 right-0 left-0 md:left-68 flex items-end sm:items-center justify-center p-0 sm:p-4 pointer-events-none z-10">
        <Dialog.Panel as={Fragment}>
          <motion.div
            initial={{ opacity: 0, y: 48, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 32, scale: 0.98, transition: { duration: 0.18, ease: "easeInOut" } }}
            transition={{ type: "spring", stiffness: 380, damping: 32, mass: 0.8 }}
            className="w-full max-w-xl pointer-events-auto bg-white dark:bg-slate-950 rounded-t-[32px] sm:rounded-[32px] shadow-2xl overflow-hidden border border-slate-200 dark:border-slate-800/50 flex flex-col h-auto max-h-[90dvh] sm:max-h-[90vh] relative transform-gpu will-change-[transform,opacity]"
          >
            <div className="px-6 py-5 sm:px-8 sm:py-5 border-b border-slate-200 dark:border-slate-800 flex flex-col gap-4 relative z-10 shrink-0">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-lg sm:text-xl font-bold tracking-tight text-slate-950 dark:text-white flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-amber-100 dark:bg-amber-500/20 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0">
                      <Bitcoin className="w-4 h-4 stroke-[2.5px]" />
                    </div>
                    {assetToEdit ? "Редактировать крипту" : "Новый криптоактив"}
                  </h3>
                  <p className="text-slate-500 dark:text-slate-400 text-[10px] sm:text-xs font-medium mt-1">Информация об активе в портфеле</p>
                </div>
                <button type="button" onClick={() => safeClose()} aria-label="Закрыть" className="p-2 hover:bg-slate-50 dark:hover:bg-white/5 rounded-full transition-all active:scale-90 cursor-pointer -mt-4 -mr-2 sm:-mr-4 relative z-20 after:content-[''] after:absolute after:-inset-1.5">
                  <X className="w-5 h-5 text-slate-500" />
                </button>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="flex flex-col shrink min-h-0 relative">
              <div ref={modalBodyRef} className="shrink min-h-0 overflow-y-auto overscroll-contain custom-scrollbar [scrollbar-gutter:stable] relative">
                <div className="p-6 sm:p-8 flex flex-col gap-6 flex-shrink-0">
                
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Combobox
                      value={formData.ticker || ""}
                      onChange={(val) => setFormData((prev) => ({ ...prev, ticker: val || undefined }))}
                    >
                    {({ open }) => (
                  <div className={cn("space-y-2 relative", open ? "z-[60]" : "z-30")}>
                    <label className="h-6 flex items-center text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest">
                      Тикер
                    </label>
                      <div ref={comboboxRef} className="relative">
                        <div className="relative w-full cursor-default overflow-hidden bg-transparent text-left focus:outline-none">
                          <Combobox.Input
                            required
                            className="apple-input w-full pr-10 uppercase"
                            placeholder="USDT, BTC..."
                            onChange={(event) => {
                              const upper = event.target.value.toUpperCase();
                              setQuery(upper);
                              setFormData((prev) => ({ ...prev, ticker: upper }));
                            }}
                          />
                          <Combobox.Button className="absolute inset-y-0 right-0 flex items-center pr-3 after:content-[''] after:absolute after:-inset-1" aria-label="Выбрать тикер">
                            <ChevronDown className="h-4 w-4 text-slate-400" aria-hidden="true" />
                          </Combobox.Button>
                        </div>
                        <DropdownPortal targetRef={comboboxRef} matchWidth isOpen={open}>
                        <Transition
                          as={Fragment}
                          leave="transition ease-in duration-100"
                          leaveFrom="opacity-100"
                          leaveTo="opacity-0"
                          afterLeave={() => setQuery("")}
                        >
                          <Combobox.Options className="max-h-60 w-full overflow-y-auto [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none] rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-2xl p-1.5 flex flex-col gap-0.5 text-sm shadow-[0_16px_40px_rgba(0,0,0,0.1)] dark:shadow-[0_16px_40px_rgba(0,0,0,0.5)] border border-slate-200/60 dark:border-white/[0.08] focus:outline-none">
                            {filteredTickers.length === 0 && query !== "" ? (
                              <div className="relative cursor-default select-none py-2 px-4 text-slate-500 dark:text-slate-400">
                                Нажмите Enter, чтобы добавить "{query}"
                              </div>
                            ) : (
                              filteredTickers.map((ticker) => (
                                <Combobox.Option
                                  key={ticker}
                                  className={({ active }) =>
                                    cn(
                                      "relative cursor-pointer select-none py-2.5 px-4 rounded-xl font-medium transition-all flex items-center gap-2",
                                      active ? "bg-amber-50 dark:bg-amber-500/20 text-amber-600 dark:text-amber-400" : "text-slate-700 dark:text-slate-300"
                                    )
                                  }
                                  value={ticker}
                                >
                                  <CryptoLogo ticker={ticker} className="w-4 h-4 shrink-0" />
                                  {ticker}
                                </Combobox.Option>
                              ))
                            )}
                          </Combobox.Options>
                        </Transition>
                        </DropdownPortal>
                      </div>
                  </div>
                    )}
                    </Combobox>

                  <div className="space-y-2">
                    <label className="h-6 flex items-center text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest">
                      Количество
                    </label>
                    <div className="flex items-center h-[46px] rounded-ui border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 focus-within:ring-4 focus-within:ring-primary-500/10 focus-within:border-primary-500 dark:focus-within:border-primary-500 transition-all overflow-hidden">
                      <StepperButton
                        type="minus"
                        onClick={() => handleStepQuantity(-1)}
                        disabled={!quantityStr || Number(quantityStr.replace(",", ".")) <= 0}
                        title="Уменьшить количество"
                      />
                      <div className="w-px self-stretch bg-slate-200 dark:bg-slate-700/50" />
                      <div className="relative flex-1 h-full flex items-center">
                        <input
                          required
                          type="text"
                          inputMode="decimal"
                          value={quantityStr}
                          onChange={(e) => handleAmountChange(e.target.value, setQuantityStr, 'quantity')}
                          className={cn(
                            "w-full h-full bg-transparent border-0 outline-none text-center tabular-nums text-sm font-medium text-slate-950 dark:text-white py-0 focus:ring-0 placeholder:font-sans placeholder:text-slate-400 dark:placeholder:text-slate-500",
                            Boolean(quantityStr) && "pr-8"
                          )}
                          placeholder="0.00"
                        />
                        {Boolean(quantityStr) && (
                          <div className="absolute right-2.5 top-1/2 -translate-y-1/2">
                            <ClearButton
                              onClick={handleClearQuantity}
                              title="Очистить количество"
                            />
                          </div>
                        )}
                      </div>
                      <div className="w-px self-stretch bg-slate-200 dark:bg-slate-700/50" />
                      <StepperButton
                        type="plus"
                        onClick={() => handleStepQuantity(1)}
                        title="Увеличить количество"
                      />
                    </div>
                    <p className="text-[10px] text-slate-500/80 px-1">Количество монет/токенов</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="h-6 flex items-center text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest">
                      Вложено, ₽
                    </label>
                    <div className="relative">
                      <input
                        required
                        type="text"
                        inputMode="decimal"
                        value={amountStr}
                        onChange={(e) => handleAmountChange(e.target.value, setAmountStr, 'amount')}
                        className={cn("apple-input w-full tabular-nums text-sm", Boolean(amountStr) && "pr-9")}
                        placeholder="0"
                      />
                      {Boolean(amountStr) && (
                        <div className="absolute right-2.5 top-1/2 -translate-y-1/2">
                          <ClearButton
                            onClick={() => {
                              setAmountStr("");
                              setFormData((prev) => ({ ...prev, amount: 0 }));
                            }}
                            title="Очистить сумму"
                          />
                        </div>
                      )}
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <p className="text-[10px] text-slate-500/80 px-1">Себестоимость покупки</p>
                      <div 
                        className={cn(
                          "grid",
                          (formData.ticker && (formData.quantity || 0) > 0 && rates) ? "grid-rows-[1fr] opacity-100 pointer-events-auto" : "grid-rows-[0fr] opacity-0 pointer-events-none"
                        )}
                      >
                        <div className="overflow-hidden">
                          <div className="pt-0.5">
                            <p className="text-[10px] text-slate-500/80 px-1 font-medium">
                              ≈ {formData.ticker === 'USDT'
                                  ? <span className="tabular-nums">{formatCurrency((formData.quantity || 0) * (getCryptoRate(formData.ticker || "", 'rub', rates) || 0))}</span>
                                  : <span className="tabular-nums">{(((formData.quantity || 0) * (getCryptoRate(formData.ticker || "", 'usd', rates) || 0)).toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " USDT")}</span>
                                } по текущему курсу
                            </p>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                  
                  <div className="space-y-2 relative z-20">
                    <label className="h-6 flex items-center text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest">
                      Дата покупки
                    </label>
                    <div className="relative w-full group">
                      <DatePicker
                        selected={parseISOLocalDate(formData.purchaseDate)}
                        onChange={(date: Date | null) => {
                          if (date) {
                            setFormData(p => ({ ...p, purchaseDate: toISOLocalDate(date) }));
                            setIsPurchaseDateOpen(false);
                          } else {
                            setFormData(p => ({ ...p, purchaseDate: undefined }));
                          }
                        }}
                        onChangeRaw={(e) => {
                          if (!e || !e.target || typeof (e.target as any).value !== "string") return;
                          const target = e.target as HTMLInputElement;
                          const { display } = maskDateInput(target.value);
                          target.value = display;
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            setIsPurchaseDateOpen(false);
                          }
                        }}
                        onClickOutside={(e) => {
                          const target = e.target as HTMLElement;
                          if (target.closest(".datepicker-toggle-btn-purchase")) {
                            return;
                          }
                          setIsPurchaseDateOpen(false);
                        }}
                        open={isPurchaseDateOpen}
                        preventOpenOnFocus={true}
                        locale="ru"
                        dateFormat="dd.MM.yyyy"
                        className="apple-input w-full pr-12 cursor-text tabular-nums text-sm"
                        placeholderText="Выберите дату"
                        wrapperClassName="w-full"
                        portalId="datepicker-portal-container"
                      />
                      <button
                        type="button"
                        onClick={() => setIsPurchaseDateOpen(!isPurchaseDateOpen)}
                        className="datepicker-toggle-btn-purchase absolute right-3 top-1/2 -translate-y-1/2 p-2 text-slate-400 hover:text-amber-500 transition-colors rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 active:scale-90 cursor-pointer z-20 flex items-center justify-center"
                        title="Выбрать дату"
                      >
                        <CalendarIcon className="w-4 h-4 stroke-[1.5px]" />
                      </button>
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="h-6 flex items-center text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest">
                    {formData.ticker?.trim().toUpperCase() === "USDT"
                      ? "Курс покупки, ₽ (Опционально)"
                      : "Курс покупки, USDT (Опционально)"}
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      inputMode="decimal"
                      value={purchaseRateStr}
                      onChange={(e) => {
                        const typed = e.target.value;
                        const normalized = typed.replace(/\s+/g, "").replace(",", ".");
                        if (/^[0-9]*[.]?[0-9]*$/.test(normalized) || typed === "") {
                          setPurchaseRateStr(typed);
                          const parsed = typed.trim() === "" ? undefined : Number(normalized);
                          if (parsed === undefined || !isNaN(parsed)) {
                            setFormData((prev) => ({
                              ...prev,
                              purchaseRate: parsed,
                            }));
                          }
                        }
                      }}
                      className={cn("apple-input w-full tabular-nums text-sm", Boolean(purchaseRateStr) && "pr-9")}
                      placeholder={
                        formData.ticker?.trim().toUpperCase() === "USDT"
                          ? (formData.amount && formData.quantity && formData.quantity > 0
                              ? `Авторасчет: ${(formData.amount / formData.quantity).toFixed(2)}`
                              : "Например, 82.48")
                          : "Например, 78 634.6"
                      }
                    />
                    {Boolean(purchaseRateStr) && (
                      <div className="absolute right-2.5 top-1/2 -translate-y-1/2">
                        <ClearButton
                          onClick={() => {
                            setPurchaseRateStr("");
                            setFormData((prev) => ({ ...prev, purchaseRate: undefined }));
                          }}
                          title="Очистить курс покупки"
                        />
                      </div>
                    )}
                  </div>
                  <p className="text-[10px] text-slate-500/80 px-1">
                    {formData.ticker?.trim().toUpperCase() === "USDT"
                      ? "Если оставить пустым, рассчитывается автоматически из суммы и количества"
                      : "Курс приобретения монеты в пересчете на USDT"}
                  </p>
                </div>

                <div className="space-y-2">
                  <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest">
                    Комментарий (Опционально)
                  </label>
                  <textarea
                    value={formData.comment || ""}
                    onChange={(e) =>
                      setFormData((prev) => ({
                        ...prev,
                        comment: e.target.value,
                      }))
                    }
                    className="apple-input w-full min-h-[80px] resize-none"
                    placeholder="Дополнительные детали..."
                  />
                </div>
                </div>
              </div>
              <div className="shrink-0 px-5 sm:px-6 pt-5 pb-[calc(env(safe-area-inset-bottom,0px)+20px)] sm:pb-6 flex gap-3 sm:gap-2 sm:flex-row justify-end border-t border-slate-200/50 dark:border-slate-800/50 bg-slate-50 dark:bg-slate-950 z-20">
                <button
                  type="button"
                  onClick={() => safeClose()}
                  className="flex-1 sm:flex-none sm:w-auto py-3.5 sm:py-2 sm:px-5 text-sm sm:text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300 sm:text-slate-500 sm:dark:text-slate-400 bg-white/50 dark:bg-slate-800/80 sm:bg-transparent sm:dark:bg-transparent hover:bg-white dark:hover:bg-slate-700 sm:hover:bg-slate-200/50 sm:dark:hover:bg-slate-800 rounded-xl transition-all active:scale-95 border border-slate-200 dark:border-slate-700/50 sm:border-transparent sm:dark:border-transparent shadow-sm sm:shadow-none"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className={cn(
                    "flex-1 sm:flex-none sm:w-auto py-3.5 sm:py-2 sm:px-6 flex items-center justify-center gap-2 text-sm sm:text-xs font-bold uppercase tracking-wide text-white bg-amber-500 hover:bg-amber-600 sm:hover:scale-[1.02] rounded-xl transition-all shadow-[0_4px_16px_rgba(245,158,11,0.3)] hover:shadow-[0_4px_20px_rgba(245,158,11,0.4)] active:scale-95",
                    isSubmitting && "opacity-70 pointer-events-none"
                  )}
                >
                  <Save className="w-4 h-4 sm:w-5 sm:h-5 stroke-[1.5px]" />
                  Сохранить
                </button>
              </div>
            </form>
            {/* Embedded datepicker portal container so clicking dates doesn't close Headless UI Dialog */}
            <div
              id="datepicker-portal-container"
              className="absolute inset-0 pointer-events-none z-[120] [&>div]:pointer-events-auto"
            />
          </motion.div>
        </Dialog.Panel>
      </div>
    </Dialog>
  );
}
