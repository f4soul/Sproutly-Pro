import React, { useState, useEffect } from "react";
import { motion, AnimatePresence, useIsPresent } from "motion/react";
import { Landmark, Vault, ChartNoAxesCombined, Bitcoin } from "lucide-react";
import { Deposit, CashAsset, InvestmentAsset, CryptoAsset } from "../../types";
import { DepositList } from "../deposits/DepositList";
import { CashList } from "./CashList";
import { InvestmentList } from "./InvestmentList";
import { CryptoList } from "./CryptoList";
import { cn } from "../../lib/utils";
import { useSettings } from "../../context/SettingsContext";
import { useAssets } from "../../context/AssetsContext";
import { getAssetTabOrder } from "../../lib/constants";

interface AssetsViewProps {
  deposits: Deposit[];
  cashAssets: CashAsset[];
  investmentAssets: InvestmentAsset[];
  cryptoAssets: CryptoAsset[];
  selectedYear: number;
  isPrivate?: boolean;
}

export function AssetsView({
  deposits,
  cashAssets,
  investmentAssets,
  cryptoAssets,
  selectedYear,
  isPrivate = false,
}: AssetsViewProps) {
  const [activeTab, setActiveTab] = useState<"deposits" | "cash" | "investments" | "crypto">("deposits");
  const tabRefs = React.useRef<Record<string, HTMLButtonElement | null>>({});
  const isOuterPresent = useIsPresent();
  const { appSettings } = useSettings();
  const { isAssetsLoading } = useAssets();
  const hiddenTabs = appSettings?.hiddenAssetTabs || [];
  const assetTabOrder = getAssetTabOrder(appSettings?.assetTabOrder);

  const visibleTabs: Array<"deposits" | "cash" | "investments" | "crypto"> = [
    "deposits",
    ...assetTabOrder.filter((tab) => !hiddenTabs.includes(tab)),
  ];

  const tabMeta: Record<
    "deposits" | "cash" | "investments" | "crypto",
    {
      label: string;
      Icon: typeof Landmark;
      activeText: string;
      activePill: string;
    }
  > = {
    deposits: {
      label: "Вклады",
      Icon: Landmark,
      activeText: "text-deposit-600 dark:text-deposit-400",
      activePill: "bg-white dark:bg-deposit-500/10 ring-1 ring-deposit-500/15 dark:ring-deposit-400/30",
    },
    cash: {
      label: "Сейф",
      Icon: Vault,
      activeText: "text-cash-600 dark:text-cash-400",
      activePill: "bg-white dark:bg-cash-500/10 ring-1 ring-cash-500/15 dark:ring-cash-400/30",
    },
    investments: {
      label: "Биржа",
      Icon: ChartNoAxesCombined,
      activeText: "text-invest-600 dark:text-invest-400",
      activePill: "bg-white dark:bg-invest-500/10 ring-1 ring-invest-500/15 dark:ring-invest-400/30",
    },
    crypto: {
      label: "Крипта",
      Icon: Bitcoin,
      activeText: "text-amber-600 dark:text-amber-400",
      activePill: "bg-white dark:bg-amber-500/10 ring-1 ring-amber-500/15 dark:ring-amber-400/30",
    },
  };

  useEffect(() => {
    if (activeTab !== "deposits" && hiddenTabs.includes(activeTab)) {
      setActiveTab("deposits");
    }
  }, [hiddenTabs, activeTab]);

  const handleTabKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    currentIndex: number
  ) => {
    if (visibleTabs.length <= 1) return;
    let nextIndex: number | null = null;
    if (e.key === "ArrowRight") {
      nextIndex = (currentIndex + 1) % visibleTabs.length;
    } else if (e.key === "ArrowLeft") {
      nextIndex = (currentIndex - 1 + visibleTabs.length) % visibleTabs.length;
    } else if (e.key === "Home") {
      nextIndex = 0;
    } else if (e.key === "End") {
      nextIndex = visibleTabs.length - 1;
    }
    if (nextIndex !== null) {
      e.preventDefault();
      const nextTab = visibleTabs[nextIndex];
      setActiveTab(nextTab);
      tabRefs.current[nextTab]?.focus();
    }
  };

  return (
    <div className="space-y-4">
      {/* Segmented Control formatted key-to-key with per-section accents */}
      <div className="flex flex-col items-center gap-4 -mt-2 mb-4 w-full z-20">
        <div className="flex items-center justify-center w-full md:w-auto relative gap-1 z-30">
          <div
            data-tour="assets-tabs"
            role="tablist"
            aria-label="Разделы активов"
            className="flex items-center bg-slate-50 dark:bg-slate-950/50 rounded-xl gap-1 w-full md:w-auto p-0.5 border border-slate-100 dark:border-white/[0.03]"
          >
            {visibleTabs.map((tab, idx) => {
              const meta = tabMeta[tab];
              const isActive = activeTab === tab;
              return (
                <button
                  key={tab}
                  ref={(el) => {
                    tabRefs.current[tab] = el;
                  }}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  tabIndex={isActive ? 0 : -1}
                  onClick={() => setActiveTab(tab)}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                  className={cn(
                    "flex-1 md:flex-none md:px-5 lg:px-7 relative flex items-center justify-center gap-2 py-2 text-[10px] xl:text-xs font-bold rounded-xl transition-all h-9 z-10 outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40",
                    isActive
                      ? meta.activeText
                      : "text-slate-500 hover:text-slate-950 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/5"
                  )}
                >
                  <span className="relative z-20 flex items-center gap-2">
                    <meta.Icon size={13} className={cn("transition-colors", isActive ? "opacity-100" : "opacity-60")} />
                    <span className="uppercase tracking-widest truncate">{meta.label}</span>
                  </span>
                  {isActive && (
                    <motion.div
                      layoutId="activeAssetsTabPill"
                      className={cn("absolute inset-0 rounded-xl z-10 shadow-sm", meta.activePill)}
                      transition={{ type: "spring", bounce: 0.15, duration: 0.5 }}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <AnimatePresence mode="popLayout" initial={false}>
        {activeTab === "deposits" && (
          <motion.div
            key="deposits"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.3 }}
          >
            <DepositList
              deposits={deposits}
              selectedYear={selectedYear}
              isPrivate={isPrivate}
              isOuterPresent={isOuterPresent}
            />
          </motion.div>
        )}
        {activeTab === "cash" && (
          <motion.div
            key="cash"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.3 }}
          >
            <CashList cashAssets={cashAssets} isPrivate={isPrivate} isLoading={isAssetsLoading} />
          </motion.div>
        )}
        {activeTab === "investments" && (
          <motion.div
            key="investments"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.3 }}
          >
            <InvestmentList investmentAssets={investmentAssets} isPrivate={isPrivate} isLoading={isAssetsLoading} />
          </motion.div>
        )}
        {activeTab === "crypto" && (
          <motion.div
            key="crypto"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.3 }}
          >
            <CryptoList cryptoAssets={cryptoAssets} isPrivate={isPrivate} isLoading={isAssetsLoading} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
