'use client';

import type { CSSProperties, MouseEvent } from 'react';
import { getContrastTextColor } from '@/lib/colorContrast';
import { getPriorityBadgeColor } from './taskUtils';
import { formatShortTaskDate } from '../../taskDates';
import DeadlineDate from '../../components/DeadlineDate';
import PriorityFire from '../../components/PriorityFire';
import { dependencyLabels, type TaskDependency } from '../../../taskDependencies';
import SubtaskProgress, { type SubtaskCounts } from '../../components/SubtaskProgress';

interface Task {
  id: number;
  parentId?: number;
  taskName: string;
  description?: string;
  statusId: number;
  priorityId?: number;
  startDate?: string;
  dedline?: string;
  executorId?: number;
  userId?: number;
  companyId?: number;
  dtc: string;
  dtu?: string;
  statusName: string;
  priorityName?: string;
  executorName?: string;
  typeId?: number;
  typeName?: string;
  typeColor?: string;
  level?: number;
  hasChildren?: boolean;
  orderInStatus?: number;
}

interface TaskCardProps {
  task: Task;
  isDragging: boolean;
  draggedTask?: Task | null;
  selectedTaskId?: number;
  isUpdating: boolean;
  onMouseDown: (e: MouseEvent, task: Task) => void;
  onClick: () => void;
  subtaskCounts?: SubtaskCounts;
  onOpenSubtasks?: () => void;
  today: number;
  isCompleted: boolean;
  blockers?: TaskDependency[];
}

export default function TaskCard({
  task,
  isDragging,
  draggedTask,
  selectedTaskId,
  isUpdating,
  onMouseDown,
  onClick,
  subtaskCounts,
  onOpenSubtasks,
  today,
  isCompleted,
  blockers
}: TaskCardProps) {
  const isDragged = isDragging && draggedTask?.id === task.id;
  const isSelected = selectedTaskId === task.id && !isDragged;

  // Определяем стиль карточки на основе типа задачи
  const getCardStyle = () => {
    const baseStyle = {
      borderRadius: '8px',
      padding: '10px',
      boxShadow: isSelected
        ? '0 12px 22px -8px rgba(0, 0, 0, 0.35)'
        : isCompleted
          ? '0 1px 2px rgba(0, 0, 0, 0.06)'
          : '0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.06)',
      border: '2px solid #e5e7eb', // Всегда серый бордер
      cursor: 'pointer',
      position: 'relative' as const,
      rotate: isSelected ? '3deg' : undefined,
      zIndex: isSelected ? 1 : undefined,
      userSelect: 'none' as const
    };

    if (isCompleted) {
      return { ...baseStyle, '--task-type-color': task.typeColor || undefined } as CSSProperties;
    }

    // Если есть тип задачи с цветом, используем его как фон
    if (task.typeColor) {
      return {
        ...baseStyle,
        backgroundColor: task.typeColor,
        color: getContrastTextColor(task.typeColor)
      };
    }

    // Стандартные стили без типа задачи
    return baseStyle;
  };

  const cardStyle = getCardStyle();
  const priorityName = isCompleted ? undefined : task.priorityName;
  const isCritical = priorityName === 'Караул';
  const activeBlockers = isCompleted ? undefined : blockers;
  const titlePadding = isUpdating
    ? isCritical ? 'pr-12' : isCompleted ? 'pr-5' : 'pr-10'
    : isCritical ? 'pr-7' : priorityName ? 'pr-5' : '';

  return (
    <div
      data-task-card="true"
      data-kanban-task-id={task.id}
      onMouseDown={(e) => onMouseDown(e, task)}
      onClick={onClick}
      style={cardStyle}
      className={`
        ${isCompleted
          ? 'bg-[color-mix(in_srgb,var(--task-type-color,#f3f4f6)_20%,#f3f4f6)] dark:bg-[color-mix(in_srgb,var(--task-type-color,#1f2937)_15%,#1f2937)]'
          : task.typeColor ? '' : 'bg-white dark:bg-gray-700'}
        motion-safe:transition-[background-color,box-shadow,border-color,opacity] motion-safe:duration-[350ms,200ms,200ms,200ms]
        hover:shadow-md
        ${
          isDragged
            ? 'opacity-30'
            : isSelected
              ? 'kanban-card-selected !border-blue-500 !border-4 ring-2 ring-blue-200 dark:ring-blue-800'
              : isUpdating
                ? '!border-green-500 !border-4 ring-2 ring-green-200 dark:ring-green-800'
                : 'hover:border-gray-400 dark:hover:border-gray-500'
        }
      `}
    >
      {isCritical ? (
        <span title="Приоритет: Караул" role="img" aria-label="Приоритет: Караул" className="absolute top-1 right-1.5">
          <PriorityFire className="size-7 text-lg" />
        </span>
      ) : priorityName && (
        <span
          title={`Приоритет: ${priorityName}`}
          aria-label={`Приоритет: ${priorityName}`}
          className="absolute top-2.5 right-2.5 h-3 w-3 rounded-full ring-2 ring-white shadow-sm"
          style={{ backgroundColor: getPriorityBadgeColor(priorityName) }}
        />
      )}

      {/* Индикатор обновления */}
      {isUpdating && (
        <div className={`absolute top-2 ${isCritical ? 'right-9' : isCompleted ? 'right-2' : 'right-7'}`}>
          <div className="w-4 h-4 border-2 border-green-500 border-t-transparent rounded-full animate-spin"></div>
        </div>
      )}
      
      {/* Название задачи */}
      <h4
        title={task.taskName}
        className={`m-0 mb-1.5 text-[13px] leading-[18px] font-medium line-clamp-3 break-words ${titlePadding} ${isCompleted ? 'text-gray-700 dark:text-gray-200' : task.typeColor ? '' : 'text-gray-900 dark:text-gray-100'}`}
      >
        {task.taskName}
      </h4>

      {/* Номер и исполнитель */}
      <div className={`flex items-center gap-2 text-[11px] leading-4 ${isCompleted || !task.typeColor ? 'text-gray-600 dark:text-gray-400' : ''}`}>
        <span className="shrink-0">#{task.id}</span>
        {isCompleted && (
          <span className="shrink-0 font-medium text-green-700 dark:text-green-300">
            <span aria-hidden="true">✓ </span>Завершена
          </span>
        )}
        {task.executorName && (
          <div className="ml-auto flex min-w-0 items-center gap-1" title={task.executorName}>
            <span>👤</span>
            <span className="truncate">{task.executorName}</span>
          </div>
        )}
      </div>

      {(task.startDate || task.dedline || onOpenSubtasks || Boolean(activeBlockers?.length)) && (
        <div className={`mt-1 flex flex-nowrap items-center gap-1 text-[10px] leading-3 ${isCompleted ? 'text-gray-600 dark:text-gray-400' : task.typeColor ? '' : 'text-gray-500 dark:text-gray-400'}`}>
          {(task.startDate || task.dedline) && (
            <div className="flex shrink-0 items-center gap-1 whitespace-nowrap tracking-tight tabular-nums">
              {task.startDate && (
                <span title="Начало работ">
                  <span className="sr-only">Начало работ </span>
                  <span className="font-semibold" aria-hidden="true">с </span>
                  {formatShortTaskDate(task.startDate)}
                </span>
              )}
              {task.dedline && (
                <DeadlineDate date={task.dedline} today={today} isCompleted={isCompleted}>
                  <span className="sr-only">Дедлайн </span>
                  <span className="font-semibold" aria-hidden="true">до </span>
                  {formatShortTaskDate(task.dedline)}
                </DeadlineDate>
              )}
            </div>
          )}
          {Boolean(activeBlockers?.length) && (
            <span className="min-w-0 truncate font-medium text-amber-800 dark:text-amber-300"
              title={activeBlockers?.map(link => `${dependencyLabels[link.dependencyType]} #${link.predecessorId} ${link.predecessorName}`).join(', ')}>
              Ждёт {activeBlockers?.map(link => `#${link.predecessorId}`).join(', ')}
            </span>
          )}
          {onOpenSubtasks && (
            <SubtaskProgress counts={subtaskCounts} onOpen={onOpenSubtasks} className="ml-auto" />
          )}
        </div>
      )}
    </div>
  );
}
