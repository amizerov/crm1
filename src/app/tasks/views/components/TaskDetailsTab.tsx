'use client';

import { useState } from 'react';
import { getContrastTextColor } from '@/lib/colorContrast';
import TaskDescription from './TaskDescription';
import SubtaskProgress, { type SubtaskCounts } from './SubtaskProgress';
import DeadlineDate from './DeadlineDate';
import PriorityFire from './PriorityFire';
import TiptapEditor from '../project/components/TiptapEditor';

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

interface Status {
  id: number;
  status: string;
}

interface Priority {
  id: number;
  priority: string;
}

interface Employee {
  id: number;
  Name: string;
  displayName?: string;
}

interface TaskType {
  id: number;
  projectId: number;
  typeName: string;
  typeOrder: number;
  typeColor: string | null;
}

interface TaskDetailsTabProps {
  task: Task;
  isEditing: boolean;
  formData: {
    taskName: string;
    description: string;
    statusId: number;
    priorityId: number;
    executorId: number;
    typeId: number;
    startDate: string;
    dedline: string;
  };
  statuses: Status[];
  priorities: Priority[];
  employees: Employee[];
  taskTypes: TaskType[];
  subtaskCounts?: SubtaskCounts;
  onOpenSubtasks?: () => void;
  today: number;
  isCompleted: boolean;
  onFormDataChange: (formData: any) => void;
  onDescriptionUpdate: (description: string) => void;
}

export default function TaskDetailsTab({
  task,
  isEditing,
  formData,
  statuses,
  priorities,
  employees,
  taskTypes,
  subtaskCounts,
  onOpenSubtasks,
  today,
  isCompleted,
  onFormDataChange,
  onDescriptionUpdate
}: TaskDetailsTabProps) {
  const [isDescriptionModalOpen, setIsDescriptionModalOpen] = useState(false);
  const [modalContent, setModalContent] = useState('');
  
  const getPriorityColor = (priorityName: string) => {
    switch(priorityName) {
      case 'Низкий': return 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200';
      case 'Средний': return 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200';
      case 'Высокий': return 'bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-200';
      case 'Срочный': return 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200';
      default: return 'bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-200';
    }
  };

  const formatDate = (dateInput: string | Date | null) => {
    if (!dateInput) return 'Не указано';
    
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
        return 'Не указано';
      }
      
      const formatted = date.toLocaleString('ru-RU', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
      return formatted;
    } catch (error) {
      console.error('Error formatting date:', dateInput, error);
      return 'Не указано';
    }
  };

  const formatDateForInput = (dateInput?: string | Date) => {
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
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* ID задачи */}
      <div className="text-xs text-gray-500 dark:text-gray-400 flex-shrink-0">
        ID: #{task.id}
      </div>

      {isEditing ? (
        <div className="flex flex-col flex-1 min-h-0">
          <div className="max-h-[65%] shrink-0 overflow-y-auto overscroll-contain">
            {/* Название */}
            <div className="mb-3 flex-shrink-0">
              <input
                type="text"
                value={formData.taskName}
                onChange={(e) => onFormDataChange({...formData, taskName: e.target.value})}
                className="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded bg-white dark:bg-gray-700 text-slate-900 dark:text-slate-100 font-semibold"
                placeholder="Название задачи *"
                required
              />
            </div>

            {/* Список полей */}
            <div className="space-y-2 text-sm flex-shrink-0">
              {/* Приоритет */}
              <div className="flex items-center gap-3">
                <label className="text-slate-500 dark:text-slate-400 w-28 flex-shrink-0">Приоритет:</label>
                <select
                  value={formData.priorityId}
                  onChange={(e) => onFormDataChange({...formData, priorityId: Number(e.target.value)})}
                  className="flex-1 px-2 py-1 border border-slate-300 dark:border-slate-600 rounded bg-white dark:bg-gray-700 text-slate-900 dark:text-slate-100 text-sm"
                >
                  <option value="0">Не выбрано</option>
                  {priorities.map(priority => (
                    <option key={priority.id} value={priority.id}>{priority.priority}</option>
                  ))}
                </select>
              </div>

              {/* Тип задачи */}
              <div className="flex items-center gap-3">
                <label className="text-slate-500 dark:text-slate-400 w-28 flex-shrink-0">Тип задачи:</label>
                <select
                  value={formData.typeId}
                  onChange={(e) => onFormDataChange({...formData, typeId: Number(e.target.value)})}
                  className="flex-1 px-2 py-1 border border-slate-300 dark:border-slate-600 rounded bg-white dark:bg-gray-700 text-slate-900 dark:text-slate-100 text-sm"
                >
                  <option value="0">Не выбрано</option>
                  {taskTypes.map(taskType => (
                    <option key={taskType.id} value={taskType.id}>
                      {taskType.typeName}
                    </option>
                  ))}
                </select>
              </div>

              {/* Исполнитель */}
              <div className="flex items-center gap-3">
                <label className="text-slate-500 dark:text-slate-400 w-28 flex-shrink-0">Исполнитель:</label>
                <select
                  value={formData.executorId}
                  onChange={(e) => onFormDataChange({...formData, executorId: Number(e.target.value)})}
                  className="flex-1 px-2 py-1 border border-slate-300 dark:border-slate-600 rounded bg-white dark:bg-gray-700 text-slate-900 dark:text-slate-100 text-sm"
                >
                  <option value="0">Не назначен</option>
                  {Boolean(formData.executorId) && !employees.some(employee => employee.id === formData.executorId) && (
                    <option value={formData.executorId} disabled>
                      {formData.executorId === task.executorId ? task.executorName || 'Текущий исполнитель' : 'Исполнитель недоступен'}
                    </option>
                  )}
                  {employees.map(employee => (
                    <option key={employee.id} value={employee.id}>{employee.displayName || employee.Name}</option>
                  ))}
                </select>
              </div>

              {/* Дата начала */}
              <div className="flex items-center gap-3">
                <label className="text-slate-500 dark:text-slate-400 w-28 flex-shrink-0">Начало:</label>
                <input
                  type="datetime-local"
                  value={formatDateForInput(formData.startDate)}
                  onChange={(e) => onFormDataChange({...formData, startDate: e.target.value})}
                  className="flex-1 px-2 py-1 border border-slate-300 dark:border-slate-600 rounded bg-white dark:bg-gray-700 text-slate-900 dark:text-slate-100 text-sm"
                />
              </div>

              {/* Дедлайн */}
              <div className="flex items-center gap-3">
                <label className="text-slate-500 dark:text-slate-400 w-28 flex-shrink-0">Дедлайн:</label>
                <input
                  type="datetime-local"
                  value={formatDateForInput(formData.dedline)}
                  onChange={(e) => onFormDataChange({...formData, dedline: e.target.value})}
                  className="flex-1 px-2 py-1 border border-slate-300 dark:border-slate-600 rounded bg-white dark:bg-gray-700 text-slate-900 dark:text-slate-100 text-sm"
                />
              </div>
            </div>

          </div>

          {/* Описание на всю ширину */}
          <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-700 flex flex-col flex-1 min-h-0">
            <div className="flex items-center justify-between mb-2 flex-shrink-0">
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                Описание:
              </label>
              <button
                onClick={() => {
                  setModalContent(formData.description);
                  setIsDescriptionModalOpen(true);
                }}
                className="p-2 bg-gray-200 hover:bg-gray-300 dark:bg-gray-700 dark:hover:bg-gray-600 text-gray-900 dark:text-gray-100 rounded transition-colors cursor-pointer"
                title="Открыть в полноэкранном режиме"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4" />
                </svg>
              </button>
            </div>
            <div className="flex-1 min-h-0">
              <TiptapEditor
                content={formData.description}
                onChange={(html) => onFormDataChange({...formData, description: html})}
                editable={true}
                projectId={task.projectId || 0}
                taskId={task.id}
                showToolbar={false}
                customHeight="100%"
                minHeight="0"
              />
            </div>
          </div>
        </div>
      ) : (
        <div className="flex flex-col flex-1 min-h-0">
          <div className="@container max-h-[65%] shrink-0 overflow-y-auto overscroll-contain">
            {/* Название */}
            <div className="mb-4 flex-shrink-0">
              <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                {task.taskName}
              </h3>
            </div>

            <div className="grid items-start gap-x-5 gap-y-3 @min-[27rem]:grid-cols-[minmax(0,1fr)_auto]">
              {/* Список свойств */}
              <div className="min-w-0 space-y-2 wrap-anywhere text-sm">
                {/* Приоритет */}
                <div className="flex items-center gap-3">
                  <span className="text-slate-500 dark:text-slate-400 w-28 flex-shrink-0">Приоритет:</span>
                  {task.priorityName === 'Караул' ? (
                    <span className="relative inline-block rounded border border-orange-200 bg-orange-50 px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap text-orange-950 dark:border-orange-900 dark:bg-orange-950 dark:text-orange-200">
                      Караул
                      <PriorityFire className="pointer-events-none absolute -top-2 -right-3 size-5 text-sm" />
                    </span>
                  ) : (
                    <span className={`inline-block px-2.5 py-0.5 rounded text-xs font-medium ${task.priorityName ? getPriorityColor(task.priorityName) : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'}`}>
                      {task.priorityName || 'Не указан'}
                    </span>
                  )}
                </div>

                {/* Тип задачи */}
                <div className="flex items-center gap-3">
                  <span className="text-slate-500 dark:text-slate-400 w-28 flex-shrink-0">Тип задачи:</span>
                  {task.typeName ? (
                    <span
                      className="inline-block px-2.5 py-0.5 rounded text-xs font-medium"
                      style={{
                        backgroundColor: task.typeColor || '#6B7280',
                        color: getContrastTextColor(task.typeColor || '#6B7280'),
                      }}
                    >
                      {task.typeName}
                    </span>
                  ) : (
                    <span className="text-slate-500 dark:text-slate-400">Не указан</span>
                  )}
                </div>

                {/* Исполнитель */}
                <div className="flex items-center gap-3">
                  <span className="text-slate-500 dark:text-slate-400 w-28 flex-shrink-0">Исполнитель:</span>
                  <span className="text-slate-700 dark:text-slate-300">
                    {task.executorName || 'Не назначен'}
                  </span>
                </div>

                {/* Дата начала работ */}
                <div className="flex items-center gap-3">
                  <span className="text-slate-500 dark:text-slate-400 w-28 flex-shrink-0">Начало работ:</span>
                  <span className="text-slate-700 dark:text-slate-300">
                    {task.startDate ? formatDate(task.startDate) : 'Не указано'}
                  </span>
                </div>

                {/* Дедлайн */}
                <div className="flex items-center gap-3">
                  <span className="text-slate-500 dark:text-slate-400 w-28 flex-shrink-0">Дедлайн:</span>
                  <span className="text-slate-700 dark:text-slate-300">
                    {task.dedline ? (
                      <DeadlineDate date={task.dedline} today={today} isCompleted={isCompleted}>
                        {formatDate(task.dedline)}
                      </DeadlineDate>
                    ) : 'Не указан'}
                  </span>
                </div>

                {/* Родительская задача */}
                {task.parentId && (
                  <div className="flex items-center gap-3">
                    <span className="text-slate-500 dark:text-slate-400 w-28 flex-shrink-0">Родитель:</span>
                    <span className="text-slate-700 dark:text-slate-300">
                      #{task.parentId}
                    </span>
                  </div>
                )}
              </div>

              {(onOpenSubtasks || subtaskCounts) && (
                <SubtaskProgress
                  counts={subtaskCounts}
                  size="large"
                  onOpen={onOpenSubtasks}
                  className="justify-self-start"
                />
              )}
            </div>

          </div>

          {/* Описание/Цель задачи на всю ширину */}
          <TaskDescription
            key={task.id}
            taskId={task.id}
            projectId={task.projectId || 0}
            taskName={task.taskName}
            description={task.description || ''}
            onDescriptionUpdate={onDescriptionUpdate}
            isEditable={true}
          />
        </div>
      )}

      {/* Модальное окно для описания */}
      {isDescriptionModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/50" onClick={() => setIsDescriptionModalOpen(false)}></div>
          
          <div className="relative bg-white dark:bg-gray-800 rounded-lg shadow-xl w-full max-w-6xl h-[90vh] flex flex-col">
            {/* Заголовок */}
            <div className="p-6 border-b border-gray-200 dark:border-gray-700 flex items-center justify-between">
              <h2 className="text-xl font-bold text-gray-900 dark:text-gray-100">
                {task.taskName}
              </h2>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    onFormDataChange({...formData, description: modalContent});
                    setIsDescriptionModalOpen(false);
                  }}
                  className="px-4 py-2 bg-gray-600 hover:bg-gray-700 text-white rounded transition-colors cursor-pointer"
                >
                  Применить
                </button>
                <button
                  onClick={() => setIsDescriptionModalOpen(false)}
                  className="p-2 hover:bg-gray-100 dark:hover:bg-gray-700 rounded transition-colors cursor-pointer"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            </div>

            {/* Контент с редактором */}
            <div className="flex-1 overflow-hidden flex flex-col min-h-0">
              <TiptapEditor
                content={modalContent}
                onChange={setModalContent}
                editable={true}
                projectId={task.projectId || 0}
                taskId={task.id}
                isFullscreen={true}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
