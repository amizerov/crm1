'use client';

import { Task } from '@/app/tasks/types';
import { TaskHistoryItem, markHistoryAsViewed, markAllHistoryAsViewed } from './actions/getTasksHistory';
import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { notify } from '@/lib/notifications';

interface InboxViewProps {
  tasks: Task[];
  currentUserId: number;
  tasksHistory: TaskHistoryItem[];
  tasksStatsMap: Map<number, { daysFromCreation: number; currentStatus: string }>;
  onOpenTask: (taskId: number) => Promise<void>;
}

export default function InboxView({ currentUserId, tasksHistory, onOpenTask }: InboxViewProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  
  // Сортируем историю по дате (новые сверху)
  const sortedHistory = [...tasksHistory].sort((a, b) => 
    new Date(b.dtc).getTime() - new Date(a.dtc).getTime()
  );

  // Обработчик "Прочитать все"
  const handleMarkAllAsRead = async () => {
    startTransition(async () => {
      await markAllHistoryAsViewed();
      router.refresh();
    });
  };

  return (
    <div className="h-full flex flex-col bg-white dark:bg-gray-900">
      {/* Header */}
      <div className="border-b border-gray-200 dark:border-gray-700 p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <svg 
              className="w-8 h-8 text-blue-500" 
              fill="none" 
              stroke="currentColor" 
              viewBox="0 0 24 24"
            >
              <path 
                strokeLinecap="round" 
                strokeLinejoin="round" 
                strokeWidth="2" 
                d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4" 
              />
            </svg>
            <div>
              <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">
                Входящие
              </h1>
              <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">
                Действия других пользователей в задачах, назначенных вам.
              </p>
            </div>
          </div>
          
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
                {sortedHistory.length} {sortedHistory.length === 1 ? 'запись' : 'записей'}
              </span>
              {sortedHistory.length > 0 && (
                <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-bold bg-blue-600 text-white">
                  {sortedHistory.length} новых
                </span>
              )}
            </div>
            {sortedHistory.length > 0 && (
              <button
                onClick={handleMarkAllAsRead}
                disabled={isPending}
                className="px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:bg-gray-400 rounded-lg transition-colors flex items-center gap-2 cursor-pointer"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
                Прочитать все
              </button>
            )}
          </div>
        </div>
      </div>

      {/* History List */}
      <div className="flex-1 overflow-y-auto p-4">
        {sortedHistory.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center">
            <div className="text-6xl mb-4">📭</div>
            <h3 className="text-lg font-medium text-gray-900 dark:text-gray-100 mb-2">
              Нет новых действий других пользователей в ваших задачах
            </h3>
          </div>
        ) : (
          <div className="overflow-hidden rounded-lg border border-gray-200 dark:border-gray-700">
            {sortedHistory.map(item => (
              <HistoryCard 
                key={item.id} 
                item={item} 
                currentUserId={currentUserId}
                onOpenTask={onOpenTask}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function HistoryCard({ 
  item, 
  currentUserId,
  onOpenTask,
}: { 
  item: TaskHistoryItem; 
  currentUserId: number;
  onOpenTask: (taskId: number) => Promise<void>;
}) {
  const router = useRouter();
  const [isOpening, startOpening] = useTransition();
  
  // Определяем, является ли это назначением текущему пользователю
  const isAssignedToMe = 
    (item.actionType === 'assigned' || item.actionType === 'executor_changed') && 
    item.executorUserId === currentUserId;
  
  // Определяем, является ли задача завершённой
  const isCompleted = 
    item.actionType === 'status_changed' && 
    /^(done|completed|выполнено|завершено)$/i.test(item.newValue || '');

  // Обработчик клика на карточку
  const handleClick = (e: React.MouseEvent) => {
    e.preventDefault();
    startOpening(async () => {
      try {
        await onOpenTask(item.taskId);
        await markHistoryAsViewed(item.id);
        router.refresh();
      } catch (error) {
        notify(error instanceof Error ? error.message : 'Не удалось открыть задачу', 'error');
      }
    });
  };

  // Иконка для типа действия
  const getActionIcon = () => {
    if (isAssignedToMe) return '👤';
    if (isCompleted) return '✅';
    
    switch (item.actionType) {
      case 'created': return '➕';
      case 'status_changed': return '🔄';
      case 'assigned':
      case 'executor_changed': return '👤';
      case 'priority_changed': return '⚡';
      case 'deadline_changed': return '📅';
      case 'startdate_changed': return '📅';
      case 'name_changed': return '✏️';
      case 'description_changed': return '📝';
      case 'document_added': return '📎';
      case 'document_deleted': return '🗑️';
      case 'comment_added': return '💬';
      case 'comment_edited': return '✏️';
      case 'comment_deleted': return '🗑️';
      case 'moved': return '↔️';
      case 'order_changed': return '🔀';
      case 'checklist_item_added': return '☑️';
      case 'checklist_item_completed': return '✔️';
      case 'checklist_item_uncompleted': return '⬜';
      case 'checklist_item_edited': return '✏️';
      case 'checklist_item_deleted': return '❌';
      case 'checklist_item_reordered': return '🔀';
      default: return '📌';
    }
  };

  // Форматирование времени
  const formatTime = (dateString: string) => {
    const date = new Date(dateString);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMins < 1) return 'только что';
    if (diffMins < 60) return `${diffMins} мин. назад`;
    if (diffHours < 24) return `${diffHours} ч. назад`;
    if (diffDays < 7) return `${diffDays} дн. назад`;
    
    return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={isOpening}
      className="w-full flex items-start gap-3 px-4 py-3 text-left border-b border-gray-200 dark:border-gray-700 hover:bg-blue-50 dark:hover:bg-gray-800 transition-colors cursor-pointer"
    >
      <span className="shrink-0 text-lg" aria-hidden="true">{getActionIcon()}</span>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span className="shrink-0 text-xs text-gray-500 dark:text-gray-400">#{item.taskId}</span>
          <span className="truncate text-sm font-medium text-gray-900 dark:text-gray-100" title={item.taskName}>
            {item.taskName}
          </span>
        </div>
        <p className="m-0 mt-0.5 text-sm text-gray-700 dark:text-gray-300 break-words">
          <span className="font-medium">{item.userFullName || item.userName || 'Пользователь'}</span>
          {' '}{item.description}
        </p>
        {item.projectName && (
          <span className="text-xs text-gray-500 dark:text-gray-400">{item.projectName}</span>
        )}
      </div>
      <time dateTime={item.dtc} title={new Date(item.dtc).toLocaleString('ru-RU')} className="shrink-0 text-xs text-gray-500 dark:text-gray-400">
        {formatTime(item.dtc)}
      </time>
    </button>
  );
}
