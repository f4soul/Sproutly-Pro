import { useEffect, RefObject } from 'react';

interface LockEntry {
  id: symbol;
  scrollContainerRef?: RefObject<HTMLElement | null>;
}

const activeLockStack: LockEntry[] = [];
let lastTouchY = 0;
let listenersAttached = false;

function findScrollableElement(
  target: EventTarget | null,
  root: HTMLElement | null | undefined
): HTMLElement | null {
  if (!(target instanceof Node)) return null;

  const targetEl =
    target instanceof HTMLElement ? target : target.parentElement;
  if (!targetEl) return null;

  // Разрешаем прокрутку внутри порталов выпадающих списков и календарей, открытых поверх модалки
  const portalRoot = targetEl.closest(
    '[data-dropdown-portal], #datepicker-portal-container, [role="listbox"]'
  ) as HTMLElement | null;

  const boundary =
    portalRoot || (root && root.contains(targetEl) ? root : null);
  if (!boundary) return null;

  let el: HTMLElement | null = targetEl;
  while (el && el !== boundary.parentElement) {
    if (el.scrollHeight > el.clientHeight + 1) {
      const style = window.getComputedStyle(el);
      const overflowY = style.overflowY;
      if (
        overflowY === 'auto' ||
        overflowY === 'scroll' ||
        overflowY === 'overlay' ||
        el === root ||
        el === portalRoot
      ) {
        return el;
      }
    }
    el = el.parentElement;
  }
  return null;
}

function handleTouchStart(e: TouchEvent) {
  if (e.touches.length === 1) {
    lastTouchY = e.touches[0].clientY;
  }
}

function handleTouchMove(e: TouchEvent) {
  if (activeLockStack.length === 0 || e.touches.length !== 1) return;

  const topEntry = activeLockStack[activeLockStack.length - 1];
  const root = topEntry.scrollContainerRef?.current;
  const currentY = e.touches[0].clientY;
  const deltaY = lastTouchY - currentY; // > 0 — свайп вверх (скролл вниз)
  lastTouchY = currentY;

  const scrollable = findScrollableElement(e.target, root);

  if (!scrollable) {
    if (e.cancelable) e.preventDefault();
    return;
  }

  const { scrollTop, scrollHeight, clientHeight } = scrollable;
  const isAtTop = scrollTop <= 0 && deltaY < 0;
  const isAtBottom =
    scrollTop + clientHeight >= scrollHeight - 1 && deltaY > 0;

  if (isAtTop || isAtBottom) {
    if (e.cancelable) e.preventDefault();
  }
}

function handleWheel(e: WheelEvent) {
  if (activeLockStack.length === 0) return;

  const topEntry = activeLockStack[activeLockStack.length - 1];
  const root = topEntry.scrollContainerRef?.current;
  const scrollable = findScrollableElement(e.target, root);

  if (!scrollable) {
    if (e.cancelable) e.preventDefault();
    return;
  }

  const { scrollTop, scrollHeight, clientHeight } = scrollable;
  const isAtTop = scrollTop <= 0 && e.deltaY < 0;
  const isAtBottom =
    scrollTop + clientHeight >= scrollHeight - 1 && e.deltaY > 0;

  if (isAtTop || isAtBottom) {
    if (e.cancelable) e.preventDefault();
  }
}

function syncGlobalListeners() {
  if (typeof document === 'undefined') return;

  if (activeLockStack.length > 0 && !listenersAttached) {
    document.addEventListener('touchstart', handleTouchStart, { passive: true });
    document.addEventListener('touchmove', handleTouchMove, { passive: false });
    document.addEventListener('wheel', handleWheel, { passive: false });
    listenersAttached = true;
  } else if (activeLockStack.length === 0 && listenersAttached) {
    document.removeEventListener('touchstart', handleTouchStart);
    document.removeEventListener('touchmove', handleTouchMove);
    document.removeEventListener('wheel', handleWheel);
    listenersAttached = false;
  }
}

/**
 * Стек-ориентированная блокировка прокрутки фона для модальных окон и шторок без Layout Reflow.
 *
 * Когда поверх открытой стопки (`AssetStack`) открывается форма редактирования (`CashForm`, `CryptoForm`, `InvestmentForm`),
 * активным считается только верхнее модальное окно в стеке (`activeLockStack[activeLockStack.length - 1]`),
 * благодаря чему нижняя модалка не блокирует события `touchmove` и `wheel` в верхней форме.
 */
export function useModalScrollLock(
  isOpen: boolean,
  scrollContainerRef?: RefObject<HTMLElement | null>
) {
  useEffect(() => {
    if (!isOpen) return;

    const entry: LockEntry = {
      id: Symbol('modal-scroll-lock'),
      scrollContainerRef,
    };

    activeLockStack.push(entry);
    syncGlobalListeners();

    return () => {
      const idx = activeLockStack.findIndex((item) => item.id === entry.id);
      if (idx !== -1) {
        activeLockStack.splice(idx, 1);
      }
      syncGlobalListeners();
    };
  }, [isOpen, scrollContainerRef]);
}

