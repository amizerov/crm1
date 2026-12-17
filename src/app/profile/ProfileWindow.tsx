'use client';

import { useEffect, useRef, useId, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

type WindowProps = { title: string; width?: number; height?: number; fixedHeight?: boolean; onClose: () => void; children: ReactNode };
const subscribe = () => () => {};
const clientSnapshot = () => true;
const serverSnapshot = () => false;

export default function ProfileWindow(props: WindowProps) {
  const clientReady = useSyncExternalStore(subscribe, clientSnapshot, serverSnapshot);
  return clientReady ? <WindowFrame {...props} /> : null;
}

function WindowFrame({ title, width = 560, height = 560, fixedHeight = false, onClose, children }: WindowProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const moved = useRef(false);
  const drag = useRef<{ pointerId: number; x: number; y: number; left: number; top: number } | null>(null);

  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current!;
    const previousFocus = document.activeElement as HTMLElement | null;
    dialog.showModal();
    const clamp = (left: number, top: number) => {
      const viewport = window.visualViewport;
      const viewportWidth = viewport?.width ?? window.innerWidth;
      const viewportHeight = viewport?.height ?? window.innerHeight;
      const offsetX = viewport?.offsetLeft ?? 0;
      const offsetY = viewport?.offsetTop ?? 0;
      dialog.style.width = `${Math.max(1, Math.min(width, viewportWidth - 16))}px`;
      const maxHeight = Math.max(1, Math.min(height, viewportHeight - 16));
      dialog.style.height = fixedHeight ? `${maxHeight}px` : 'auto';
      dialog.style.maxHeight = `${maxHeight}px`;
      if (frameRef.current) frameRef.current.style.maxHeight = `${Math.max(1, maxHeight - 2)}px`;
      const bounds = dialog.getBoundingClientRect();
      dialog.style.left = `${Math.max(offsetX + 8, Math.min(left, offsetX + viewportWidth - bounds.width - 8))}px`;
      dialog.style.top = `${Math.max(offsetY + 8, Math.min(top, offsetY + viewportHeight - bounds.height - 8))}px`;
    };
    const bounds = dialog.getBoundingClientRect();
    clamp((window.innerWidth - bounds.width) / 2, (window.innerHeight - bounds.height) / 2);
    const handleResize = () => {
      const rect = dialog.getBoundingClientRect();
      const viewport = window.visualViewport;
      clamp(
        moved.current ? rect.left : (viewport?.offsetLeft ?? 0) + ((viewport?.width ?? window.innerWidth) - rect.width) / 2,
        moved.current ? rect.top : (viewport?.offsetTop ?? 0) + ((viewport?.height ?? window.innerHeight) - rect.height) / 2,
      );
    };
    const observer = new ResizeObserver(handleResize);
    observer.observe(dialog);
    window.addEventListener('resize', handleResize);
    window.visualViewport?.addEventListener('resize', handleResize);
    window.visualViewport?.addEventListener('scroll', handleResize);
    return () => {

      observer.disconnect();
      window.removeEventListener('resize', handleResize);
      window.visualViewport?.removeEventListener('resize', handleResize);
      window.visualViewport?.removeEventListener('scroll', handleResize);
      dialog.close();
      previousFocus?.focus();
    };
  }, [width, height, fixedHeight]);

  return createPortal(
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={event => { event.preventDefault(); event.stopPropagation(); onClose(); }}
      onKeyDown={event => { if (event.key === 'Escape') event.stopPropagation(); }}
      className="fixed m-0 overflow-hidden rounded-xl border border-gray-300 bg-white p-0 text-gray-900 shadow-2xl backdrop:bg-transparent dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100"
      style={{ width: `min(${width}px, calc(100dvw - 16px))`, height: fixedHeight ? `min(${height}px, calc(100dvh - 16px))` : 'auto', right: 'auto', bottom: 'auto', maxWidth: 'none', maxHeight: `min(${height}px, calc(100dvh - 16px))`, resize: 'none' }}
    >
      <div ref={frameRef} className={`flex min-h-0 flex-col ${fixedHeight ? 'h-full' : ''}`} style={{ maxHeight: `min(${height - 2}px, calc(100dvh - 18px))` }}>
        <header
          className="flex shrink-0 cursor-grab touch-none select-none items-center justify-between border-b border-gray-200 bg-gray-100 pl-4 active:cursor-grabbing dark:border-gray-700 dark:bg-gray-900"
          onPointerDown={event => {
            if (event.button !== 0 || (event.target as HTMLElement).closest('button')) return;
            moved.current = true;
            const rect = dialogRef.current!.getBoundingClientRect();
            drag.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, left: rect.left, top: rect.top };
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={event => {
            const start = drag.current;
            const dialog = dialogRef.current;
            if (!start || !dialog || start.pointerId !== event.pointerId) return;
            const rect = dialog.getBoundingClientRect();
            const viewport = window.visualViewport;
            const minX = (viewport?.offsetLeft ?? 0) + 8;
            const minY = (viewport?.offsetTop ?? 0) + 8;
            dialog.style.left = `${Math.max(minX, Math.min(start.left + event.clientX - start.x, minX + (viewport?.width ?? window.innerWidth) - rect.width - 16))}px`;
            dialog.style.top = `${Math.max(minY, Math.min(start.top + event.clientY - start.y, minY + (viewport?.height ?? window.innerHeight) - rect.height - 16))}px`;
          }}
          onPointerUp={event => {
            drag.current = null;
            if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
          }}
          onPointerCancel={() => { drag.current = null; }}
          onLostPointerCapture={() => { drag.current = null; }}
        >
          <h1 id={titleId} title={title} className="m-0 truncate text-sm font-semibold">{title}</h1>
          <button type="button" autoFocus aria-label={`Закрыть: ${title}`} onClick={onClose} className="h-10 w-12 shrink-0 cursor-pointer text-xl hover:bg-red-600 hover:text-white">×</button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
      </div>
    </dialog>, document.body,
  );
}
