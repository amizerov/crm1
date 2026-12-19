'use client';

import { useEffect, useId, useRef, useState, useTransition, type ReactNode } from 'react';

const optionStyle = 'block w-full cursor-pointer rounded px-2.5 py-1.5 text-left text-sm hover:bg-slate-100 focus-visible:bg-slate-100 disabled:cursor-default disabled:opacity-40 dark:hover:bg-slate-700 dark:focus-visible:bg-slate-700';

function OptionsMenu({ label, children, onDismiss }: {
  label: string;
  children: (close: () => void) => ReactNode;
  onDismiss?: () => void;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const dismiss = (event: Event) => {
      if (event.target instanceof Node && panel.current?.contains(event.target)) return;
      panel.current?.hidePopover();
    };
    window.addEventListener('resize', dismiss);
    window.addEventListener('scroll', dismiss, true);
    return () => {
      window.removeEventListener('resize', dismiss);
      window.removeEventListener('scroll', dismiss, true);
    };
  }, [open]);

  const close = () => {
    panel.current?.hidePopover();
    trigger.current?.focus();
  };

  return (
    <>
      <button
        ref={trigger}
        type="button"
        popoverTarget={id}
        aria-label={label}
        title={label}
        className="grid size-8 shrink-0 cursor-pointer place-items-center rounded bg-slate-200 text-slate-700 hover:bg-slate-300 focus-visible:outline-2 focus-visible:outline-slate-500 dark:bg-slate-700 dark:text-slate-200 dark:hover:bg-slate-600"
        onMouseDown={event => event.stopPropagation()}
      >
        <svg className="size-4" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
          <circle cx="8" cy="3" r="1.25" /><circle cx="8" cy="8" r="1.25" /><circle cx="8" cy="13" r="1.25" />
        </svg>
      </button>
      <div
        ref={panel}
        id={id}
        popover="auto"
        aria-label={label}
        className="fixed inset-auto m-0 w-56 max-w-[calc(100dvw-16px)] rounded-md border border-slate-200 bg-white p-1 text-slate-800 shadow-lg dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
        onMouseDown={event => event.stopPropagation()}
        onKeyDown={event => {
          if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            close();
          }
        }}
        onBeforeToggle={event => {
          if ((event.nativeEvent as ToggleEvent).newState !== 'open' || !trigger.current) return;
          const anchor = trigger.current.getBoundingClientRect();
          const width = Math.min(224, window.innerWidth - 16);
          event.currentTarget.style.left = `${Math.max(8, Math.min(anchor.right - width, window.innerWidth - width - 8))}px`;
          event.currentTarget.style.top = `${anchor.bottom + 4}px`;
        }}
        onToggle={event => {
          const isOpen = (event.nativeEvent as ToggleEvent).newState === 'open';
          setOpen(isOpen);
          if (isOpen) event.currentTarget.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
          else onDismiss?.();
        }}
      >
        {children(close)}
      </div>
    </>
  );
}

export function BoardOptionsMenu({ showHidden, hasHidden, onToggle, isLoading, locked, onToggleLock, onAddColumn, canManage }: {
  showHidden: boolean;
  hasHidden: boolean;
  onToggle: () => void;
  isLoading: boolean;
  locked: boolean;
  onToggleLock: () => void;
  onAddColumn: (name: string) => Promise<boolean>;
  canManage: boolean;
}) {
  const [name, setName] = useState<string>();
  const [isAdding, startAdding] = useTransition();

  return (
    <OptionsMenu label="Настройки доски" onDismiss={() => setName(undefined)}>
      {close => name === undefined || locked || !canManage ? (
        <>
          {canManage && <button type="button" className={optionStyle} disabled={locked || isAdding}
            title={locked ? 'Сначала разблокируйте колонки' : undefined} onClick={() => setName('')}>
            Добавить колонку
          </button>}
          <button type="button" className={optionStyle} aria-pressed={showHidden} disabled={!hasHidden && !showHidden}
            onClick={() => { onToggle(); close(); }}>
            {showHidden ? '✓ ' : ''}Показать скрытые колонки
            {isLoading && <span className="block text-xs text-slate-500">Загрузка…</span>}
          </button>
          {canManage && <button type="button" className={optionStyle} onClick={() => { onToggleLock(); close(); }}>
            {locked ? 'Разблокировать колонки' : 'Заблокировать колонки'}
          </button>}
        </>
      ) : (
        <form className="space-y-2 p-2" onSubmit={event => {
          event.preventDefault();
          if (isAdding || !name.trim()) return;
          startAdding(async () => {
            if (await onAddColumn(name.trim())) close();
          });
        }}>
          <label className="block text-xs">
            Название колонки
            <input autoFocus className="mt-1 w-full rounded border border-slate-300 bg-transparent px-2 py-1 text-sm dark:border-slate-600"
              maxLength={150} value={name} onChange={event => setName(event.target.value)} disabled={isAdding} />
          </label>
          <button type="submit" className={optionStyle} disabled={isAdding || !name.trim()}>
            {isAdding ? 'Добавление…' : 'Добавить'}
          </button>
          <button type="button" className={optionStyle} disabled={isAdding} onClick={() => setName(undefined)}>Отмена</button>
        </form>
      )}
    </OptionsMenu>
  );
}

interface ColumnOptionsMenuProps {
  name: string;
  hidden: boolean;
  canMoveLeft: boolean;
  canMoveRight: boolean;
  onRename: (name: string) => void;
  onMove: (direction: -1 | 1) => void;
  onToggleHidden: () => void;
}

export default function ColumnOptionsMenu({ name, hidden, canMoveLeft, canMoveRight, onRename, onMove, onToggleHidden }: ColumnOptionsMenuProps) {
  const [draft, setDraft] = useState<string>();
  return (
    <OptionsMenu label={`Настройки колонки «${name}»`} onDismiss={() => setDraft(undefined)}>
      {close => draft === undefined ? (
        <>
          <button type="button" className={optionStyle} onClick={() => setDraft(name)}>Переименовать колонку</button>
          <button type="button" className={optionStyle} disabled={!canMoveLeft} onClick={() => { onMove(-1); close(); }}>Передвинуть влево</button>
          <button type="button" className={optionStyle} disabled={!canMoveRight} onClick={() => { onMove(1); close(); }}>Передвинуть вправо</button>
          <button type="button" className={optionStyle} onClick={() => { onToggleHidden(); close(); }}>
            {hidden ? 'Вернуть колонку' : 'Скрыть колонку'}
          </button>
        </>
      ) : (
        <form className="space-y-2 p-2" onSubmit={event => {
          event.preventDefault();
          if (!draft.trim()) return;
          onRename(draft);
          setDraft(undefined);
          close();
        }}>
          <label className="block text-xs">
            Название колонки
            <input autoFocus className="mt-1 w-full rounded border border-slate-300 bg-transparent px-2 py-1 text-sm dark:border-slate-600"
              maxLength={100} value={draft} onChange={event => setDraft(event.target.value)} />
          </label>
          <button type="submit" className={optionStyle} disabled={!draft.trim()}>Сохранить</button>
          <button type="button" className={optionStyle} onClick={() => setDraft(undefined)}>Отмена</button>
        </form>
      )}
    </OptionsMenu>
  );
}
