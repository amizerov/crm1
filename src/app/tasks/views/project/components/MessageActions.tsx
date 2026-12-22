'use client';

import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { notify } from '@/lib/notifications';
import styles from './Discussion.module.css';

interface MessageActionsProps {
  own: boolean;
  disabled: boolean;
  text: string;
  onReply: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  onContinue?: () => void;
  onSelect?: () => void;
}

function ActionIcon({ type }: { type: 'reply' | 'copy' | 'edit' | 'delete' | 'continue' | 'select' }) {
  return <svg className="size-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {type === 'reply' && <path d="m9 10 5-5M9 10l5 5M9 10h7a5 5 0 0 1 5 5v4" />}
    {type === 'copy' && <><rect x="8" y="8" width="12" height="13" rx="2" /><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h3" /></>}
    {type === 'edit' && <><path d="M12 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7" /><path d="m17 3 4 4-10 10-5 1 1-5L17 3Z" /></>}
    {type === 'delete' && <><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7" /></>}
    {type === 'continue' && <path d="M4 5h16v11H9l-5 4zm5 5h6m-3-3v6" />}
    {type === 'select' && <><rect x="4" y="4" width="16" height="16" rx="3" /><path d="m8 12 3 3 5-6" /></>}
  </svg>;
}

export default function MessageActions({ own, disabled, text, onReply, onEdit, onDelete, onContinue, onSelect }: MessageActionsProps) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const id = useId();

  const close = (restoreFocus = true) => {
    menu.current?.hidePopover();
    setOpen(false);
    if (restoreFocus) trigger.current?.focus();
  };

  useLayoutEffect(() => {
    if (!open || !menu.current || !trigger.current) return;
    const panel = menu.current;
    panel.showPopover();
    const anchor = trigger.current.getBoundingClientRect();
    const bounds = panel.getBoundingClientRect();
    const preferred = own ? anchor.left - bounds.width - 8 : anchor.right + 8;
    const alternate = own ? anchor.right + 8 : anchor.left - bounds.width - 8;
    const left = preferred >= 8 && preferred + bounds.width <= window.innerWidth - 8 ? preferred : alternate;
    panel.style.left = `${Math.max(8, Math.min(left, window.innerWidth - bounds.width - 8))}px`;
    panel.style.top = `${Math.max(8, Math.min(anchor.top, window.innerHeight - bounds.height - 8))}px`;
    panel.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();

    const dismiss = (event: Event) => {
      if (event.target instanceof Node && panel.contains(event.target)) return;
      panel.hidePopover();
      setOpen(false);
    };
    window.addEventListener('resize', dismiss);
    window.addEventListener('scroll', dismiss, true);
    return () => {
      window.removeEventListener('resize', dismiss);
      window.removeEventListener('scroll', dismiss, true);
    };
  }, [open, own]);

  const items = [
    { label: 'Ответить', icon: 'reply' as const, action: onReply, disabled },
    ...(text ? [{ label: 'Скопировать текст', icon: 'copy' as const, disabled: false, action: async () => {
      try { await navigator.clipboard.writeText(text); }
      catch { notify('Не удалось скопировать текст сообщения', 'error'); }
    } }] : []),
    ...(onEdit ? [{ label: 'Редактировать', icon: 'edit' as const, action: onEdit, disabled }] : []),
    ...(onContinue ? [{ label: 'Продолжить в отдельном обсуждении', icon: 'continue' as const, action: onContinue, disabled }] : []),
    ...(onSelect ? [{ label: 'Выбрать для переноса', icon: 'select' as const, action: onSelect, disabled }] : []),
    ...(onDelete ? [{ label: 'Удалить сообщение', icon: 'delete' as const, action: onDelete, disabled }] : []),
  ];

  const handleKeys = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); return; }
    if (event.key === 'Tab') { close(); return; }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1
      : (current + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
    buttons[next]?.focus();
  };

  const circle = 'grid size-7 shrink-0 cursor-pointer place-items-center rounded-full bg-sky-600/80 text-white shadow-sm transition-colors hover:bg-sky-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:opacity-50';
  return <>
    <div className={`${styles.messageActions} mt-1 flex shrink-0 items-center gap-1 self-start ${own ? 'flex-row-reverse' : ''}`} data-open={open}>
      <button type="button" title="Ответить" aria-label="Ответить на сообщение" className={circle} onClick={onReply} disabled={disabled}><ActionIcon type="reply" /></button>
      <button ref={trigger} type="button" data-message-menu-trigger title="Действия с сообщением" aria-label="Действия с сообщением" aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined}
        className={circle} disabled={disabled} onClick={() => open ? close() : setOpen(true)}
        onKeyDown={event => { if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); setOpen(true); } }}>
        <svg className="size-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="4" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="12" cy="20" r="2" /></svg>
      </button>
    </div>
    {open && createPortal(
      <div ref={menu} id={id} role="menu" aria-label="Действия с сообщением" popover="auto" onKeyDown={handleKeys}
        onToggle={event => { if ((event.nativeEvent as ToggleEvent).newState === 'closed') setOpen(false); }}
        style={{ position: 'fixed', inset: 'auto', margin: 0 }}
        className="w-64 max-w-[calc(100dvw-16px)] max-h-[calc(100dvh-16px)] overflow-y-auto rounded-xl border border-gray-200 bg-white p-1.5 text-gray-800 shadow-xl dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100">
        {items.map((item, index) => <button key={`${item.icon}-${index}`} type="button" role="menuitem" disabled={item.disabled}
          onClick={() => { close(); void item.action(); }}
          className={`flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm outline-none transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${item.icon === 'delete' ? 'text-red-600 hover:bg-red-50 focus-visible:bg-red-50 dark:text-red-400 dark:hover:bg-red-950 dark:focus-visible:bg-red-950' : 'hover:bg-gray-100 focus-visible:bg-gray-100 dark:hover:bg-gray-700 dark:focus-visible:bg-gray-700'}`}>
          <ActionIcon type={item.icon} /><span className="min-w-0 break-words">{item.label}</span>
        </button>)}
      </div>, document.body,
    )}
  </>;
}
