'use client';

import { useConfirmation } from '@/components/ConfirmationProvider';
import { notify } from '@/lib/notifications';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { StatusTask } from '../../actions/statusActions';
import {
  createProjectStatus,
  setProjectStatusVisibility,
  updateProjectStatus,
  deleteProjectStatus,
  reorderProjectStatuses,
  createProjectStatusesFromDefault,
  createProjectStatusesFromTemplate
} from '../../actions/statusActions';

interface ProjectStatusEditorProps {
  projectId: number;
  initialStatuses: StatusTask[];
  templates: { id: number; templName: string }[];
}

export default function ProjectStatusEditor({ projectId, initialStatuses, templates }: ProjectStatusEditorProps) {
  const router = useRouter();
  const [isSaving, setIsSaving] = useState(false);
  const [statuses, setStatuses] = useState<StatusTask[]>(initialStatuses);
  const [newStatusName, setNewStatusName] = useState('');
  const [newHidden, setNewHidden] = useState(false);
  const [newStatusDescription, setNewStatusDescription] = useState('');
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingName, setEditingName] = useState('');
  const [editingDescription, setEditingDescription] = useState('');
  const [draggedId, setDraggedId] = useState<number | null>(null);
  const dragState = useRef<{ id: number; before: StatusTask[]; order: StatusTask[] } | null>(null);
  const [showCopyOptions, setShowCopyOptions] = useState(false);

  const handleVisibilityChange = async (status: StatusTask, hidden: boolean) => {
    if (isSaving) return;
    setIsSaving(true);
    try {
      const result = await setProjectStatusVisibility(projectId, status.id, hidden);
      if (!result.success) { notify(result.error || 'Не удалось сохранить видимость'); return; }
      setStatuses(current => current.map(item => item.id === status.id ? {...item, isHiddenByDefault: hidden} : item));
      notify('Видимость статуса сохранена', 'success');
      router.refresh();
    } catch { notify('Не удалось сохранить видимость'); }
    finally { setIsSaving(false); }
  };

  // Добавление статуса
  const handleAddStatus = async () => {
    if (!newStatusName.trim()) return;

    setIsSaving(true);
    const maxOrder = statuses.length > 0 ? Math.max(...statuses.map(s => s.stepOrder)) : 0;

    const result = await createProjectStatus({
      projectId,
      isHiddenByDefault: newHidden,
      status: newStatusName.trim(),
      description: newStatusDescription.trim() || undefined,
      stepOrder: maxOrder + 1
    });

    if (result.success && result.statusId) {
      const newStatus: StatusTask = {
        id: result.statusId,
        projectId,
        isHiddenByDefault: newHidden,
        status: newStatusName.trim(),
        statusEng: newStatusName.trim().replace(/\s+/g, '_'),
        description: newStatusDescription.trim() || undefined,
        stepOrder: maxOrder + 1
      };
      setStatuses([...statuses, newStatus]);
      setNewStatusName('');
      setNewHidden(false);
      setNewStatusDescription('');
      router.refresh();
    } else {
      alert(result.error || 'Ошибка при добавлении статуса');
    }
    setIsSaving(false);
  };

  // Редактирование статуса
  const handleEditStatus = (status: StatusTask) => {
    setEditingId(status.id);
    setEditingName(status.status);
    setEditingDescription(status.description || '');
  };

  const handleSaveEdit = async () => {
    if (!editingName.trim() || editingId === null) return;

    setIsSaving(true);
    const status = statuses.find(s => s.id === editingId);
    if (!status) return;

    const result = await updateProjectStatus({
      id: editingId,
      projectId,
      status: editingName.trim(),
      description: editingDescription.trim() || undefined,
      stepOrder: status.stepOrder
    });

    if (result.success) {
      setStatuses(statuses.map(s =>
        s.id === editingId
          ? { ...s, status: editingName.trim(), description: editingDescription.trim() || undefined }
          : s
      ));
      setEditingId(null);
      router.refresh();
    } else {
      alert(result.error || 'Ошибка при обновлении статуса');
    }
    setIsSaving(false);
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setEditingName('');
    setEditingDescription('');
  };

  // Копирование статусов по умолчанию
  const requestConfirmation = useConfirmation();

  const handleCopyFromDefault = async () => {
    if (!await requestConfirmation({
      title: 'Скопировать статусы по умолчанию?',
      message: 'В проекте появятся новые статусы.',
      confirmLabel: 'Скопировать',
      variant: 'neutral',
    })) return;

    setIsSaving(true);
    const result = await createProjectStatusesFromDefault(projectId);

    if (result.success) {
      router.refresh();
    } else {
      alert(result.error || 'Ошибка при копировании статусов');
    }
    setIsSaving(false);
  };

  // Копирование статусов из шаблона
  const handleCopyFromTemplate = async (templateId: number) => {
    if (!await requestConfirmation({
      title: 'Скопировать статусы из шаблона?',
      message: 'В проекте появятся новые статусы.',
      confirmLabel: 'Скопировать',
      variant: 'neutral',
    })) return;

    setIsSaving(true);
    const result = await createProjectStatusesFromTemplate(projectId, templateId);

    if (result.success) {
      setShowCopyOptions(false);
      router.refresh();
    } else {
      alert(result.error || 'Ошибка при копировании статусов из шаблона');
    }
    setIsSaving(false);
  };

  // Удаление статуса
  const handleDeleteStatus = async (statusId: number) => {
    if (!await requestConfirmation({ title: 'Удалить статус?', message: 'Это действие нельзя отменить.' })) return;

    setIsSaving(true);
    const result = await deleteProjectStatus(statusId, projectId);

    if (result.success) {
      const newStatuses = statuses.filter(s => s.id !== statusId);
      const reordered = newStatuses.map((s, index) => ({
        ...s,
        stepOrder: index + 1
      }));

      await reorderProjectStatuses(projectId, reordered.map(s => s.id));
      setStatuses(reordered);
      router.refresh();
    } else {
      alert(result.error || 'Ошибка при удалении шага');
    }
    setIsSaving(false);
  };

  const saveStatusOrder = async (next: StatusTask[], before: StatusTask[]) => {
    if (next.every((status, index) => status.id === before[index]?.id)) return;
    setIsSaving(true);
    try {
      const result = await reorderProjectStatuses(projectId, next.map(status => status.id));
      if (!result.success) throw new Error(result.error);
      setStatuses(next);
      notify('Порядок статусов сохранён', 'success');
      router.refresh();
    } catch {
      setStatuses(before);
      notify('Не удалось сохранить порядок статусов');
    } finally {
      setIsSaving(false);
    }
  };

  const moveStatus = (statusId: number, direction: -1 | 1) => {
    if (isSaving || dragState.current || editingId !== null) return;
    const index = statuses.findIndex(status => status.id === statusId);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= statuses.length) return;
    const next = [...statuses];
    [next[index], next[target]] = [next[target], next[index]];
    const reordered = next.map((status, position) => ({...status, stepOrder: position + 1}));
    setStatuses(reordered);
    void saveStatusOrder(reordered, statuses);
  };

  const handleDragStart = (event: React.DragEvent, statusId: number) => {
    if (isSaving || editingId !== null) { event.preventDefault(); return; }
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', String(statusId));
    dragState.current = {id: statusId, before: statuses, order: statuses};
    setDraggedId(statusId);
  };

  const handleDragOver = (event: React.DragEvent, targetId: number) => {
    const drag = dragState.current;
    if (!drag || isSaving) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    if (drag.id === targetId) return;
    const from = drag.order.findIndex(status => status.id === drag.id);
    const to = drag.order.findIndex(status => status.id === targetId);
    if (from < 0 || to < 0 || from === to) return;
    const next = [...drag.order];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    drag.order = next.map((status, index) => ({...status, stepOrder: index + 1}));
    setStatuses(drag.order);
  };

  const handleDragEnd = (event: React.DragEvent) => {
    const drag = dragState.current;
    dragState.current = null;
    setDraggedId(null);
    if (!drag) return;
    if (event.dataTransfer.dropEffect === 'none') { setStatuses(drag.before); return; }
    void saveStatusOrder(drag.order, drag.before);
  };

  return (
    <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-6">
      <h2 className="text-xl font-bold mb-4 text-gray-900 dark:text-white">
        Статусы задач проекта
      </h2>

      {statuses.length > 0 ? (
        <div className="space-y-2 mb-4">
          {statuses.map((status, index) => (
            <div
              key={status.id}
              onDragOver={(e) => handleDragOver(e, status.id)}
              onDrop={event => { if (dragState.current) event.preventDefault(); }}
              className={`
                flex items-center gap-3 p-3 border rounded-lg transition-all
                ${draggedId === status.id ? 'opacity-50 scale-95' : 'opacity-100 scale-100'}
                bg-gray-50 dark:bg-gray-700 border-gray-300 dark:border-gray-600
                hover:bg-gray-100 dark:hover:bg-gray-600 hover:shadow-md
              `}
            >
              <div
                draggable={!isSaving && editingId === null}
                onDragStart={event => handleDragStart(event, status.id)}
                onDragEnd={handleDragEnd}
                title="Перетащить статус"
                aria-label={`Перетащить статус ${status.status}`}
                className={`flex shrink-0 select-none items-center gap-3 ${isSaving || editingId !== null ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'}`}
              >
                <span aria-hidden="true" className="text-lg text-gray-400 dark:text-gray-500">⋮⋮</span>
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gray-200 text-sm font-bold text-gray-700 dark:bg-gray-600 dark:text-gray-300">
                  {status.stepOrder}
                </span>
              </div>

              {editingId === status.id ? (
                <div className="min-w-0 flex-1 space-y-2">
                    <input
                      type="text"
                      value={editingName}
                      onChange={(e) => setEditingName(e.target.value)}
                      className="w-full px-3 py-1.5 border border-gray-300 dark:border-gray-600 rounded 
                               bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 font-medium"
                      placeholder="Название статуса"
                      autoFocus
                    />
                    <textarea
                      value={editingDescription}
                      onChange={(e) => setEditingDescription(e.target.value)}
                      rows={2}
                      className="w-full px-3 py-1.5 border border-gray-300 dark:border-gray-600 rounded 
                               bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 text-sm"
                      placeholder="Описание (необязательно)"
                    />
                  </div>
              ) : (
                <div className="min-w-0 flex-1">
                    <div className="text-gray-900 dark:text-gray-100 font-medium">
                      {status.status}
                    </div>
                    {status.description && (
                      <div className="text-sm text-gray-500 dark:text-gray-400 mt-1">
                        {status.description}
                      </div>
                    )}
                  </div>
              )}
              <div className="flex shrink-0 flex-col items-end gap-3 self-start">
                <div className="flex gap-3">
                  <button type="button" title="Переместить вверх" aria-label={`Переместить ${status.status} вверх`}
                    disabled={isSaving || draggedId !== null || editingId !== null || index === 0}
                    onClick={() => moveStatus(status.id, -1)}
                    className="rounded bg-gray-600 px-3 py-1.5 text-sm text-white hover:bg-gray-700 disabled:cursor-default disabled:opacity-40">↑</button>
                  <button type="button" title="Переместить вниз" aria-label={`Переместить ${status.status} вниз`}
                    disabled={isSaving || draggedId !== null || editingId !== null || index === statuses.length - 1}
                    onClick={() => moveStatus(status.id, 1)}
                    className="rounded bg-gray-600 px-3 py-1.5 text-sm text-white hover:bg-gray-700 disabled:cursor-default disabled:opacity-40">↓</button>
                  {editingId === status.id ? (
                    <>
                      <button
                    onClick={handleSaveEdit}
                    disabled={isSaving}
                    className="px-3 py-1.5 bg-green-600 hover:bg-green-700 text-white rounded text-sm font-medium self-start"
                  >
                    ✓
                  </button>
                  <button
                    onClick={handleCancelEdit}
                    disabled={isSaving}
                    className="px-3 py-1.5 bg-gray-500 hover:bg-gray-600 text-white rounded text-sm font-medium self-start"
                  >
                    ✕
                  </button>
                    </>
                  ) : (
                    <>
                      <button
                    onClick={() => handleEditStatus(status)}
                    disabled={isSaving}
                    className="px-3 py-1.5 bg-gray-600 hover:bg-gray-700 text-white rounded text-sm self-start"
                    title="Редактировать"
                  >
                    ✏️
                  </button>
                  <button
                    onClick={() => handleDeleteStatus(status.id)}
                    disabled={isSaving}
                    className="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded text-sm self-start"
                    title="Удалить"
                  >
                    🗑️
                  </button>
                    </>
                  )}
                </div>
                <label className="flex max-w-48 cursor-pointer items-start gap-2 text-xs text-gray-600 dark:text-gray-300" onClick={event => event.stopPropagation()}>
                <input type="checkbox" checked={Boolean(status.isHiddenByDefault)} disabled={isSaving}
                  onChange={event => handleVisibilityChange(status, event.target.checked)} />
                Скрыт по умолчанию на доске
              </label>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="mb-6">
          <div className="text-center py-6 mb-4 bg-yellow-50 dark:bg-yellow-900/20 rounded-lg border-2 border-yellow-200 dark:border-yellow-800">
            <p className="text-gray-700 dark:text-gray-300 font-medium mb-4">
              ⚠️ У проекта нет статусов задач
            </p>
            <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">
              Вы можете скопировать статусы по умолчанию или из шаблона
            </p>
            
            <div className="flex flex-col sm:flex-row gap-3 justify-center items-center">
              <button
                onClick={handleCopyFromDefault}
                disabled={isSaving}
                className="px-6 py-3 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-400 
                         text-white rounded-lg font-medium transition-colors shadow-md hover:shadow-lg"
              >
                📋 Скопировать статусы по умолчанию
              </button>
              
              {templates.length > 0 && (
                <div className="relative">
                  <button
                    onClick={() => setShowCopyOptions(!showCopyOptions)}
                    disabled={isSaving}
                    className="px-6 py-3 bg-green-600 hover:bg-green-700 disabled:bg-gray-400 
                             text-white rounded-lg font-medium transition-colors shadow-md hover:shadow-lg"
                  >
                    📑 Скопировать из шаблона
                  </button>
                  
                  {showCopyOptions && (
                    <div className="absolute top-full left-0 mt-2 bg-white dark:bg-gray-800 
                                  border border-gray-300 dark:border-gray-600 rounded-lg shadow-xl 
                                  min-w-[280px] max-h-60 overflow-y-auto z-10">
                      {templates.map(template => (
                        <button
                          key={template.id}
                          onClick={() => handleCopyFromTemplate(template.id)}
                          disabled={isSaving}
                          className="w-full text-left px-4 py-3 hover:bg-gray-100 dark:hover:bg-gray-700 
                                   text-gray-900 dark:text-gray-100 border-b border-gray-200 dark:border-gray-700
                                   last:border-b-0 transition-colors"
                        >
                          {template.templName}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <label className="mb-3 flex items-center gap-2 text-sm">
        <input type="checkbox" checked={newHidden} disabled={isSaving} onChange={event => setNewHidden(event.target.checked)} />
        Новый статус: скрыт по умолчанию на доске
      </label>
      {/* Добавление нового статуса */}
      <div className="space-y-2">
        <div className="flex gap-2">
          <div className="flex-1 space-y-2">
            <input
              type="text"
              value={newStatusName}
              onChange={(e) => setNewStatusName(e.target.value)}
              onKeyPress={(e) => e.key === 'Enter' && !e.shiftKey && handleAddStatus()}
              className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg 
                       bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100
                       focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              placeholder="Название нового статуса"
            />
            <textarea
              value={newStatusDescription}
              onChange={(e) => setNewStatusDescription(e.target.value)}
              rows={2}
              className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg 
                       bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100
                       focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm"
              placeholder="Описание статуса (необязательно)"
            />
          </div>
          <button
            onClick={handleAddStatus}
            disabled={isSaving || !newStatusName.trim()}
            className="px-6 py-2 bg-green-600 hover:bg-green-700 disabled:bg-gray-400 
                     text-white rounded-lg font-medium transition-colors whitespace-nowrap self-start"
          >
            + Добавить статус
          </button>
        </div>
      </div>

      <p className="mt-4 text-sm text-gray-500 dark:text-gray-400">
        💡 Перетаскивайте статус за точки или номер слева. Стрелки справа перемещают на одну позицию.
      </p>
    </div>
  );
}
