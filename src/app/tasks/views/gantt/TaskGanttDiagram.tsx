'use client';

import { useConfirmation } from '@/components/ConfirmationProvider';
import { useMemo, useState, useTransition, useEffect } from 'react';
import dynamic from 'next/dynamic';
import { StatusTask } from '@/app/projects/actions/statusActions';
import { ViewMode } from './types/public-types';
import { updateTaskDates, updateTaskProgress, deleteTask } from './actions';
import TimeScaleControls from './components/TimeScaleControls';
import { buildGanttRows } from './ganttRows';
import type { TaskDependency } from '../../taskDependencies';
import { notify } from '@/lib/notifications';

// Хук для определения темы
function useTheme() {
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    const checkTheme = () => {
      setIsDark(document.documentElement.classList.contains('dark'));
    };

    // Проверяем тему при монтировании
    checkTheme();

    // Следим за изменениями темы
    const observer = new MutationObserver(checkTheme);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class']
    });

    return () => observer.disconnect();
  }, []);

  return isDark;
}

// Динамический импорт Gantt компонента
const GanttChart = dynamic(() => import('./GanttChart'), {
  ssr: false,
  loading: () => (
    <div className="flex items-center justify-center h-full bg-white dark:bg-gray-900">
      <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500"></div>
    </div>
  ),
});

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
  projectId?: number;
  dtc: string;
  dtu?: string;
  statusName: string;
  priorityName?: string;
  executorName?: string;
  level?: number;
  hasChildren?: boolean;
  orderInStatus?: number;
}

interface TaskGanttDiagramProps {
  tasks: Task[];
  statuses: StatusTask[];
  onTaskClick?: (task: Task) => void;
  isPending?: boolean;
  companyId?: number;
  projectId?: number;
  onTaskCreated?: () => void;
  selectedTaskId?: number;
  onTaskDeleted?: (taskId: number) => void;
  currentUserId?: number;
  dependencies: TaskDependency[];
  expandedParentId?: number;
  completedStatuses: ReadonlySet<number>;
}

export default function TaskGanttDiagram({
  tasks,
  statuses,
  onTaskClick,
  isPending = false,
  companyId,
  projectId,
  onTaskCreated,
  selectedTaskId,
  onTaskDeleted,
  currentUserId,
  dependencies,
  expandedParentId,
  completedStatuses
}: TaskGanttDiagramProps) {
  const requestConfirmation = useConfirmation();
  const [isUpdating, startTransition] = useTransition();
  const [viewMode, setViewMode] = useState<ViewMode>(ViewMode.Day);
  const [availableHeight, setAvailableHeight] = useState(0);
  const [showTaskList, setShowTaskList] = useState(true);
  const [expandedRows, setExpandedRows] = useState(() => new Map<number, boolean>());
  const isDark = useTheme(); // Добавляем определение темы

  // Восстанавливаем сохранённый масштаб и состояние списка задач при загрузке
  useEffect(() => {
    try {
      const savedViewMode = localStorage.getItem('gantt_view_mode') as ViewMode;
      if (savedViewMode && Object.values(ViewMode).includes(savedViewMode)) {
        setViewMode(savedViewMode);
      }

      const savedShowTaskList = localStorage.getItem('gantt_show_task_list');
      if (savedShowTaskList !== null) {
        setShowTaskList(savedShowTaskList === 'true');
      }
    } catch (error) {
      console.warn('Не удалось загрузить сохранённые настройки:', error);
    }
  }, []);

  // Рассчитываем доступную высоту для Gantt диаграммы
  useEffect(() => {
    const updateHeight = () => {
      const container = document.getElementById('gantt-container');
      if (container) {
        const rect = container.getBoundingClientRect();
        // В полноэкранном режиме используем всю доступную высоту контейнера
        // В обычном режиме также используем доступную высоту (уже ограничена в TaskViewLayout)
        setAvailableHeight(rect.height);
      }
    };

    // Обновляем высоту сразу и при изменении размера окна
    updateHeight();
    window.addEventListener('resize', updateHeight);
    
    // ResizeObserver для отслеживания изменений размера контейнера
    const container = document.getElementById('gantt-container');
    let resizeObserver: ResizeObserver | null = null;
    
    if (container) {
      resizeObserver = new ResizeObserver(() => {
        updateHeight();
      });
      resizeObserver.observe(container);
    }
    
    // Также обновляем при смене режима (небольшая задержка для завершения анимации)
    const timeoutId = setTimeout(updateHeight, 150);
    
    return () => {
      window.removeEventListener('resize', updateHeight);
      if (resizeObserver) {
        resizeObserver.disconnect();
      }
      clearTimeout(timeoutId);
    };
  }, []); // Убираем зависимости, так как они могут вызывать лишние пересчеты

  // Функция для переключения отображения списка задач
  const toggleTaskList = () => {
    const newShowTaskList = !showTaskList;
    setShowTaskList(newShowTaskList);
    localStorage.setItem('gantt_show_task_list', newShowTaskList.toString());
  };

  // Функция для определения оптимальной ширины колонки в зависимости от масштаба
  const getColumnWidth = (mode: ViewMode): number => {
    switch (mode) {
      case ViewMode.Hour:
        return 30;
      case ViewMode.QuarterDay:
        return 60;
      case ViewMode.HalfDay:
        return 80;
      case ViewMode.Day:
        return 65;
      case ViewMode.Week:
        return 100;
      case ViewMode.Month:
        return 120;
      case ViewMode.QuarterYear:
        return 160;
      case ViewMode.Year:
        return 200;
      default:
        return 65;
    }
  };

  // Преобразуем Task[] в формат GanttTask[]
  const ganttTasks = useMemo(() => {
    const expanded = new Set<number>();
    const tasksById = new Map(tasks.map(task => [task.id, task]));
    let parentId = expandedParentId;
    while (parentId && !expanded.has(parentId)) {
      expanded.add(parentId);
      parentId = tasksById.get(parentId)?.parentId;
    }
    for (const [id, open] of expandedRows) {
      if (open) expanded.add(id);
      else expanded.delete(id);
    }
    const completed = new Set(tasks.filter(task => completedStatuses.has(task.statusId)).map(task => task.id));
    const maxStep = Math.max(1, ...statuses.map(status => status.stepOrder));
    return buildGanttRows(tasks, dependencies, expanded, completed, task => {
      if (completed.has(task.id)) return 100;
      const status = statuses.find(item => item.id === task.statusId);
      return status ? Math.min(99, Math.round((status.stepOrder / maxStep) * 100)) : 0;
    }, task => ({
      backgroundColor: completed.has(task.id) ? (isDark ? '#64748b' : '#cbd5e1') : getStatusColor(task.statusId, statuses),
      backgroundSelectedColor: getStatusColor(task.statusId, statuses, 0.8),
      progressColor: completed.has(task.id) ? (isDark ? '#64748b' : '#cbd5e1') : '#10b981',
      progressSelectedColor: '#059669',
    }));
  }, [tasks, statuses, dependencies, expandedParentId, expandedRows, completedStatuses, isDark]);

  if (isPending) {
    return (
      <div className="flex items-center justify-center h-full bg-white dark:bg-gray-900">
        <div className="flex flex-col items-center gap-3">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500"></div>
          <p className="text-sm text-gray-600 dark:text-gray-400">Загрузка задач...</p>
        </div>
      </div>
    );
  }

  // Если нет задач с датами
  if (ganttTasks.length === 0) {
    return <p className="p-6 text-center text-sm text-slate-500">Нет задач для отображения</p>;
  }

  return (
    <div className="h-full flex flex-col bg-white dark:bg-gray-900">
      {/* Панель управления */}
      <div className="flex-shrink-0 border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 px-4 py-3">
        <div className="flex items-center justify-between flex-wrap gap-3">
          
          <button
            onClick={toggleTaskList}
            className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors cursor-pointer
                      bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300 border 
                      border-gray-300 dark:border-gray-600 hover:bg-gray-200 dark:hover:bg-gray-600'`}
            title={showTaskList ? 'Скрыть список задач' : 'Показать список задач'}
          >
            {showTaskList ? 'Скрыть' : 'Показать'}
          </button>

          <div className="flex items-center gap-4">           
            {ganttTasks.length > 0 && (
              <div className="hidden sm:flex items-center gap-3 text-xs text-gray-500 dark:text-gray-400">
                <span>👥 Компания ID: {companyId || 'Все'}</span>
                <span>📍 Проект ID: {projectId || 'Все'}</span>
              </div>
            )}
          </div>
          
          <TimeScaleControls
            currentViewMode={viewMode}
            onViewModeChange={setViewMode}
          />
          

        </div>
      </div>

      {/* Диаграмма Ганта */}
      <div className="flex-1 overflow-hidden" id="gantt-container">
        <GanttChart
          tasks={ganttTasks}
          viewMode={viewMode}
          locale="ru-RU"
          ganttHeight={availableHeight > 70 ? availableHeight - 70 : 0}
          columnWidth={getColumnWidth(viewMode)}
          listCellWidth={showTaskList ? "155px" : ""}
          rowHeight={50}
          barCornerRadius={4}
          fontFamily="var(--font-inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif)"
          fontSize="14px"
          // Цвета адаптированные для темной/светлой темы
          todayColor={isDark ? "rgba(59, 130, 246, 0.2)" : "rgba(59, 130, 246, 0.1)"}
          barProgressColor={isDark ? "#60a5fa" : "#3b82f6"}
          barProgressSelectedColor={isDark ? "#3b82f6" : "#1d4ed8"}
          barBackgroundColor={isDark ? "#4b5563" : "#e5e7eb"}
          barBackgroundSelectedColor={isDark ? "#374151" : "#d1d5db"}
          projectProgressColor={isDark ? "#10b981" : "#059669"}
          projectProgressSelectedColor={isDark ? "#059669" : "#047857"}
          projectBackgroundColor={isDark ? "#f59e0b" : "#f59e0b"}
          projectBackgroundSelectedColor={isDark ? "#d97706" : "#d97706"}
          milestoneBackgroundColor={isDark ? "#f59e0b" : "#f59e0b"}
          milestoneBackgroundSelectedColor={isDark ? "#d97706" : "#d97706"}
          arrowColor={isDark ? "#9ca3af" : "#6b7280"}
          onExpanderClick={task => setExpandedRows(current => new Map(current).set(Number(task.id), !task.hideChildren))}
          onSelect={(task, selected) => {
            if (!selected) return;
            const original = tasks.find(item => String(item.id) === task.id);
            if (original) onTaskClick?.(original);
          }}
          // Callbacks
          onDoubleClick={(task) => {
            const originalTask = tasks.find(t => String(t.id) === task.id);
            if (originalTask && onTaskClick) {
              onTaskClick(originalTask);
            }
          }}
          onDateChange={async (task, children) => {
            const taskId = parseInt(task.id);
            const startDate = task.start.toISOString().split('T')[0];
            const dedline = task.end.toISOString().split('T')[0];
            
            console.log('📅 Date changed:', { taskId, startDate, dedline });
            
            startTransition(async () => {
              const result = await updateTaskDates(taskId, startDate, dedline);
              
              if (result.success) {
                console.log('✅ Dates saved successfully');
              } else {
                console.error('❌ Failed to save dates:', result.error);
                alert('Ошибка сохранения дат: ' + result.error);
              }
            });
          }}
          onProgressChange={async task => {
            const result = await updateTaskProgress(Number(task.id), task.progress, statuses);
            if (!result.success) {
              if (result.dependencyBlocked) notify(result.error);
              else alert('Ошибка сохранения прогресса: ' + result.error);
              return false;
            }
            await onTaskCreated?.();
            return true;
          }}
          onDelete={async (task) => {
            const taskId = parseInt(task.id);
            const confirmed = await requestConfirmation({ title: 'Удалить задачу?', message: task.name });
            
            if (!confirmed) return false;
            
            console.log('🗑️ Deleting task:', taskId);
            
            startTransition(async () => {
              const result = await deleteTask(taskId);
              
              if (result.success) {
                console.log('✅ Task deleted successfully');
                if (onTaskDeleted) {
                  onTaskDeleted(taskId);
                }
              } else {
                console.error('❌ Failed to delete task:', result.error);
                alert('Ошибка удаления задачи: ' + result.error);
              }
            });
            
            // Возвращаем true для подтверждения удаления в UI
            return true;
          }}
          onClick={(task) => {
            const originalTask = tasks.find(t => String(t.id) === task.id);
            if (originalTask && onTaskClick) {
              onTaskClick(originalTask);
            }
          }}
        />
      </div>
    </div>
  );
}

// Вспомогательная функция для получения цвета статуса
function getStatusColor(statusId: number, statuses: StatusTask[], opacity: number = 1): string {
  const status = statuses.find(s => s.id === statusId);
  if (!status) return `rgba(156, 163, 175, ${opacity})`; // gray-400
  
  // Цветовая палитра на основе stepOrder
  const colors = [
    [59, 130, 246],   // blue-500
    [139, 92, 246],   // violet-500
    [16, 185, 129],   // green-500
    [245, 158, 11],   // amber-500
    [239, 68, 68],    // red-500
    [236, 72, 153],   // pink-500
    [14, 165, 233],   // sky-500
    [132, 204, 22],   // lime-500
  ];
  
  const colorIndex = status.stepOrder % colors.length;
  const [r, g, b] = colors[colorIndex];
  
  return `rgba(${r}, ${g}, ${b}, ${opacity})`;
}
