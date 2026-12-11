import React, { Fragment, useState, useEffect, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Dialog } from '@headlessui/react';
import { X } from 'lucide-react';
import { cn } from '../../../lib/utils';
import { useModalScrollLock } from '../../../lib/useModalScrollLock';

interface AssetStackProps<T> {
  items: T[];
  isExpanded?: boolean;
  onToggle?: () => void;
  renderAggregate: () => React.ReactNode;
  renderItem: (item: T, index: number) => React.ReactNode;
  getItemKey: (item: T) => string;
  accentClassName?: string;
  groupTitle: string;
  groupSubtitle?: string;
  groupIcon?: React.ReactNode;
}

function AssetStackInner<T>({
  items,
  isExpanded,
  onToggle,
  renderAggregate,
  renderItem,
  getItemKey,
  accentClassName = "bg-slate-500",
  groupTitle,
  groupSubtitle,
  groupIcon
}: AssetStackProps<T>) {
  const [internalExpanded, setInternalExpanded] = useState(false);
  const expanded = isExpanded !== undefined ? isExpanded : internalExpanded;
  const modalBodyRef = useRef<HTMLDivElement>(null);

  useModalScrollLock(expanded, modalBodyRef);

  const handleToggle = () => {
    if (onToggle) {
      onToggle();
    } else {
      setInternalExpanded((prev) => !prev);
    }
  };

  useEffect(() => {
    if (items.length <= 1 && expanded) {
      if (onToggle) {
        onToggle();
      } else {
        setInternalExpanded(false);
      }
    }
  }, [items.length, expanded, onToggle]);

  const renderedModalItems = useMemo(() => {
    if (items.length === 0) return null;
    return items.map((item, index) => (
      <div key={getItemKey(item)} className="relative flex items-stretch ml-1 pl-3">
        <div className={cn("absolute left-0 top-3 bottom-3 w-[3px] rounded-full opacity-60", accentClassName)} />
        <div className="flex-1 min-w-0">
          {renderItem(item, index)}
        </div>
      </div>
    ));
  }, [items, getItemKey, accentClassName, renderItem]);

  if (items.length === 0) {
    return null;
  }

  return (
    <>
      {items.length === 1 ? (
        <div className="w-full h-full flex flex-col">
          {renderItem(items[0], 0)}
        </div>
      ) : (
        <div className="w-full h-full flex flex-col">
          {/* Aggregate Card / Group Header */}
          <div 
            className="relative w-full flex-1 flex flex-col cursor-pointer group isolate z-20 pointer-fine:hover:-translate-y-1 pointer-fine:transition-transform pointer-fine:duration-300"
            onClick={handleToggle}
            role="button"
            tabIndex={0}
            aria-expanded={expanded}
            aria-haspopup="dialog"
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleToggle();
              }
            }}
            style={{ marginBottom: `${Math.min(items.length - 1, 2) * 8}px` }}
          >
            <div className="relative z-20 w-full flex-1 flex flex-col">
              {renderAggregate()}
            </div>
            
            {/* Peeking cards for stack effect */}
            {items.length > 1 && (
              <div 
                className="absolute inset-x-0 bottom-0 h-12 pointer-events-none rounded-[1.8rem] bg-white/75 dark:bg-slate-900/80 border border-slate-200/50 dark:border-white/[0.08] shadow-sm pointer-fine:transition-transform pointer-fine:duration-300 z-[19] translate-y-2 scale-[0.96] pointer-fine:group-hover:translate-y-2.5"
              />
            )}
            {items.length > 2 && (
              <div 
                className="absolute inset-x-0 bottom-0 h-12 pointer-events-none rounded-[1.8rem] bg-white/55 dark:bg-slate-900/60 border border-slate-200/30 dark:border-white/[0.08] shadow-sm pointer-fine:transition-transform pointer-fine:duration-300 z-[18] translate-y-4 scale-[0.92] pointer-fine:group-hover:translate-y-5"
              />
            )}
          </div>
        </div>
      )}

      {/* Expanded Modal */}
      <AnimatePresence>
        {expanded && (
          <Dialog as="div" className="fixed inset-0 z-[100] pointer-events-none" open={true} onClose={handleToggle} static __demoMode>
            <div className="fixed inset-y-0 right-0 left-0 md:left-68 flex items-end pointer-fine:items-center justify-center p-0 pointer-fine:p-4 pointer-events-none">
              <motion.div 
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
                className="fixed inset-0 md:left-68 bg-slate-950/60 dark:bg-slate-950/90 cursor-pointer pointer-events-auto"
                onClick={handleToggle}
              />
              <Dialog.Panel as={Fragment}>
                <motion.div 
                  initial={{ opacity: 0, y: 48, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 32, scale: 0.98, transition: { duration: 0.18, ease: "easeInOut" } }}
                  transition={{ type: "spring", stiffness: 380, damping: 32, mass: 0.8 }}
                  className="relative z-10 w-full max-w-xl bg-white dark:bg-slate-950 rounded-t-[2rem] rounded-b-none pointer-fine:rounded-[2.5rem] shadow-2xl overflow-hidden pointer-events-auto border border-slate-200/60 dark:border-white/[0.08] flex flex-col max-h-[90vh] pointer-fine:max-h-[85vh] transform-gpu will-change-[transform,opacity]"
                >
                  {/* Modal Header */}
                  <div className="relative z-20 px-5 py-4 sm:px-7 sm:py-4 border-b border-slate-200 dark:border-slate-800 flex justify-between items-center gap-3 shrink-0 bg-white dark:bg-slate-950">
                    <div className="flex items-center gap-3 min-w-0">
                      {groupIcon}
                      <div className="flex flex-col justify-center min-w-0">
                        <h3 className="text-lg sm:text-xl font-bold tracking-tight text-slate-950 dark:text-white leading-tight truncate">
                          {groupTitle}
                        </h3>
                        {groupSubtitle && (
                          <p className="text-slate-500 dark:text-slate-400 text-[11px] sm:text-xs font-medium leading-tight mt-0.5 truncate">
                            {groupSubtitle}
                          </p>
                        )}
                      </div>
                    </div>
                    <button 
                      type="button"
                      onClick={handleToggle}
                      aria-label="Закрыть"
                      className="w-9 h-9 shrink-0 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-white/5 rounded-full transition-all active:scale-90 cursor-pointer relative z-20 after:content-[''] after:absolute after:-inset-1.5"
                    >
                      <X className="w-5 h-5 text-slate-500" />
                    </button>
                  </div>

                  {/* Modal Body */}
                  <div
                    ref={modalBodyRef}
                    className="p-4 sm:p-6 pb-[calc(env(safe-area-inset-bottom,0px)+20px)] sm:pb-6 overflow-y-auto overscroll-contain flex flex-col gap-3 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]"
                  >
                    {renderedModalItems}
                  </div>
                </motion.div>
              </Dialog.Panel>
            </div>
          </Dialog>
        )}
      </AnimatePresence>
    </>
  );
}

export const AssetStack = React.memo(AssetStackInner) as typeof AssetStackInner;


