'use client';

import { useTransition } from 'react';
import { notify } from '@/lib/notifications';
import { moveTaskToRoot } from '../../actions/moveTaskToRoot';

export default function MoveTaskToRootButton({ taskId, parentId, onMoved }: {
  taskId: number;
  parentId: number;
  onMoved: () => void | Promise<void>;
}) {
  const [pending, startTransition] = useTransition();
  const label = pending ? 'Перенос…' : 'Перенести подзадачу на главную доску проекта как самостоятельную задачу';
  return <button type="button" disabled={pending}
    title={label}
    aria-label={label}
    aria-busy={pending}
    className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded border border-blue-200 text-blue-700 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-blue-700 dark:text-blue-300 dark:hover:bg-gray-700"
    onClick={() => startTransition(async () => {
      try {
        const result = await moveTaskToRoot(taskId, parentId);
        if (!result.success) { notify(result.error || 'Не удалось переместить задачу.'); return; }
        notify('Задача вынесена на верхний уровень.', 'success');
        try { await onMoved(); } catch { notify('Задача перенесена. Обновите доску.'); }
      } catch {
        notify('Не удалось вынести задачу на верхний уровень.');
      }
    })}>
    <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 19h12V5M11 10l5-5 5 5" />
    </svg>
  </button>;
}
