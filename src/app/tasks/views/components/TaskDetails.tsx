'use client';

import ConfirmDialog from '@/components/ConfirmDialog';
import Link from 'next/link';
import { useEffect, useRef, useState, useTransition, useCallback } from 'react';
import { updateTaskFromKanban } from '../../actions/updateTaskFromKanban';
import { deleteTaskFromKanban } from '../../actions/deleteTaskFromKanban';
import { getTaskStatuses } from '../../actions/getTaskStatuses';
import { getPriorities } from '../../actions/getPriorities';
import { getEmployees, getEmployeesByCompany } from '@/app/employees/actions/actions';
import { getProjectExecutors } from '../../actions/getProjectExecutors';
import { notify } from '@/lib/notifications';
import { getTaskActions, TaskAction } from '../../actions/taskActions';
import { getTaskChecklist, ChecklistItem } from '../../actions/taskChecklist';
import { getTaskTypes } from '../actions/taskTypes';
import TaskDetailsTab from './TaskDetailsTab';
import TaskActionsTab from './TaskActionsTab';
import TaskDocumentsTab from './TaskDocumentsTab';
import { getTaskDocuments } from '../../actions/taskDocuments';
import TaskHistoryTab from './TaskHistoryTab';
import type { SubtaskCounts } from './SubtaskProgress';
import TaskDependenciesTab, { type TaskDependenciesTabProps } from './TaskDependenciesTab';

type TabType = 'details' | 'actions' | 'documents' | 'history' | 'dependencies';

interface Task {
  id: number;
  parentId?: number;
  taskName: string;
  description?: string;
  statusId: number;
  statusName: string;
  priorityId?: number;
  priorityName?: string;
  startDate?: string;
  dedline?: string;
  executorId?: number;
  executorName?: string;
  userId?: number;
  userName?: string;
  companyId?: number;
  companyName?: string;
  projectId?: number;
  projectName?: string;
  typeId?: number;
  typeName?: string;
  typeColor?: string;
  dtc: string;
  dtu?: string;
  level?: number;
  hasChildren?: boolean;
}

interface TaskDetailsPanelProps {
  task: Task;
  currentUserId: number;
  onClose: () => void;
  onTaskUpdated?: () => void;
  onDescriptionSaved: (taskId: number, description: string) => void;
  onTaskDeleted?: (taskId: number) => void;
  subtaskCounts?: SubtaskCounts;
  onOpenSubtasks?: () => void;
  today: number;
  completedStatuses: ReadonlySet<number>;
  dependencyPanel: Omit<TaskDependenciesTabProps, 'taskId'>;
}

export default function TaskDetailsPanel({ task: initialTask, currentUserId, onClose, onTaskUpdated, onDescriptionSaved, onTaskDeleted, subtaskCounts, onOpenSubtasks, today, completedStatuses, dependencyPanel }: TaskDetailsPanelProps) {
  // Вспомогательная функция для форматирования дат для полей ввода
  const formatDateForInput = useCallback((dateInput?: string | Date | null) => {
    if (!dateInput) return '';
    try {
      let date: Date;
      
      // Если уже объект Date, используем его
      if (dateInput instanceof Date) {
        date = dateInput;
      } else {
        // Если строка, парсим её
        const dateString = String(dateInput).trim();
        
        // Преобразуем в ISO формат если нужно
        const isoString = dateString.includes(' ') 
          ? dateString.replace(' ', 'T') 
          : dateString;
        
        date = new Date(isoString);
      }
      
      // Проверяем валидность даты
      if (isNaN(date.getTime())) {
        return '';
      }
      
      // Преобразуем в формат для datetime-local: "2025-10-06T12:00"
      const year = date.getFullYear();
      const month = String(date.getMonth() + 1).padStart(2, '0');
      const day = String(date.getDate()).padStart(2, '0');
      const hours = String(date.getHours()).padStart(2, '0');
      const minutes = String(date.getMinutes()).padStart(2, '0');
      
      return `${year}-${month}-${day}T${hours}:${minutes}`;
    } catch (error) {
      console.error('Error formatting date for input:', dateInput, error);
      return '';
    }
  }, []);

  const panelRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('taskDetailsPanelWidth');
      return saved ? parseInt(saved) : 384; // 384px = w-96
    }
    return 384;
  });
  const [isResizing, setIsResizing] = useState(false);
  const startXRef = useRef(0);
  const startWidthRef = useRef(0);
  
  // Локальное состояние для задачи, чтобы обновлять данные после сохранения
  const [task, setTask] = useState(initialTask);
  
  // Обновляем task при изменении initialTask
  useEffect(() => {
    setTask(initialTask);
  }, [initialTask]);
  
  // Состояние табов
  const [activeTab, setActiveTab] = useState<TabType>('details');
  const [documentCount, setDocumentCount] = useState<{ taskId: number; count: number } | null>(null);

  useEffect(() => {
    let cancelled = false;
    getTaskDocuments(task.id).then(documents => {
      if (!cancelled) setDocumentCount({ taskId: task.id, count: documents.length });
    }).catch(error => console.error('Ошибка загрузки количества документов:', error));
    return () => { cancelled = true; };
  }, [task.id]);
  
  // Состояние модала подтверждения удаления
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  
  // Состояние формы
  const [isEditing, setIsEditing] = useState(false);
  const [formData, setFormData] = useState({
    taskName: task.taskName,
    description: task.description || '',
    statusId: task.statusId,
    priorityId: task.priorityId || 0,
    executorId: task.executorId || 0,
    typeId: task.typeId || 0,
    startDate: formatDateForInput(task.startDate),
    dedline: formatDateForInput(task.dedline)
  });
  
  // Обновляем formData при изменении task
  useEffect(() => {
    if (isEditing) return;
    setFormData({
      taskName: task.taskName,
      description: task.description || '',
      statusId: task.statusId,
      priorityId: task.priorityId || 0,
      executorId: task.executorId || 0,
      typeId: task.typeId || 0,
      startDate: formatDateForInput(task.startDate),
      dedline: formatDateForInput(task.dedline)
    });
  }, [task, formatDateForInput, isEditing]);
  const [statuses, setStatuses] = useState<Array<{id: number; status: string}>>([]);
  const [priorities, setPriorities] = useState<Array<{id: number; priority: string}>>([]);
  const [employeeOptions, setEmployeeOptions] = useState<{
    taskId: number;
    projectId?: number;
    list: Array<{id: number; Name: string; displayName?: string}>;
  }>();
  const employees = employeeOptions?.taskId === task.id && employeeOptions.projectId === task.projectId
    ? employeeOptions.list : [];
  const [taskTypes, setTaskTypes] = useState<Array<{id: number; projectId: number; typeName: string; typeOrder: number; typeColor: string | null}>>([]);
  const [actions, setActions] = useState<TaskAction[]>([]);
  const [checklist, setChecklist] = useState<ChecklistItem[]>([]);
  const [isPending, startTransition] = useTransition();
  const [isSaving, setIsSaving] = useState(false);
  
  // Загрузка справочников
  useEffect(() => {
    let active = true;
    const loadData = async () => {
      const [statusesData, prioritiesData, actionsData, checklistData, taskTypesData, employeesData] = await Promise.all([
        getTaskStatuses(task.projectId),
        getPriorities(),
        getTaskActions(task.id),
        getTaskChecklist(task.id),
        task.projectId ? getTaskTypes(task.projectId) : Promise.resolve([]),
        task.projectId ? getProjectExecutors(task.projectId)
          : task.companyId ? getEmployeesByCompany(task.companyId) : getEmployees()
      ]);
      if (!active) return;
      setStatuses(statusesData);
      setPriorities(prioritiesData);
      setActions(actionsData);
      setChecklist(checklistData);
      setTaskTypes(taskTypesData);
      setEmployeeOptions({ taskId: task.id, projectId: task.projectId, list: employeesData });
    };
    void loadData().catch(error => {
      if (active) console.error('Ошибка загрузки данных задачи:', error);
    });
    return () => { active = false; };
  }, [task.companyId, task.projectId, task.id]); // Перезагружаем при смене компании, проекта или задачи

  // Изменение размера
  const handleResizeStart = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsResizing(true);
    startXRef.current = e.clientX;
    startWidthRef.current = width;
  };

  useEffect(() => {
    if (!isResizing) return;

    const handleMouseMove = (e: MouseEvent) => {
      const delta = startXRef.current - e.clientX;
      const newWidth = Math.max(320, Math.min(800, startWidthRef.current + delta));
      setWidth(newWidth);
    };

    const handleMouseUp = () => {
      setIsResizing(false);
      localStorage.setItem('taskDetailsPanelWidth', width.toString());
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);

    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isResizing, width]);

  // Закрытие по клавише Escape
  useEffect(() => {
    if (showDeleteModal) return; // НЕ закрывать панель, если открыто модальное окно удаления!

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    document.addEventListener('keydown', handleEscape);

    return () => {
      document.removeEventListener('keydown', handleEscape);
    };
  }, [onClose, showDeleteModal]);

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return 'Не указано';
    const date = new Date(dateStr);
    return date.toLocaleDateString('ru-RU', { 
      year: 'numeric',
      month: 'long', 
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  const getPriorityColor = (priorityName?: string) => {
    switch(priorityName) {
      case 'Низкий': return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200';
      case 'Средний': return 'bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200';
      case 'Высокий': return 'bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-200';
      case 'Срочный': return 'bg-rose-100 text-rose-800 dark:bg-rose-900 dark:text-rose-200';
      default: return 'bg-slate-100 text-slate-800 dark:bg-slate-700 dark:text-slate-200';
    }
  };
  
  const handleSave = async () => {
    setIsSaving(true);
    startTransition(async () => {
      try {

        // Преобразуем формат datetime-local (YYYY-MM-DDTHH:mm) в формат БД (YYYY-MM-DD HH:mm:ss)
        const formatForDB = (dateStr: string | undefined) => {
          try {
            if (!dateStr) return undefined;
            
            // Конвертируем в строку на всякий случай
            const str = String(dateStr);
            
            // Проверяем, что это строка в формате datetime-local (YYYY-MM-DDTHH:mm)
            if (str.includes('T')) {
              // datetime-local дает строку типа "2025-10-06T12:00"
              // Просто заменяем T на пробел и добавляем :00 для секунд
              return str.replace('T', ' ') + ':00';
            }
            
            // Если это уже SQL формат, возвращаем как есть
            return str;
          } catch (error) {
            console.error('Error formatting date for DB:', error);
            return undefined;
          }
        };

        const sd = formatForDB(formData.startDate);
        const dd = formatForDB(formData.dedline);

        const result = await updateTaskFromKanban({
          id: task.id,
          taskName: formData.taskName,
          description: formData.description || undefined,
          statusId: formData.statusId,
          priorityId: formData.priorityId || undefined,
          executorId: formData.executorId || undefined,
          typeId: formData.typeId || undefined,
          startDate: sd,
          dedline: dd
        });
        
        if (result.success) {
          // Обновляем локальное состояние задачи с новыми данными
          // Преобразуем строки дат обратно в объекты Date для корректного отображения
          setTask(prev => {
            // Находим выбранные значения для получения названий
            const selectedTaskType = taskTypes.find(t => t.id === formData.typeId);
            const selectedStatus = statuses.find(s => s.id === formData.statusId);
            const selectedPriority = priorities.find(p => p.id === formData.priorityId);
            const selectedExecutor = employees.find(e => e.id === formData.executorId);
            
            const updateData: any = {
              ...prev,
              taskName: formData.taskName,
              description: formData.description,
              statusId: formData.statusId,
              statusName: selectedStatus?.status || prev.statusName,
              priorityId: formData.priorityId,
              priorityName: selectedPriority?.priority || null,
              executorId: formData.executorId,
              executorName: selectedExecutor?.displayName || selectedExecutor?.Name ||
                (formData.executorId && formData.executorId === prev.executorId ? prev.executorName : null),
              typeId: formData.typeId,
              typeName: selectedTaskType?.typeName || null,
              typeColor: selectedTaskType?.typeColor || null,
              updatedAt: new Date()
            };
            
            // Добавляем startDate если есть
            if (sd) {
              updateData.startDate = new Date(sd);
            } else {
              updateData.startDate = null;
            }
            
            // Добавляем dedline если есть
            if (dd) {
              updateData.dedline = new Date(dd);
            } else {
              updateData.dedline = null;
            }
            
            return updateData;
          });
          
          setIsEditing(false);
          if (onTaskUpdated) {
            await onTaskUpdated();
          }
          // Панель остается открытой после сохранения
        } else {
          if (!result.dependencyBlocked) console.error('Error updating task:', result.error);
          notify(result.error || 'Ошибка при сохранении');
        }
      } catch (error) {
        console.error('Error updating task:', error);
        alert('Ошибка при сохранении задачи');
      } finally {
        setIsSaving(false);
      }
    });
  };
  
  const handleCancel = () => {
    setFormData({
      taskName: task.taskName,
      description: task.description || '',
      statusId: task.statusId,
      priorityId: task.priorityId || 0,
      executorId: task.executorId || 0,
      typeId: task.typeId || 0,
      startDate: formatDateForInput(task.startDate),
      dedline: formatDateForInput(task.dedline)
    });
    setIsEditing(false);
  };
  
  const handleDelete = async () => {
    setShowDeleteModal(false);
    
    // 1. Оптимистично удаляем задачу из UI
    if (onTaskDeleted) {
      onTaskDeleted(task.id);
    }
    
    // 2. Закрываем панель
    onClose();
    
    // 3. Отправляем запрос на сервер в фоне
    setIsSaving(true);
    startTransition(async () => {
      try {
        const result = await deleteTaskFromKanban(task.id);
        
        if (result.success) {
          // Успешно удалено - НЕ обновляем с сервера, т.к. оптимистичное удаление уже сработало
          // Обновление произойдет при следующем обновлении списка задач (создание, перемещение и т.д.)
        } else {
          console.error('Error deleting task:', result.error);
          alert(result.error || 'Ошибка при удалении');
          // При ошибке обновляем данные с сервера (откат)
          if (onTaskUpdated) {
            await onTaskUpdated();
          }
        }
      } catch (error) {
        console.error('Error deleting task:', error);
        alert('Ошибка при удалении задачи');
        // При ошибке обновляем данные с сервера (откат)
        if (onTaskUpdated) {
          await onTaskUpdated();
        }
      } finally {
        setIsSaving(false);
      }
    });
  };

  return (
    <>
      <div 
        ref={panelRef}
        data-task-details-panel
        className="
          fixed right-0 
          bg-white dark:bg-gray-800 
          border-l border-gray-200 dark:border-gray-700 
          flex flex-col 
          shadow-2xl
          z-50
        "
        style={{ 
          top: '3.7rem', // 64px в rem (py-3 + содержимое + border)
          bottom: '0px',
          height: 'calc(100vh - 4rem)',
          width: `${width}px`,
          maxHeight: 'calc(100vh - 4rem)',
          overflow: 'hidden',
          // Плавная анимация изменения ширины панели
          transition: 'width 0.3s cubic-bezier(0.4, 0, 0.2, 1)'
        }}
      >
      {/* Ресайзер */}
      <div
        onMouseDown={handleResizeStart}
        className={`
          absolute left-0 top-0 bottom-0 w-1
          hover:w-2
          cursor-col-resize
          transition-all
          ${isResizing ? 'bg-sky-600 w-2' : 'hover:bg-sky-400'}
        `}
        style={{ zIndex: 51 }}
      />
      {/* Табы в стиле Windows + кнопка закрытия */}
      <div className="flex-shrink-0 bg-slate-100 dark:bg-slate-900 px-2 pt-1 border-b border-slate-300 dark:border-slate-600">
        <div className="flex items-center justify-between">
          <div className="flex min-w-0 flex-1 gap-0.5 overflow-x-auto">
          <button
            onClick={() => setActiveTab('details')}
            className={`
              px-4 text-sm font-medium transition-all cursor-pointer
              rounded-t-lg border border-b-0 relative
              ${activeTab === 'details' 
                ? 'py-2.5 bg-white dark:bg-gray-800 border-slate-300 dark:border-slate-600 text-slate-900 dark:text-slate-100 z-10 after:absolute after:bottom-0 after:left-0 after:right-0 after:h-px after:bg-white dark:after:bg-gray-800' 
                : 'py-2 mt-1 bg-slate-200 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-300 dark:hover:bg-slate-700'
              }
            `}
          >
            Детали
          </button>
          <button
            onClick={() => setActiveTab('actions')}
            className={`
              px-4 text-sm font-medium transition-all cursor-pointer
              rounded-t-lg border border-b-0 relative
              ${activeTab === 'actions' 
                ? 'py-2.5 bg-white dark:bg-gray-800 border-slate-300 dark:border-slate-600 text-slate-900 dark:text-slate-100 z-10 after:absolute after:bottom-0 after:left-0 after:right-0 after:h-px after:bg-white dark:after:bg-gray-800' 
                : 'py-2 mt-1 bg-slate-200 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-300 dark:hover:bg-slate-700'
              }
            `}
          >
            Действия
          </button>
          <button
            onClick={() => setActiveTab('documents')}
            className={`
              shrink-0 whitespace-nowrap px-4 text-sm font-medium transition-all cursor-pointer
              rounded-t-lg border border-b-0 relative
              ${activeTab === 'documents' 
                ? 'py-2.5 bg-white dark:bg-gray-800 border-slate-300 dark:border-slate-600 text-slate-900 dark:text-slate-100 z-10 after:absolute after:bottom-0 after:left-0 after:right-0 after:h-px after:bg-white dark:after:bg-gray-800' 
                : 'py-2 mt-1 bg-slate-200 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-300 dark:hover:bg-slate-700'
              }
            `}
          >
            Файлы
            {documentCount?.taskId === task.id && documentCount.count > 0 && (
              <span
                className="pointer-events-none absolute top-0.5 right-0.5 inline-flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-blue-100 px-0.5 text-[9px] leading-none font-semibold tabular-nums text-blue-800 dark:bg-blue-900 dark:text-blue-100"
                aria-label={`Количество файлов: ${documentCount.count}`}
              >
                {documentCount.count}
              </span>
            )}
          </button>
          <button
            onClick={() => setActiveTab('history')}
            className={`
              px-4 text-sm font-medium transition-all cursor-pointer
              rounded-t-lg border border-b-0 relative
              ${activeTab === 'history' 
                ? 'py-2.5 bg-white dark:bg-gray-800 border-slate-300 dark:border-slate-600 text-slate-900 dark:text-slate-100 z-10 after:absolute after:bottom-0 after:left-0 after:right-0 after:h-px after:bg-white dark:after:bg-gray-800' 
                : 'py-2 mt-1 bg-slate-200 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-300 dark:hover:bg-slate-700'
              }
            `}
          >
            История
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('dependencies')}
            className={`cursor-pointer rounded-t-lg border border-b-0 px-4 text-sm font-medium transition-colors ${activeTab === 'dependencies'
              ? 'border-slate-300 bg-white py-2.5 text-slate-900 dark:border-slate-600 dark:bg-gray-800 dark:text-slate-100'
              : 'mt-1 border-slate-300 bg-slate-200 py-2 text-slate-600 hover:bg-slate-300 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-slate-700'}`}
          >
            Связи
          </button>
          </div>
          
          {/* Кнопка закрытия */}
          <button
            onClick={onClose}
            className="
              w-6 h-6 rounded-full 
              bg-gray-300 dark:bg-gray-700 
              hover:bg-gray-400 dark:hover:bg-gray-600
              flex items-center justify-center
              transition-colors
              cursor-pointer
              mr-1
            "
            title="Закрыть (Escape)"
          >
            <svg 
              className="w-3 h-3 text-gray-600 dark:text-gray-300" 
              fill="none" 
              stroke="currentColor" 
              viewBox="0 0 24 24"
            >
              <path 
                strokeLinecap="round" 
                strokeLinejoin="round" 
                strokeWidth={2} 
                d="M6 18L18 6M6 6l12 12" 
              />
            </svg>
          </button>
        </div>
      </div>

      {/* Заголовок таба с кнопками действий */}
      {activeTab === 'details' && (
        <div className="flex-shrink-0 p-3 border-b border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 flex items-center justify-between gap-2 -mt-px">
          {isEditing ? (
            <>
              {/* Информация о создании задачи */}
              <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
                <span>
                  Создано: {formatDate(task.dtc)}
                </span>
                {task.userName && (
                  <span>
                    Создатель: {task.userName}
                  </span>
                )}
              </div>
              
              {/* Кнопки управления */}
              <div className="flex items-center gap-2">
                <button
                  onClick={handleSave}
                  disabled={isSaving || !formData.taskName.trim()}
                  className="
                    w-8 h-8 
                    bg-slate-600 hover:bg-slate-700 
                    disabled:bg-slate-400 disabled:cursor-not-allowed
                    text-white 
                    rounded 
                    flex items-center justify-center
                    transition-colors 
                    cursor-pointer
                  "
                  title="Сохранить"
                >
                  💾
                </button>
                <button
                  onClick={handleCancel}
                  disabled={isSaving}
                  className="
                    w-8 h-8 
                    bg-slate-500 hover:bg-slate-600 
                    disabled:bg-slate-400 disabled:cursor-not-allowed
                    text-white 
                    rounded 
                    flex items-center justify-center
                    transition-colors 
                    cursor-pointer
                  "
                  title="Отмена"
                >
                  ❌
                </button>
              </div>
            </>
          ) : (
            <>
              {/* Информация о создании задачи */}
              <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
                <span>
                  Создано: {formatDate(task.dtc)}
                </span>
                {task.userName && (
                  <span>
                    Создатель: {task.userName}
                  </span>
                )}
              </div>
              
              {/* Кнопки управления */}
              <div role="group" aria-label="Действия с задачей"
                className="flex shrink-0 items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5 shadow-xs dark:border-slate-600 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setIsEditing(true)}
                  className="grid size-8 cursor-pointer place-items-center rounded-md text-slate-600 transition-colors hover:bg-slate-200 hover:text-slate-950 focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-slate-500 active:bg-slate-300 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white dark:active:bg-slate-600"
                  title="Редактировать задачу"
                  aria-label="Редактировать задачу"
                >
                  <svg className="size-[17px]" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                    strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M12 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7" />
                    <path d="m17 3 4 4-10 10-5 1 1-5L17 3Z" />
                  </svg>
                </button>
                <span aria-hidden="true" className="mx-0.5 h-4 w-px bg-slate-200 dark:bg-slate-600" />
                <button
                  type="button"
                  onClick={() => setShowDeleteModal(true)}
                  disabled={isSaving}
                  className="grid size-8 cursor-pointer place-items-center rounded-md text-rose-700 transition-colors enabled:hover:bg-rose-100 enabled:hover:text-rose-800 focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-rose-500 enabled:active:bg-rose-200 disabled:cursor-not-allowed disabled:opacity-50 dark:text-rose-300 dark:enabled:hover:bg-rose-950 dark:enabled:hover:text-rose-200 dark:enabled:active:bg-rose-900"
                  title="Удалить задачу"
                  aria-label="Удалить задачу"
                  aria-haspopup="dialog"
                >
                  <svg className="size-[17px]" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                    strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7" />
                  </svg>
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* Содержимое */}
      <div className={`min-h-0 flex-1 p-4 ${activeTab === 'details'
        ? 'overflow-hidden'
        : 'space-y-4 overflow-y-auto'}`}>
        {/* Вкладка Детали */}
        {activeTab === 'details' && (
          <TaskDetailsTab
            task={task}
            isEditing={isEditing}
            formData={formData}
            statuses={statuses}
            priorities={priorities}
            employees={employees}
            taskTypes={taskTypes}
            subtaskCounts={subtaskCounts}
            onOpenSubtasks={onOpenSubtasks}
            today={today}
            isCompleted={completedStatuses.has(task.statusId)}
            onFormDataChange={setFormData}
            onDescriptionUpdate={description => {
              setTask(previous => previous.id === task.id ? { ...previous, description } : previous);
              onDescriptionSaved(task.id, description);
            }}
          />
        )}

        {/* Вкладка Действия */}
        {activeTab === 'actions' && (
          <TaskActionsTab
            taskId={task.id}
            currentUserId={currentUserId}
            initialActions={actions}
            initialChecklist={checklist}
            onActionsUpdate={async () => {
              const [newActions, newChecklist] = await Promise.all([
                getTaskActions(task.id),
                getTaskChecklist(task.id)
              ]);
              setActions(newActions);
              setChecklist(newChecklist);
            }}
          />
        )}

        {/* Вкладка Документы */}
        {activeTab === 'documents' && (
          <TaskDocumentsTab
            key={task.id}
            taskId={task.id}
            onCountChange={count => setDocumentCount({ taskId: task.id, count })}
          />
        )}

        {/* Вкладка История */}
        {activeTab === 'history' && (
          <TaskHistoryTab taskId={task.id} key={`history-${task.id}-${activeTab}`} />
        )}
        {activeTab === 'dependencies' && (
          <TaskDependenciesTab key={task.id} taskId={task.id} {...dependencyPanel} />
        )}
      </div>
    </div>

    {showDeleteModal && (
      <ConfirmDialog
        title="Удалить задачу?"
        message={"Задача «" + task.taskName + "» будет удалена без возможности восстановления."}
        onCancel={() => setShowDeleteModal(false)}
        onConfirm={handleDelete}
      />
    )}
    </>
  );
}
