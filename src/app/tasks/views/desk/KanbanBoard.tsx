'use client';

import { useState, useTransition, useEffect, useRef, type ReactNode } from 'react';
import { notify } from '@/lib/notifications';
import { quickAddTask } from '../../actions/quickAddTask';
import { updateTaskStatus } from '../../actions/updateTaskStatus';
import { updateTaskOrder } from '../../actions/updateTaskOrder';
import TaskCard from './components/TaskCard';
import StatusColumn from './components/StatusColumn';
import type { SubtaskCounts } from '../components/SubtaskProgress';
import type { TaskDependency } from '../../taskDependencies';
import DependencyLines from './components/DependencyLines';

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

interface Status {
  id: number;
  status: string;
  displayName?: string;
  hidden?: boolean;
}

function compareTaskOrder(a: Task, b: Task) {
  return (a.orderInStatus ?? 2147483647) - (b.orderInStatus ?? 2147483647) || a.id - b.id;
}

interface KanbanBoardProps {
  tasks: Task[];
  statuses: Status[];
  boardOptions?: ReactNode;
  renderColumnOptions?: (statusId: number, index: number) => ReactNode;
  onTaskClick: (task: Task) => void;
  isPending: boolean;
  companyId?: number;
  projectId?: number;
  onTaskCreated?: () => void;
  onTaskDeleted?: (taskId: number) => void;
  selectedTaskId?: number;
  parentId?: number;
  subtaskCounts?: ReadonlyMap<number, SubtaskCounts>;
  onOpenSubtasks?: (taskId: number) => void;
  completedStatuses: ReadonlySet<number>;
  today: number;
  dependencies?: TaskDependency[];
}

export default function KanbanBoard({ 
  tasks, 
  statuses, 
  boardOptions,
  renderColumnOptions,
  onTaskClick,
  isPending,
  companyId,
  projectId,
  onTaskCreated,
  onTaskDeleted,
  selectedTaskId,
  parentId,
  subtaskCounts,
  onOpenSubtasks,
  completedStatuses,
  today,
  dependencies
}: KanbanBoardProps) {
  const [addingToStatus, setAddingToStatus] = useState<number | null>(null);
  const [newTaskName, setNewTaskName] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [isActionPending, startTransition] = useTransition();
  const isSubmitting = isCreating || isActionPending;
  
  // Оптимистичное обновление - локальная копия задач
  const [optimisticTasks, setOptimisticTasks] = useState<Task[]>(tasks);
  
  // Задачи, которые находятся в процессе обновления
  const [updatingTasks, setUpdatingTasks] = useState<Set<number>>(new Set());
  
  // Кастомный drag and drop
  const [draggedTask, setDraggedTask] = useState<Task | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [dragPosition, setDragPosition] = useState({ x: 0, y: 0 });
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const draggedElementRef = useRef<HTMLDivElement | null>(null);
  const dragPointerRef = useRef<{ x: number; y: number } | null>(null);
  
  // Состояние для визуального индикатора позиции вставки
  const [insertPosition, setInsertPosition] = useState<{ statusId: number; index: number } | null>(null);
  
  // Refs для автоскролла
  const boardRef = useRef<HTMLDivElement | null>(null);
  const columnRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  
  // Состояние для pan-скролла (drag-to-scroll)
  const [isPanning, setIsPanning] = useState(false);
  const [panStart, setPanStart] = useState({ x: 0, scrollLeft: 0 });
  
  // Состояние для отслеживания ширины правой панели
  const [rightPanelWidth, setRightPanelWidth] = useState(0);

  // Синхронизация с пропсами tasks
  useEffect(() => {
    setOptimisticTasks(tasks);
  }, [tasks]);

  // Отслеживаем ширину правой панели
  useEffect(() => {
    if (!selectedTaskId) {
      setRightPanelWidth(0);
      return;
    }

    // Функция для обновления ширины панели
    const updatePanelWidth = () => {
      const detailsPanel = document.querySelector('[data-task-details-panel]');
      if (detailsPanel) {
        const width = detailsPanel.getBoundingClientRect().width;
        // Используем только реальную ширину панели без лишнего отступа
        setRightPanelWidth(width);
      } else {
        // Fallback - базовая ширина панели
        setRightPanelWidth(600);
      }
    };

    // Обновляем сразу
    updatePanelWidth();

    // Отслеживаем изменения размера (при ресайзе панели)
    const resizeObserver = new ResizeObserver(updatePanelWidth);
    const detailsPanel = document.querySelector('[data-task-details-panel]');
    
    if (detailsPanel) {
      resizeObserver.observe(detailsPanel);
    }

    return () => {
      resizeObserver.disconnect();
    };
  }, [selectedTaskId]);

  // Автоматическая прокрутка к выбранной задаче при открытии панели деталей
  useEffect(() => {
    if (selectedTaskId && rightPanelWidth > 0) {
      // Прокручиваем к столбцу ТОЛЬКО когда rightPanelWidth обновилась
      const selectedTask = optimisticTasks.find(task => task.id === selectedTaskId);
      if (selectedTask) {
        // Увеличиваем задержку до окончания анимации панели (300ms + запас)
        const timer = window.setTimeout(() => {
          if (!draggedElementRef.current) scrollToColumn(selectedTask.statusId, true);
        }, 350); // 300ms анимация панели + 50ms запас
        return () => window.clearTimeout(timer);
      }
    }
  }, [selectedTaskId, rightPanelWidth]); // Добавлена зависимость от rightPanelWidth!

  // useEffect для обработки pan-скролла (drag-to-scroll)
  useEffect(() => {
    if (!isPanning) return;

    const handlePanMove = (e: MouseEvent) => {
      if (!boardRef.current) return;
      
      const dx = e.clientX - panStart.x;
      boardRef.current.scrollLeft = panStart.scrollLeft - dx;
    };

    const handlePanEnd = () => {
      setIsPanning(false);
      if (boardRef.current) {
        boardRef.current.style.cursor = 'grab';
        boardRef.current.style.userSelect = '';
      }
    };

    document.addEventListener('mousemove', handlePanMove);
    document.addEventListener('mouseup', handlePanEnd);

    return () => {
      document.removeEventListener('mousemove', handlePanMove);
      document.removeEventListener('mouseup', handlePanEnd);
    };
  }, [isPanning, panStart]);

  // Функция для оптимистичного удаления задачи
  const handleTaskDelete = (taskId: number) => {
    // Мгновенно удаляем задачу из UI
    setOptimisticTasks(prevTasks => prevTasks.filter(task => task.id !== taskId));
    
    // Вызываем колбэк родителя, если он есть
    if (onTaskDeleted) {
      onTaskDeleted(taskId);
    }
  };

  // Прокрутка к выбранной задаче при открытии панели деталей
  const scrollToColumn = (statusId: number, force: boolean = false) => {
    const columnElement = columnRefs.current.get(statusId);
    const boardElement = boardRef.current;
    
    if (columnElement && boardElement) {
      const boardRect = boardElement.getBoundingClientRect();
      const columnRect = columnElement.getBoundingClientRect();
      
      // Проверяем, является ли это последним столбцом
      const lastStatusId = statuses[statuses.length - 1]?.id;
      const isLastColumn = statusId === lastStatusId;
      
      // Используем актуальную ширину правой панели из state
      const rightMargin = 20; // Небольшой отступ для красоты
      const totalRightSpace = rightPanelWidth + rightMargin;
      
      // Проверяем видимость столбца с учётом правой панели
      const visibleRight = boardRect.right - totalRightSpace;
      const isColumnVisible = 
        columnRect.left >= boardRect.left && 
        columnRect.right <= visibleRight;
      
      // Если force=true (открытие панели) ИЛИ столбец не виден
      if (force || !isColumnVisible) {
        // Если столбец справа от видимой области ИЛИ force=true
        if (force || columnRect.right > visibleRight) {
          // Для последнего столбца не добавляем запас, для остальных добавляем 100px
          const scrollExtra = isLastColumn ? 60 : 100;
          
          const targetScrollLeft = 
            boardElement.scrollLeft + 
            (columnRect.right - visibleRight) + 
            scrollExtra; // Запас только если не последний столбец
          
          boardElement.scrollTo({
            left: targetScrollLeft,
            behavior: 'smooth'
          });
        }
        // Если столбец слева от видимой области
        else if (columnRect.left < boardRect.left) {
          // Прокручиваем так, чтобы был виден текущий столбец + часть предыдущего слева
          // Вычитаем 80px чтобы показать ~80px предыдущего столбца слева
          const targetScrollLeft = 
            boardElement.scrollLeft + 
            (columnRect.left - boardRect.left) - 
            80; // Показываем текущий столбец + ~80px предыдущего
          
          boardElement.scrollTo({
            left: Math.max(0, targetScrollLeft),
            behavior: 'smooth'
          });
        }
      }
    }
  };

  // Обработчик начала pan-скролла (drag-to-scroll) на пустом месте доски
  const handleBoardMouseDown = (e: React.MouseEvent) => {
    // Проверяем, что клик НЕ на карточке задачи
    const target = e.target as HTMLElement;
    const isTaskCard = target.closest('[data-task-card]');
    
    // Если клик на карточке - пропускаем (обработается handleMouseDown для drag задачи)
    if (isTaskCard) return;
    
    // Если клик на кнопке или input - пропускаем
    if (target.tagName === 'BUTTON' || target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') return;
    
    // Запускаем pan-скролл
    e.preventDefault();
    setIsPanning(true);
    setPanStart({
      x: e.clientX,
      scrollLeft: boardRef.current?.scrollLeft || 0
    });
    
    // Меняем курсор
    if (boardRef.current) {
      boardRef.current.style.cursor = 'grabbing';
      boardRef.current.style.userSelect = 'none';
    }
  };

  // Сортируем задачи по orderInStatus
  const tasksByStatus = statuses.map(status => ({
    status,
    tasks: optimisticTasks
      .filter(task => task.statusId === status.id)
      .sort(compareTaskOrder)
  }));

  const handleAddTask = (statusId: number) => {
    if (!newTaskName.trim() || !companyId || !projectId) return;

    setIsCreating(true);

    startTransition(async () => {
      try {
        const result = await quickAddTask({
          taskName: newTaskName.trim(),
          statusId,
          companyId,
          projectId,
          parentId
        });

        if (result?.success) {
          setNewTaskName('');
          setAddingToStatus(null);
          if (onTaskCreated) {
            await onTaskCreated();
          }
        } else if (result?.error) {
          notify(result.error);
        }
      } catch (error) {
        console.error('Error creating task:', error);
        notify('Не удалось создать задачу');
      } finally {
        setIsCreating(false);
      }
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent, statusId: number) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleAddTask(statusId);
    } else if (e.key === 'Escape') {
      setAddingToStatus(null);
      setNewTaskName('');
    }
  };

  // Функция для определения позиции вставки
  const getInsertPosition = (mouseY: number, statusId: number): number => {
    if (!draggedTask) return 0;
    
    const columnElement = columnRefs.current.get(statusId);
    if (!columnElement) return 0;
    
    // Находим контейнер с задачами
    const tasksContainer = columnElement.querySelector('[data-tasks-container]');
    if (!tasksContainer) return 0;
    
    // Получаем DOM элементы для вычисления позиции
    const taskCards = Array.from(tasksContainer.querySelectorAll('[data-task-card]'))
      .filter(el => {
        const card = el as HTMLElement;
        return !card.classList.contains('opacity-30');
      }) as HTMLElement[];
    
    if (taskCards.length === 0) return 0;
    
    // Находим ближайшую карточку
    for (let i = 0; i < taskCards.length; i++) {
      const card = taskCards[i];
      const rect = card.getBoundingClientRect();
      const cardMiddle = rect.top + rect.height / 2;
      
      if (mouseY < cardMiddle) {
        return i; // Вставить перед этой карточкой
      }
    }
    
    // Вставить в конец
    return taskCards.length;
  };

  // Кастомный drag and drop
  const handleMouseDown = (e: React.MouseEvent, task: Task) => {
    // Только левая кнопка мыши
    if (e.button !== 0) return;
    
    const target = e.currentTarget as HTMLElement;
    const rect = target.getBoundingClientRect();
    const isSelected = selectedTaskId === task.id;
    const width = isSelected ? target.offsetWidth : rect.width;
    const height = isSelected ? target.offsetHeight : rect.height;
    const left = rect.left + (rect.width - width) / 2;
    const top = rect.top + (rect.height - height) / 2;
    
    setDraggedTask(task);
    setIsDragging(true);
    setDragOffset({
      x: e.clientX - left,
      y: e.clientY - top
    });
    setDragPosition({
      x: e.clientX,
      y: e.clientY
    });
    
    // Сохраняем размеры элемента
    draggedElementRef.current = target.cloneNode(true) as HTMLDivElement;
    draggedElementRef.current.style.width = width + 'px';
    
    e.preventDefault();
  };

  useEffect(() => {
    if (!isDragging || !draggedTask) return;

    const board = boardRef.current;
    if (!board) return;
    let scrollFrame = 0;

    const findDropPosition = (x: number, y: number) => {
      const column = document.elementFromPoint(x, y)?.closest('[data-status-id]');
      if (!column || !board.contains(column)) return null;
      const statusId = Number(column.getAttribute('data-status-id'));
      return { statusId, index: getInsertPosition(y, statusId) };
    };

    const updateDropPosition = (x: number, y: number) => {
      const position = findDropPosition(x, y);
      setInsertPosition(current =>
        current?.statusId === position?.statusId && current?.index === position?.index ? current : position
      );
    };

    const scrollDuringDrag = () => {
      scrollFrame = 0;
      const pointer = dragPointerRef.current;
      if (!pointer) return;

      const { x, y } = pointer;
      const bounds = board.getBoundingClientRect();
      const visibleRight = bounds.right - rightPanelWidth;
      if (visibleRight <= bounds.left || x < bounds.left ||
          x > bounds.right || y < bounds.top || y > bounds.bottom) return;

      const scrollZone = Math.min(48, (visibleRight - bounds.left) / 2);
      const leftEdge = bounds.left + scrollZone;
      const rightEdge = visibleRight - scrollZone;
      if (x >= leftEdge && x <= rightEdge) return;

      const distance = x < leftEdge ? leftEdge - x : x - rightEdge;
      const step = Math.max(2, Math.min(12, distance / 4));
      const previousScroll = board.scrollLeft;
      board.scrollLeft += x < leftEdge ? -step : step;
      if (board.scrollLeft === previousScroll) return;

      // Колонки смещаются под курсором даже без нового события mousemove.
      updateDropPosition(x, y);
      scrollFrame = window.requestAnimationFrame(scrollDuringDrag);
    };

    const cancelDrag = () => {
      window.cancelAnimationFrame(scrollFrame);
      scrollFrame = 0;
      dragPointerRef.current = null;
      draggedElementRef.current = null;
      setIsDragging(false);
      setDraggedTask(null);
      setInsertPosition(null);
    };

    const handleMouseMove = (e: MouseEvent) => {
      if (!(e.buttons & 1)) {
        cancelDrag();
        return;
      }
      dragPointerRef.current = { x: e.clientX, y: e.clientY };
      setDragPosition(dragPointerRef.current);
      updateDropPosition(e.clientX, e.clientY);
      if (!scrollFrame) scrollFrame = window.requestAnimationFrame(scrollDuringDrag);
    };

    const handleMouseUp = (e: MouseEvent) => {
      if (e.button !== 0) return;
      const dropPosition = dragPointerRef.current ? findDropPosition(e.clientX, e.clientY) : null;
      cancelDrag();
      if (dropPosition) {
        const oldStatusId = draggedTask.statusId;
        const { statusId: newStatusId, index: targetPosition } = dropPosition;
        const taskId = draggedTask.id;
        const draggedParentId = draggedTask.parentId ?? null;
        const newStatusName = statuses.find(status => status.id === newStatusId)?.status ?? '';
        const visibleTargetTasks = optimisticTasks
          .filter(task => task.statusId === newStatusId && task.id !== taskId)
          .sort(compareTaskOrder);
        const isSibling = (task: Task) => (task.parentId ?? null) === draggedParentId;
        const nextSibling = visibleTargetTasks.slice(targetPosition).find(isSibling);
        const previousSibling = visibleTargetTasks.slice(0, targetPosition).filter(isSibling).at(-1);

        setOptimisticTasks(current => {
          const movedTask = current.find(task => task.id === taskId);
          if (!movedTask) return current;

          const destination = current
            .filter(task => task.id !== taskId && task.statusId === newStatusId && isSibling(task))
            .sort(compareTaskOrder);
          const siblingIndex = destination.findIndex(task => task.id === (nextSibling?.id ?? previousSibling?.id));
          const insertionIndex = siblingIndex < 0 ? destination.length : siblingIndex + Number(!nextSibling);
          destination.splice(insertionIndex, 0, { ...movedTask, statusId: newStatusId, statusName: newStatusName });
          const changedTasks = new Map(destination.map((task, index) => [task.id, { ...task, orderInStatus: index }]));
          return current.map(task => changedTasks.get(task.id) ?? task);
        });

        setUpdatingTasks(prev => new Set(prev).add(taskId));
        
        startTransition(async () => {
          const result = await updateTaskOrder(taskId, newStatusId, {
            parentId: draggedParentId,
            siblingId: nextSibling?.id ?? previousSibling?.id,
            after: !nextSibling && Boolean(previousSibling),
          });
          
          if (result?.success) {
            // Успешно обновлено - обновляем данные с сервера для синхронизации
            if (onTaskCreated) {
              await onTaskCreated();
            }
            // Убираем маркер обновления с небольшой задержкой для визуального эффекта
            setTimeout(() => {
              setUpdatingTasks(prev => {
                const newSet = new Set(prev);
                newSet.delete(taskId);
                return newSet;
              });
            }, 300);
          } else if (result?.error) {
            const previousOrder = new Map(visibleTargetTasks.filter(isSibling).map(task => [task.id, task.orderInStatus]));
            setOptimisticTasks(current => current.map(task => {
              if (task.id === taskId) {
                return { ...task, statusId: oldStatusId, statusName: draggedTask.statusName, orderInStatus: draggedTask.orderInStatus };
              }
              return previousOrder.has(task.id) ? { ...task, orderInStatus: previousOrder.get(task.id) } : task;
            }));
            // Убираем маркер обновления
            setUpdatingTasks(prev => {
              const newSet = new Set(prev);
              newSet.delete(taskId);
              return newSet;
            });
            if (result.dependencyBlocked) {
              notify(result.error);
            } else {
              console.error('Error updating task order:', result.error);
              alert('Ошибка при перемещении задачи: ' + result.error);
            }
          }
        });
      }
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
    window.addEventListener('blur', cancelDrag);
    if (dragPointerRef.current) scrollFrame = window.requestAnimationFrame(scrollDuringDrag);

    return () => {
      window.cancelAnimationFrame(scrollFrame);
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
      window.removeEventListener('blur', cancelDrag);
    };
  }, [isDragging, draggedTask, optimisticTasks, rightPanelWidth, onTaskCreated, statuses]);

  return (
    <div className="relative min-h-0 flex-1">
    <div
      ref={boardRef}
      onMouseDown={handleBoardMouseDown}
      className="h-full w-full overflow-x-auto hide-scrollbar"
      style={{
        cursor: isPanning ? 'grabbing' : 'grab',
      }}
    >
      <div 
        className="h-full p-4"
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(${statuses.length}, minmax(240px, 320px))`,
          gridAutoColumns: 'max-content',
          gap: '1rem',
          gridAutoFlow: 'column',
          gridTemplateRows: '1fr',
          // Добавляем padding справа к grid-контейнеру равный ширине панели
          paddingRight: rightPanelWidth ? `${rightPanelWidth}px` : '0px',
          transition: 'padding-right 0.3s ease-in-out',
          minWidth: 'fit-content'
        }}
      >
        {tasksByStatus.map(({ status, tasks: statusTasks }, index) => (
          <StatusColumn
            key={status.id}
            status={status}
            isEntryColumn={index === 0}
            optionsMenu={renderColumnOptions?.(status.id, index)}
            tasks={statusTasks}
            isPending={isPending}
            dragOverStatus={insertPosition?.statusId ?? null}
            insertPosition={insertPosition}
            updatingTasks={updatingTasks}
            isDragging={isDragging}
            draggedTask={draggedTask}
            selectedTaskId={selectedTaskId}
            addingToStatus={addingToStatus}
            newTaskName={newTaskName}
            isSubmitting={isCreating}
            companyId={companyId}
            addLabel={parentId ? 'Добавить подзадачу' : 'Добавить задачу'}
            subtaskCounts={subtaskCounts}
            onOpenSubtasks={onOpenSubtasks}
            today={today}
            isCompleted={completedStatuses.has(status.id)}
            dependencies={dependencies}
            columnRef={(el) => {
              if (el) {
                columnRefs.current.set(status.id, el);
              } else {
                columnRefs.current.delete(status.id);
              }
            }}
            onMouseDown={handleMouseDown}
            onTaskClick={onTaskClick}
            onSetAddingToStatus={setAddingToStatus}
            onSetNewTaskName={setNewTaskName}
            onAddTask={handleAddTask}
            onKeyDown={handleKeyDown}
          />
        ))}
        {boardOptions && <div className="mt-4 self-start">{boardOptions}</div>}
      </div>

      {/* Плавающая карточка при перетаскивании */}
      {isDragging && draggedTask && draggedElementRef.current && (
        <div
          style={{
            position: 'fixed',
            left: dragPosition.x - dragOffset.x,
            top: dragPosition.y - dragOffset.y,
            pointerEvents: 'none',
            zIndex: 10000,
            width: draggedElementRef.current.style.width,
            transform: 'rotate(3deg)',
            transition: 'none'
          }}
        >
          <div className="shadow-2xl border-2 border-blue-500 rounded-lg">
            <TaskCard
              task={draggedTask}
              isDragging={false}
              draggedTask={null}
              selectedTaskId={undefined}
              isUpdating={false}
              today={today}
              isCompleted={completedStatuses.has(draggedTask.statusId)}
              onMouseDown={() => {}}
              onClick={() => {}}
            />
          </div>
        </div>
      )}
    </div>
    {dependencies && selectedTaskId && (
      <DependencyLines key={selectedTaskId} boardRef={boardRef} links={dependencies} selectedTaskId={selectedTaskId} rightPanelWidth={rightPanelWidth} tasks={optimisticTasks} />
    )}
    </div>
  );
}
