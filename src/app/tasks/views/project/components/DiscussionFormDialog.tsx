'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { notify } from '@/lib/notifications';

export const discussionFieldClass = 'w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100';

export default function DiscussionFormDialog({ title, children, submitLabel, onCancel, onSubmit }: {
  title: string;
  children: ReactNode;
  submitLabel: string;
  onCancel: () => void;
  onSubmit: (data: FormData) => Promise<void>;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const labelId = useId();
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => { dialog?.close(); };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={labelId}
      onCancel={event => {
        event.preventDefault();
        if (!pending) onCancel();
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-xl border border-gray-200 bg-white p-4 text-gray-900 shadow-xl backdrop:bg-black/30 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
    >
      <form className="grid gap-3" onSubmit={async event => {
        event.preventDefault();
        if (pending) return;
        const data = new FormData(event.currentTarget);
        setPending(true);
        try {
          await onSubmit(data);
          onCancel();
        } catch (error) {
          notify(error instanceof Error ? error.message : 'Не удалось сохранить изменения');
        } finally {
          setPending(false);
        }
      }}>
        <h2 id={labelId} className="text-sm font-semibold">{title}</h2>
        <fieldset disabled={pending} className="grid min-w-0 gap-3">{children}</fieldset>
        <div className="flex flex-wrap justify-end gap-2 text-sm">
          <button type="button" disabled={pending} onClick={onCancel} className="rounded-md px-3 py-2 hover:bg-gray-100 dark:hover:bg-gray-700">Отмена</button>
          <button disabled={pending} className="rounded-md bg-blue-600 px-3 py-2 text-white hover:bg-blue-700 disabled:opacity-50">
            {pending ? 'Сохранение…' : submitLabel}
          </button>
        </div>
      </form>
    </dialog>
  );
}
