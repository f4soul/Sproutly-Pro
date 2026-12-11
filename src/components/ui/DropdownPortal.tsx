import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

interface DropdownPortalProps {
  children: React.ReactNode;
  targetRef: React.RefObject<HTMLElement | null>;
  align?: 'left' | 'right';
  matchWidth?: boolean;
  minWidth?: number;
  offset?: number;
  isOpen?: boolean;
}

export function DropdownPortal({ 
  children, 
  targetRef,
  align = 'left',
  matchWidth = false,
  minWidth,
  offset = 8,
  isOpen = true,
}: DropdownPortalProps) {
  const [coords, setCoords] = useState<{ top: number | 'auto', bottom: number | 'auto', left: number, right: number, width: number }>({ top: -9999, bottom: 'auto', left: -9999, right: -9999, width: 0 });
  const [isMounted, setIsMounted] = useState(false);
  const [keepMounted, setKeepMounted] = useState(isOpen);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  useEffect(() => {
    if (isOpen) {
      setKeepMounted(true);
      return;
    }
    const timer = setTimeout(() => setKeepMounted(false), 150);
    return () => clearTimeout(timer);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    let rafId: number | null = null;

    let lastTop: number | 'auto' = -9999;
    let lastBottom: number | 'auto' = 'auto';
    let lastLeft = -9999;
    let lastRight = -9999;
    let lastWidth = 0;

    const updatePosition = () => {
      if (targetRef.current) {
        const rect = targetRef.current.getBoundingClientRect();
        
        const spaceBelow = window.innerHeight - rect.bottom - offset;
        const spaceAbove = rect.top - offset;
        const dropdownHeight = 240; // Max height of dropdowns (max-h-60 is 240px)
        
        let finalTop: number | 'auto' = rect.bottom + offset;
        let finalBottom: number | 'auto' = 'auto';

        // Flip to top if not enough space below and more space above
        if (spaceBelow < dropdownHeight && spaceAbove > spaceBelow) {
          finalTop = 'auto';
          finalBottom = window.innerHeight - rect.top + offset;
        }

        let newLeft = rect.left;
        const newRight = window.innerWidth - rect.right;
        const newWidth = rect.width;

        const effectiveMinWidth = minWidth || 0;
        const expectedWidth = Math.max(newWidth, effectiveMinWidth);
        if (align === 'left' && newLeft + expectedWidth > window.innerWidth - 16) {
          newLeft = Math.max(16, window.innerWidth - expectedWidth - 16);
        }

        if (
          finalTop !== lastTop ||
          finalBottom !== lastBottom ||
          newLeft !== lastLeft ||
          newRight !== lastRight ||
          newWidth !== lastWidth
        ) {
          lastTop = finalTop;
          lastBottom = finalBottom;
          lastLeft = newLeft;
          lastRight = newRight;
          lastWidth = newWidth;

          setCoords({
            top: finalTop,
            bottom: finalBottom,
            left: newLeft,
            right: newRight,
            width: newWidth
          });
        }
      }
    };

    const scheduleUpdate = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        updatePosition();
      });
    };

    updatePosition();
    // One extra frame measurement after mount to catch initial modal spring/layout settle
    scheduleUpdate();

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && targetRef.current) {
      resizeObserver = new ResizeObserver(scheduleUpdate);
      resizeObserver.observe(targetRef.current);
    }

    window.addEventListener('resize', scheduleUpdate, { passive: true });
    window.addEventListener('scroll', scheduleUpdate, { passive: true, capture: true });
    const viewport = window.visualViewport;
    viewport?.addEventListener('resize', scheduleUpdate, { passive: true });
    viewport?.addEventListener('scroll', scheduleUpdate, { passive: true });

    return () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
      }
      resizeObserver?.disconnect();
      window.removeEventListener('resize', scheduleUpdate);
      window.removeEventListener('scroll', scheduleUpdate, { capture: true });
      viewport?.removeEventListener('resize', scheduleUpdate);
      viewport?.removeEventListener('scroll', scheduleUpdate);
    };
  }, [isOpen, targetRef, offset, align, minWidth]);

  const active = isOpen || keepMounted;
  if (!isMounted || !active || typeof document === 'undefined') return null;

  return createPortal(
    <div 
      data-dropdown-portal=""
      style={{
        position: 'fixed',
        ...(coords.top !== 'auto' ? { top: coords.top } : {}),
        ...(coords.bottom !== 'auto' ? { bottom: coords.bottom } : {}),
        ...(align === 'left' ? { left: coords.left } : {}),
        ...(align === 'right' ? { right: coords.right } : {}),
        ...(matchWidth
          ? {
              minWidth: minWidth ? Math.max(coords.width, minWidth) : coords.width,
              width: minWidth && coords.width < minWidth ? 'max-content' : coords.width,
              maxWidth: 'min(calc(100vw - 32px), 420px)',
            }
          : minWidth
          ? { minWidth, maxWidth: 'min(calc(100vw - 32px), 420px)' }
          : {}),
        zIndex: 99999
      }}
    >
      {children}
    </div>,
    document.body
  );
}
