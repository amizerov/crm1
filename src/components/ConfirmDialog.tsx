'use client';

import { useEffect, useRef, useId } from 'react';
import { createPortal } from 'react-dom';

interface ConfirmDialogProps {
  title: string;
  message: string;
  confirmLabel?: string;
  pending?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export default function ConfirmDialog({ title, message, confirmLabel, pending = false, onCancel, onConfirm }: ConfirmDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const messageId = useId();

  useEffect(() => {
    const dialog = ref.current;
    const previousFocus = document.activeElement as HTMLElement | null;
    dialog?.showModal();
    return () => { dialog?.close(); previousFocus?.focus(); };
  }, []);

  return createPortal(
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={messageId}
      onCancel={event => { event.preventDefault(); event.stopPropagation(); if (!pending) onCancel(); }}
      onKeyDown={event => { if (event.key === 'Escape') event.stopPropagation(); }}
      className="fixed inset-0 m-auto w-[calc(100%-32px)] max-w-[500px] max-h-[calc(100dvh-32px)] overflow-auto rounded-lg border border-gray-200 bg-white p-8 text-gray-900 shadow-xl backdrop:bg-black/50 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100"
    >
      <h3 id={titleId} className="m-0 mb-4 text-xl font-bold text-red-600 dark:text-red-400">{title}</h3>
      <p id={messageId} className="m-0 mb-6 break-words leading-relaxed text-gray-600 dark:text-gray-400">{message}</p>
      <div className="flex justify-end gap-3">
        <button type="button" autoFocus disabled={pending} onClick={onCancel} className="cursor-pointer rounded bg-gray-500 px-4 py-2 text-white transition-colors hover:bg-gray-600 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-gray-600 dark:hover:bg-gray-500">Отмена</button>
        <button type="button" disabled={pending} onClick={onConfirm} className="cursor-pointer rounded bg-red-600 px-4 py-2 text-white transition-colors hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-red-700 dark:hover:bg-red-600">{confirmLabel ?? (pending ? 'Удаление…' : 'Удалить')}</button>
      </div>
    </dialog>,
    document.body,
  );
}
