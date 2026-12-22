'use client';

import { useId, useRef, useState } from 'react';
import { notify } from '@/lib/notifications';
import { assignProjectDiscussionToTask, renameProjectDiscussion, type ProjectDiscussion } from '../actions/projectDiscussions';
import { discussionTitleMaxLength, projectDiscussionPath } from '../discussionLinks';
import DiscussionFormDialog, { discussionFieldClass } from './DiscussionFormDialog';
import styles from './Discussion.module.css';

const itemClass = 'flex min-w-0 items-center gap-3 rounded-lg px-3 py-2 text-left text-sm transition-colors';
const itemColor = (active: boolean) => active
  ? 'bg-gray-500 text-white'
  : 'text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-700';

export interface DiscussionNavigationProps {
  projectId: number;
  discussions: ProjectDiscussion[];
  tasks: { id: number; taskName: string }[];
  activeId: number | 'draft' | undefined;
  generalActive: boolean;
  onOpen: (id: number | null) => void;
  onNew: () => void;
  onChanged: () => void;
}

export default function DiscussionNavigation({
  projectId, discussions, tasks, activeId, generalActive, onOpen, onNew, onChanged,
}: DiscussionNavigationProps) {
  const [dialog, setDialog] = useState<{ type: 'rename' | 'link'; topic: ProjectDiscussion } | null>(null);
  const [menuTopic, setMenuTopic] = useState<ProjectDiscussion | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  const eligibleTasks = tasks.filter(task => !discussions.some(topic => topic.taskIds.includes(task.id)));

  return (
    <nav aria-label="Обсуждения проекта" className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-1">
        <button type="button" onClick={() => onOpen(null)} aria-current={generalActive ? 'page' : undefined}
          className={`${itemClass} ${itemColor(generalActive)} flex-1`}>
          <svg className="size-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
          </svg>
          Обсуждение
        </button>
        <button type="button" onClick={onNew} aria-label="Новое обсуждение" title="Новое обсуждение"
          className={`grid size-8 shrink-0 place-items-center rounded-lg text-xl leading-none ${itemColor(activeId === 'draft')}`}>+</button>
      </div>
      {discussions.length > 0 && (
        <ul className={`${styles.discussionList} mt-1 min-h-0 space-y-0.5 overflow-x-hidden overflow-y-auto pl-4`}>
          {discussions.map(topic => (
            <li key={topic.id} className="group/topic flex min-w-0 items-center gap-1">
              <button type="button" onClick={() => onOpen(topic.id)} title={topic.title} aria-current={activeId === topic.id ? 'page' : undefined}
                className={`${itemClass} ${itemColor(activeId === topic.id)} flex-1`}>
                <span className="truncate">{topic.title}</span>
              </button>
              <button type="button" aria-label={`Действия: ${topic.title}`} title="Действия с обсуждением"
                aria-controls={menuId} aria-expanded={menuTopic?.id === topic.id}
                className="size-7 shrink-0 rounded text-gray-600 hover:bg-gray-100 group-hover/topic:opacity-100 group-focus-within/topic:opacity-100 pointer-fine:opacity-0 dark:text-gray-300 dark:hover:bg-gray-700"
                onClick={event => {
                  const menu = menuRef.current;
                  if (!menu) return;
                  if (menuTopic?.id === topic.id) { menu.hidePopover(); return; }
                  const anchor = event.currentTarget.getBoundingClientRect();
                  menu.showPopover();
                  menu.style.left = `${Math.max(4, Math.min(anchor.right - menu.offsetWidth, window.innerWidth - menu.offsetWidth - 4))}px`;
                  menu.style.top = `${anchor.bottom + menu.offsetHeight <= window.innerHeight ? anchor.bottom : Math.max(4, anchor.top - menu.offsetHeight)}px`;
                  setMenuTopic(topic);
                  menu.querySelector('button')?.focus();
                }}>⋯</button>
            </li>
          ))}
        </ul>
      )}
      <div ref={menuRef} id={menuId} popover="auto"
        onToggle={event => { if (event.newState === 'closed') setMenuTopic(null); }}
        className="fixed inset-auto m-0 w-48 max-w-[calc(100dvw-8px)] rounded-lg border border-gray-200 bg-white p-1 text-sm text-gray-900 shadow-lg dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100">
        {(['Переименовать', 'Привязать к задаче', 'Скопировать ссылку'] as const).map((label, index) => (
          <button type="button" key={label} className="block w-full rounded px-2 py-1.5 text-left hover:bg-gray-100 dark:hover:bg-gray-700"
            onClick={async () => {
              const topic = menuTopic;
              menuRef.current?.hidePopover();
              if (!topic) return;
              if (index < 2) {
                setDialog({ type: index === 0 ? 'rename' : 'link', topic });
                return;
              }
              try {
                await navigator.clipboard.writeText(new URL(projectDiscussionPath(topic.id), window.location.origin).href);
                notify('Ссылка скопирована', 'success');
              } catch { notify('Не удалось скопировать ссылку'); }
            }}>{label}</button>
        ))}
      </div>
      {dialog && (
        <DiscussionFormDialog
          title={dialog.type === 'rename' ? 'Переименовать обсуждение' : 'Привязать обсуждение к задаче'}
          submitLabel={dialog.type === 'rename' ? 'Сохранить' : 'Привязать'}
          onCancel={() => setDialog(null)}
          onSubmit={async data => {
            if (dialog.type === 'rename') {
              await renameProjectDiscussion(projectId, dialog.topic.id, String(data.get('title') ?? ''));
              notify('Название обновлено', 'success');
            } else {
              await assignProjectDiscussionToTask(projectId, Number(data.get('taskId')), dialog.topic.id);
              notify('Задача привязана', 'success');
            }
            onChanged();
          }}
        >
          {dialog.type === 'rename' ? (
            <label className="grid gap-1 text-sm">Название
              <input name="title" defaultValue={dialog.topic.title} maxLength={discussionTitleMaxLength} autoFocus required className={discussionFieldClass} />
            </label>
          ) : (
            <label className="grid gap-1 text-sm">Задача
              <select name="taskId" defaultValue="" required className={discussionFieldClass}>
                <option value="" disabled>{eligibleTasks.length ? 'Выберите задачу' : 'Нет свободных задач'}</option>
                {eligibleTasks.map(task => <option key={task.id} value={task.id}>#{task.id} {task.taskName}</option>)}
              </select>
            </label>
          )}
        </DiscussionFormDialog>
      )}
    </nav>
  );
}
