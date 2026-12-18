'use client';

import { useState, useTransition } from 'react';
import { notify } from '@/lib/notifications';
import { saveTaskDependency } from '../../actions/taskDependencies';
import { dependencyLabels, type DependencyType, type TaskDependency } from '../../taskDependencies';

export interface TaskDependenciesTabProps {
  projectId: number;
  taskId: number;
  tasks: { id: number; taskName: string }[];
  dependencies: TaskDependency[];
  onChanged: () => Promise<void>;
  onOpenTask: (id: number) => void;
}

export default function TaskDependenciesTab({ projectId, taskId, tasks, dependencies, onChanged, onOpenTask }: TaskDependenciesTabProps) {
  const [search, setSearch] = useState('');
  const [predecessorId, setPredecessorId] = useState(0);
  const [type, setType] = useState<DependencyType>('FS');
  const [isPending, startTransition] = useTransition();
  const incoming = dependencies.filter(link => link.successorId === taskId);
  const outgoing = dependencies.filter(link => link.predecessorId === taskId);
  const term = search.trim().toLowerCase().replace(/^#/, '');
  const matches = tasks.filter(task => task.id !== taskId && (
    String(task.id).includes(term) || task.taskName.toLowerCase().includes(term)
  ));

  const save = (id: number, dependencyType: DependencyType | null) => {
    startTransition(async () => {
      try {
        const result = await saveTaskDependency(projectId, id, taskId, dependencyType);
        if (result.error) {
          notify(result.error);
          return;
        }
        await onChanged();
        notify(dependencyType ? 'Связь сохранена' : 'Связь удалена', 'success');
      } catch {
        notify('Не удалось обновить связи задач');
      }
    });
  };

  const field = 'rounded-md border border-slate-300 bg-white px-2 py-1.5 dark:border-slate-600 dark:bg-slate-800';
  return (
    <div className="space-y-4 text-sm text-slate-800 dark:text-slate-100">
      <form className="flex flex-col items-start gap-2" onSubmit={event => {
        event.preventDefault();
        if (predecessorId && matches.some(task => task.id === predecessorId)) save(predecessorId, type);
      }}>
        <label className="flex w-full flex-col gap-1">
          Найти предшественника
          <input className={field} value={search} onChange={event => {
            setSearch(event.target.value);
            setPredecessorId(0);
          }} placeholder="Номер или название задачи" />
        </label>
        <select aria-label="Задача-предшественник" className={`w-full ${field}`} value={predecessorId} onChange={event => setPredecessorId(Number(event.target.value))}>
          <option value={0}>Выберите задачу</option>
          {matches.map(task => <option key={task.id} value={task.id}>#{task.id} {task.taskName}</option>)}
        </select>
        <select aria-label="Тип зависимости" className={field} value={type} onChange={event => setType(event.target.value === 'SS' ? 'SS' : 'FS')}>
          <option value="FS">После завершения (FS)</option>
          <option value="SS">После начала (SS)</option>
        </select>
        <button type="submit" className={`${field} hover:bg-slate-100 disabled:opacity-50 dark:hover:bg-slate-700`} disabled={isPending || !predecessorId}>
          Сохранить связь
        </button>
      </form>

      <section>
        <h3 className="mb-1 font-semibold">Предшественники</h3>
        {incoming.length === 0 && <p className="text-slate-500 dark:text-slate-400">Связей нет</p>}
        <ul className="space-y-2">
          {incoming.map(link => (
            <li key={link.predecessorId} className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <span className={link.blocked ? 'font-medium text-amber-800 dark:text-amber-300' : ''}>
                {dependencyLabels[link.dependencyType]} · {link.blocked ? 'Ожидание' : 'Условие выполнено'}
              </span>
              <button type="button" className="cursor-pointer text-left underline-offset-2 hover:underline" onClick={() => onOpenTask(link.predecessorId)}>
                #{link.predecessorId} {link.predecessorName}
              </button>
              <button type="button" className="ml-auto cursor-pointer text-xs text-slate-600 hover:underline disabled:opacity-50 dark:text-slate-300"
                disabled={isPending} onClick={() => save(link.predecessorId, null)}>Удалить связь</button>
            </li>
          ))}
        </ul>
      </section>
      {outgoing.length > 0 && (
        <section>
          <h3 className="mb-1 font-semibold">Зависимые задачи</h3>
          <ul className="space-y-2">
            {outgoing.map(link => (
              <li key={link.successorId}>
                <button type="button" className="cursor-pointer text-left hover:underline" onClick={() => onOpenTask(link.successorId)}>
                  #{link.successorId} {link.successorName}
                </button>
                <span className="ml-2 text-slate-500 dark:text-slate-400">{dependencyLabels[link.dependencyType]}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
