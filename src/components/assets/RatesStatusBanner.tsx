import React from "react";
import { RefreshCw, WifiOff } from "lucide-react";
import { cn } from "../../lib/utils";

interface RatesStatusBannerProps {
  message: string;
  onRetry: () => void;
  isRetrying: boolean;
  accent?: "cash" | "invest" | "crypto";
}

export const RatesStatusBanner = React.memo(function RatesStatusBanner({
  message,
  onRetry,
  isRetrying,
  accent = "cash",
}: RatesStatusBannerProps) {
  const buttonStyles: Record<NonNullable<RatesStatusBannerProps["accent"]>, string> = {
    cash: "border-cash-500/30 hover:border-cash-500/50 bg-cash-500/10 hover:bg-cash-500/15 text-cash-600 dark:text-cash-400",
    invest: "border-invest-500/30 hover:border-invest-500/50 bg-invest-500/10 hover:bg-invest-500/15 text-invest-600 dark:text-invest-400",
    crypto: "border-amber-500/30 hover:border-amber-500/50 bg-amber-500/10 hover:bg-amber-500/15 text-amber-600 dark:text-amber-400",
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/20 bg-white/70 dark:bg-slate-900/70 backdrop-blur-xl px-4 py-3 shadow-sm"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="w-7 h-7 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-500 shrink-0">
          <WifiOff className="w-3.5 h-3.5 stroke-[2px]" />
        </div>
        <p className="text-xs font-medium text-slate-600 dark:text-slate-300 leading-snug">
          {message}
        </p>
      </div>
      <button
        type="button"
        onClick={onRetry}
        disabled={isRetrying}
        className={cn(
          "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-[10px] font-black uppercase tracking-widest transition-all active:scale-95 cursor-pointer shrink-0",
          buttonStyles[accent],
          isRetrying && "opacity-60 pointer-events-none"
        )}
      >
        <RefreshCw className={cn("w-3 h-3 stroke-[2.5px]", isRetrying && "animate-spin")} />
        {isRetrying ? "Обновляем..." : "Обновить"}
      </button>
    </div>
  );
});
