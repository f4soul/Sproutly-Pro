import React, { Fragment, useRef } from 'react';
import { Dialog } from '@headlessui/react';
import { motion, AnimatePresence } from 'motion/react';
import { Copy } from 'lucide-react';
import { useModalScrollLock } from '../../lib/useModalScrollLock';

interface CopyYearModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  prevYear: number;
}

export const CopyYearModal = ({ isOpen, onClose, onConfirm, prevYear }: CopyYearModalProps) => {
  const cancelButtonRef = useRef<HTMLButtonElement>(null);
  useModalScrollLock(isOpen);

  return (
    <AnimatePresence>
      {isOpen && (
        <Dialog
          key="copy-year-dialog"
          as="div"
          className="fixed inset-0 z-[120] md:left-68"
          open={true}
          onClose={onClose}
          initialFocus={cancelButtonRef}
          static
          __demoMode
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 md:left-68 bg-slate-900/10 dark:bg-slate-950/80 backdrop-blur-sm pointer-events-auto"
            aria-hidden="true"
            onClick={onClose}
          />
          <div className="fixed inset-0 md:left-68 flex items-end sm:items-center justify-center p-0 sm:p-4 pointer-events-none z-10">
            <Dialog.Panel as={Fragment}>
              <motion.div
                initial={{ opacity: 0, y: 48, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 32, scale: 0.98, transition: { duration: 0.18, ease: 'easeInOut' } }}
                transition={{ type: 'spring', stiffness: 380, damping: 32, mass: 0.8 }}
                className="bg-white/95 dark:bg-[#0B0F19]/95 backdrop-blur-3xl rounded-t-[2rem] sm:rounded-[2.5rem] shadow-[0_24px_60px_rgba(37,99,235,0.06)] dark:shadow-[0_24px_60px_rgba(0,0,0,0.8)] border border-slate-200/60 dark:border-white/[0.08] flex flex-col pointer-events-auto px-6 pt-6 pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] sm:p-8 max-w-sm w-full h-auto transform-gpu will-change-[transform,opacity]"
              >
                <div className="w-12 h-12 rounded-2xl bg-primary-500/10 flex items-center justify-center mb-6 self-center">
                  <Copy className="w-6 h-6 text-primary-500 stroke-[1.5px]" />
                </div>
                <Dialog.Title className="text-xl font-bold text-slate-950 dark:text-white mb-2 tracking-tight text-center">
                  Скопировать данные?
                </Dialog.Title>
                <p className="text-sm text-slate-500 dark:text-slate-400 mb-8 leading-relaxed text-center">
                  Вы уверены, что хотите скопировать данные за <strong className="text-slate-950 dark:text-white">{prevYear} год</strong>? Это действие перезапишет все текущие введенные значения.
                </p>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                  <button
                    ref={cancelButtonRef}
                    type="button"
                    onClick={onClose}
                    className="flex-1 px-4 py-3 rounded-2xl bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold transition-[color,background-color,border-color,transform] border border-slate-200/60 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 hover:border-slate-300 dark:hover:border-slate-600 active:scale-95 shadow-sm text-sm uppercase tracking-wide flex items-center justify-center cursor-pointer"
                  >
                    Отмена
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onConfirm();
                      onClose();
                    }}
                    className="flex-1 px-4 py-3 rounded-2xl bg-primary-500 hover:bg-primary-600 active:scale-95 text-white font-bold transition-[background-color,box-shadow,transform] shadow-[0_4px_16px_rgba(37,99,235,0.3)] hover:shadow-[0_4px_20px_rgba(37,99,235,0.4)] flex items-center justify-center text-sm uppercase tracking-wide cursor-pointer"
                  >
                    Скопировать
                  </button>
                </div>
              </motion.div>
            </Dialog.Panel>
          </div>
        </Dialog>
      )}
    </AnimatePresence>
  );
};
