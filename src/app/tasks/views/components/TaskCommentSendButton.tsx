'use client';

import { useEffect, useId, useRef, useState, useTransition, type ReactNode } from 'react';
import { notify } from '@/lib/notifications';
import { getTaskCommentRecipients, sendTaskComment, sendSavedTaskComment, type CommentRecipient } from '../../actions/taskCommentEmail';

export default function TaskCommentSendButton({ taskId, comment, actionId, files, compact = false, disabled = false, onSendingChange, onSent, children }: {
  taskId: number;
  comment: string;
  actionId?: number;
  files?: readonly File[];
  compact?: boolean;
  disabled?: boolean;
  onSendingChange?: (sending: boolean) => void;
  onSent?: () => void | Promise<void>;
  children?: ReactNode;
}) {
  const [opened, setOpened] = useState(false);
  const [recipients, setRecipients] = useState<CommentRecipient[] | null>(null);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [sending, startTransition] = useTransition();
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const requestId = useRef(0);
  const id = useId();

  useEffect(() => () => { requestId.current++; }, []);

  useEffect(() => {
    if (!opened || sending) return;
    const closeOutside = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        requestId.current++;
        setOpened(false);
      }
    };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [opened, sending]);

  async function toggle() {
    const request = ++requestId.current;
    if (opened) { setOpened(false); return; }
    setOpened(true);
    setRecipients(null);
    try {
      const result = await getTaskCommentRecipients(taskId);
      if (request !== requestId.current) return;
      if ('error' in result) {
        notify(result.error);
        setOpened(false);
        return;
      }
      setRecipients(result.recipients);
      setSelectedIds(previous => previous.filter(userId => result.recipients.some(user => user.id === userId)));
    } catch {
      if (request !== requestId.current) return;
      notify('Не удалось загрузить участников проекта.');
      setOpened(false);
    }
  }

  function send() {
    if (sending || disabled || !comment.trim() || !selectedIds.length) return;
    onSendingChange?.(true);
    startTransition(async () => {
      try {
        const attachments = files?.length ? new FormData() : undefined;
        if (attachments) files?.forEach(file => attachments.append('files', file));
        const result = actionId === undefined
          ? await sendTaskComment(taskId, comment, selectedIds, attachments)
          : await sendSavedTaskComment(taskId, actionId, selectedIds);
        if ('error' in result) { notify(result.error); return; }
        setOpened(false);
        if (result.failed || !result.sent) {
          notify(`${actionId === undefined ? 'Комментарий сохранён. ' : ''}Писем отправлено: ${result.sent}, не доставлено: ${result.failed}.`);
        } else {
          notify(`${actionId === undefined ? 'Комментарий сохранён, писем' : 'Писем'} отправлено: ${result.sent}.`, 'success');
        }
        try { await onSent?.(); } catch { notify('Комментарий сохранён. Обновите список комментариев.'); }
      } catch {
        notify('Не удалось отправить комментарий.');
      } finally {
        onSendingChange?.(false);
      }
    });
  }

  const allSelected = !!recipients?.length && selectedIds.length === recipients.length;
  return <div ref={containerRef} className="relative" onKeyDown={event => {
    if (event.key === 'Escape' && !sending) {
      event.preventDefault();
      event.stopPropagation();
      requestId.current++;
      setOpened(false);
      buttonRef.current?.focus();
    }
  }}>
    <div className="flex items-center gap-2">
      <button ref={buttonRef} type="button" disabled={disabled || sending || !comment.trim()} onClick={toggle}
        aria-expanded={opened} aria-controls={id}
        title={comment.trim() ? 'Выбрать получателей письма' : 'Напишите комментарий для отправки'}
        className={compact
          ? 'shrink-0 cursor-pointer whitespace-nowrap rounded border border-blue-200 px-2 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-blue-700 dark:text-blue-300 dark:hover:bg-gray-700'
          : 'shrink-0 cursor-pointer whitespace-nowrap rounded bg-blue-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-blue-400'}>
        {sending ? 'Отправка…' : 'Отправить'} <span aria-hidden="true">▾</span>
      </button>
      {children}
    </div>
    {opened && <div id={id} role="dialog" aria-label="Получатели комментария"
      className={`${compact ? 'max-w-full' : 'absolute left-0 top-full z-30 max-w-[calc(100vw-4rem)]'} mt-2 w-72 rounded-lg border border-slate-300 bg-white p-3 text-sm shadow-lg dark:border-slate-600 dark:bg-gray-800`}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="font-semibold text-gray-900 dark:text-gray-100">Кому отправить письмо</span>
        <button type="button" aria-label="Закрыть выбор получателей" disabled={sending}
          className="cursor-pointer px-1 text-lg text-gray-500" onClick={() => { requestId.current++; setOpened(false); buttonRef.current?.focus(); }}>×</button>
      </div>
      {!recipients ? <p role="status">Загрузка участников…</p> : recipients.length ? <>
        <fieldset disabled={sending || disabled}>
          <legend className="sr-only">Участники проекта</legend>
          <label className="mb-2 flex cursor-pointer items-center gap-2 border-b border-slate-200 pb-2 dark:border-slate-600">
            <input type="checkbox" checked={allSelected} ref={element => { if (element) element.indeterminate = selectedIds.length > 0 && !allSelected; }}
              onChange={event => setSelectedIds(event.target.checked ? recipients.map(user => user.id) : [])} />
            <span>Всем участникам ({recipients.length})</span>
          </label>
          <div className="max-h-44 space-y-2 overflow-y-auto">
            {recipients.map(user => <label key={user.id} className="flex cursor-pointer items-start gap-2">
              <input type="checkbox" checked={selectedIds.includes(user.id)} className="mt-1 shrink-0"
                onChange={event => setSelectedIds(previous => event.target.checked ? [...previous, user.id] : previous.filter(value => value !== user.id))} />
              <span className="min-w-0 break-words text-gray-900 dark:text-gray-100">{user.name}<span className="block text-xs text-gray-500 dark:text-gray-400">{user.email}</span></span>
            </label>)}
          </div>
        </fieldset>
        <button type="button" onClick={send} disabled={sending || disabled || !selectedIds.length || !comment.trim()}
          className="mt-3 w-full cursor-pointer rounded bg-blue-600 px-3 py-2 font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50">
          {sending ? 'Отправка…' : `Отправить (${selectedIds.length})`}
        </button>
      </> : <p className="text-gray-600 dark:text-gray-300">Нет участников с подтверждённой почтой и доступом к задаче.</p>}
    </div>}
  </div>;
}
