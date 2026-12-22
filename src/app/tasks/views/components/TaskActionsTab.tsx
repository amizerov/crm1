'use client';

import { useConfirmation } from '@/components/ConfirmationProvider';
import { notify } from '@/lib/notifications';
import { useState, useTransition, useEffect, useId, useRef } from 'react';
import { addTaskAction, attachFilesToTaskAction, getTaskActions, updateTaskAction, deleteTaskAction, TaskAction } from '../../actions/taskActions';
import { ChecklistItem } from '../../actions/taskChecklist';
import { validateCommentAttachments } from '../../taskCommentAttachments';
import TaskChecklist from './TaskChecklist';
import TaskDependenciesTab, { type TaskDependenciesTabProps } from './TaskDependenciesTab';
import TaskCommentSendButton from './TaskCommentSendButton';

const tabs = [['checklist', 'Чеклист'], ['comments', 'Комментарии'], ['dependencies', 'Связи']] as const;
type ActionsTab = typeof tabs[number][0];

interface TaskActionsTabProps {
  taskId: number;
  currentUserId: number;
  initialActions: TaskAction[];
  initialChecklist: ChecklistItem[];
  initialSubtab?: ActionsTab;
  dependencyPanel: Omit<TaskDependenciesTabProps, 'taskId'>;
  onActionsUpdate?: (refreshFiles?: boolean) => void | Promise<void>;
}

function PaperclipIcon({ className }: { className: string }) {
  return (
    <svg aria-hidden="true" className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15.172 7l-6.586 6.586a2 2 0 102.828 2.828l6.586-6.586a4 4 0 00-5.657-5.657l-6.586 6.586a6 6 0 108.485 8.485L20 13" />
    </svg>
  );
}

export default function TaskActionsTab({ 
  taskId, 
  currentUserId, 
  initialActions,
  initialChecklist,
  initialSubtab = 'checklist',
  dependencyPanel,
  onActionsUpdate 
}: TaskActionsTabProps) {
  const [activeSubtab, setActiveSubtab] = useState(initialSubtab);
  const tabsId = useId();
  const [actions, setActions] = useState<TaskAction[]>(initialActions);
  const [checklist, setChecklist] = useState<ChecklistItem[]>(initialChecklist);
  const [newComment, setNewComment] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const fileInput = useRef<HTMLInputElement>(null);
  const [sendingComment, setSendingComment] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingText, setEditingText] = useState('');
  const [isPending, startTransition] = useTransition();
  const [processingId, setProcessingId] = useState<number | null>(null);

  // Синхронизация с initialActions и initialChecklist при их изменении
  useEffect(() => {
    setActions(initialActions);
  }, [initialActions]);

  useEffect(() => {
    setChecklist(initialChecklist);
  }, [initialChecklist]);

  const handleAddComment = () => {
    const comment = newComment.trim();
    if (!comment || isPending || sendingComment) return;
    if (files.length && comment.length > 10_000) {
      notify('Введите комментарий длиной до 10 000 символов.');
      return;
    }
    const attachments = files.length ? new FormData() : undefined;
    if (attachments) files.forEach(file => attachments.append('files', file));

    startTransition(async () => {
      try {
        await addTaskAction(taskId, comment, currentUserId, attachments);
      } catch (error) {
        console.error('Error adding comment:', error);
        notify('Не удалось сохранить комментарий.');
        return;
      }
      setNewComment('');
      setFiles([]);
      try {
        if (onActionsUpdate) await onActionsUpdate(Boolean(attachments));
        else setActions(await getTaskActions(taskId));
      } catch {
        notify('Комментарий сохранён. Обновите список комментариев.');
      }
    });
  };

  const handleStartEdit = (action: TaskAction) => {
    setEditingId(action.id);
    setEditingText(action.description);
  };

  const handleAttachToSavedComment = (actionId: number, selectedFiles: File[]) => {
    if (!selectedFiles.length || isPending || sendingComment) return;
    const error = validateCommentAttachments(selectedFiles);
    if (error) {
      notify(error);
      return;
    }
    const attachments = new FormData();
    selectedFiles.forEach(file => attachments.append('files', file));
    setProcessingId(actionId);
    startTransition(async () => {
      try {
        const result = await attachFilesToTaskAction(taskId, actionId, attachments);
        if (result.error) {
          notify(result.error);
          return;
        }
        try {
          if (onActionsUpdate) await onActionsUpdate(true);
          else setActions(await getTaskActions(taskId));
          notify('Файлы прикреплены.', 'success');
        } catch {
          notify('Файлы прикреплены. Переоткройте вкладку «Действия», чтобы увидеть их.');
        }
      } catch {
        notify('Не удалось прикрепить файлы.');
      } finally {
        setProcessingId(null);
      }
    });
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setEditingText('');
  };

  const handleSaveEdit = (actionId: number) => {
    if (!editingText.trim()) return;

    // Сохраняем старое значение для отката
    const oldAction = actions.find(a => a.id === actionId);
    
    // Оптимистичное обновление
    setActions(prev => prev.map(a => 
      a.id === actionId 
        ? { ...a, description: editingText.trim(), dtu: new Date().toISOString() }
        : a
    ));
    
    setEditingId(null);
    setEditingText('');
    setProcessingId(actionId);
    
    startTransition(async () => {
      try {
        await updateTaskAction(actionId, editingText.trim());
        if (onActionsUpdate) {
          await onActionsUpdate();
        }
      } catch (error) {
        console.error('Error updating comment:', error);
        alert('Ошибка при обновлении комментария');
        // Откатываем при ошибке
        if (oldAction) {
          setActions(prev => prev.map(a => a.id === actionId ? oldAction : a));
        }
      } finally {
        setProcessingId(null);
      }
    });
  };

  const requestConfirmation = useConfirmation();

  const handleDelete = async (actionId: number) => {
    if (!await requestConfirmation({ title: 'Удалить комментарий?' })) return;

    // Сохраняем для отката
    const deletedAction = actions.find(a => a.id === actionId);
    
    // Оптимистичное удаление
    setActions(prev => prev.filter(a => a.id !== actionId));
    setProcessingId(actionId);
    
    startTransition(async () => {
      try {
        await deleteTaskAction(actionId);
        if (onActionsUpdate) {
          await onActionsUpdate();
        }
      } catch (error) {
        console.error('Error deleting comment:', error);
        alert('Ошибка при удалении комментария');
        // Откатываем при ошибке
        if (deletedAction) {
          setActions(prev => [...prev, deletedAction].sort((a, b) => 
            new Date(b.dtc).getTime() - new Date(a.dtc).getTime()
          ));
        }
      } finally {
        setProcessingId(null);
      }
    });
  };

  const formatDateTime = (dateStr: string) => {
    const date = new Date(dateStr);
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    const minutes = Math.floor(diff / 60000);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);

    if (minutes < 1) return 'только что';
    if (minutes < 60) return `${minutes} мин назад`;
    if (hours < 24) return `${hours} ч назад`;
    if (days === 1) return 'вчера';
    if (days < 7) return `${days} дн назад`;

    return date.toLocaleDateString('ru-RU', { 
      day: 'numeric', 
      month: 'short',
      year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined
    });
  };

  return (
    <div className="flex h-full flex-col">
      <div
        role="tablist"
        aria-label="Действия по задаче"
        className="mb-4 flex shrink-0 gap-0.5 overflow-x-auto px-2 pt-1 shadow-[inset_0_-1px_0_var(--color-slate-300)] dark:shadow-[inset_0_-1px_0_var(--color-slate-600)]"
        onKeyDown={event => {
          const index = tabs.findIndex(([id]) => id === activeSubtab);
          const next = {
            Home: tabs[0][0],
            End: tabs[tabs.length - 1][0],
            ArrowLeft: tabs[(index + tabs.length - 1) % tabs.length][0],
            ArrowRight: tabs[(index + 1) % tabs.length][0],
          } as const;
          if (!Object.hasOwn(next, event.key)) return;
          const id = next[event.key as keyof typeof next];
          event.preventDefault();
          setActiveSubtab(id);
          document.getElementById(`${tabsId}-${id}-tab`)?.focus();
        }}
      >
        {tabs.map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`${tabsId}-${id}-tab`}
            aria-controls={`${tabsId}-${id}-panel`}
            aria-selected={activeSubtab === id}
            tabIndex={activeSubtab === id ? 0 : -1}
            onClick={() => setActiveSubtab(id)}
            className={`relative shrink-0 cursor-pointer whitespace-nowrap rounded-t-lg border border-b-0 px-4 text-sm font-medium transition-all ${activeSubtab === id
              ? 'z-10 border-slate-300 bg-white py-2.5 text-slate-900 after:absolute after:right-0 after:bottom-0 after:left-0 after:h-px after:bg-white dark:border-slate-600 dark:bg-gray-800 dark:text-slate-100 dark:after:bg-gray-800'
              : 'mt-1 border-slate-300 bg-slate-200 py-2 text-slate-600 hover:bg-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-slate-700'}`}
          >
            {label}
          </button>
        ))}
      </div>

      <div
        role="tabpanel"
        id={`${tabsId}-dependencies-panel`}
        aria-labelledby={`${tabsId}-dependencies-tab`}
        hidden={activeSubtab !== 'dependencies'}
        className="min-h-0 flex-1 overflow-y-auto"
      >
        {activeSubtab === 'dependencies' && (
          <TaskDependenciesTab taskId={taskId} {...dependencyPanel} />
        )}
      </div>

      <div
        role="tabpanel"
        id={`${tabsId}-checklist-panel`}
        aria-labelledby={`${tabsId}-checklist-tab`}
        hidden={activeSubtab !== 'checklist'}
        className="min-h-0 flex-1 overflow-y-auto"
      >
        <TaskChecklist
          taskId={taskId}
          currentUserId={currentUserId}
          checklist={checklist}
          onUpdate={onActionsUpdate}
        />
      </div>

      <div
        role="tabpanel"
        id={`${tabsId}-comments-panel`}
        aria-labelledby={`${tabsId}-comments-tab`}
        hidden={activeSubtab !== 'comments'}
        className={activeSubtab === 'comments' ? 'flex min-h-0 flex-1 flex-col overflow-y-auto' : 'hidden'}
      >
        {/* Форма добавления комментария */}
        <div className="flex-shrink-0 mb-4">
          <div className="flex gap-2 items-start">
            <div className="w-8 h-8 rounded-full bg-blue-500 flex items-center justify-center text-white text-sm font-medium flex-shrink-0">
              {actions.find(a => a.userId === currentUserId)?.userName?.charAt(0)?.toUpperCase() || 'Я'}
            </div>
            <div className="flex-1">
              <textarea
                value={newComment}
                onChange={(e) => setNewComment(e.target.value)}
                placeholder="Напишите комментарий или заметку..."
                className="
                  w-full px-3 py-2
                  text-sm
                  border border-gray-300 dark:border-gray-600
                  rounded-lg
                  bg-white dark:bg-gray-700
                  text-gray-900 dark:text-gray-100
                  placeholder-gray-400 dark:placeholder-gray-500
                  focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent
                  resize-none
                  transition-all
                "
                rows={3}
                disabled={isPending || sendingComment}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                    handleAddComment();
                  }
                }}
              />
              <input ref={fileInput} type="file" multiple hidden onChange={event => {
                const nextFiles = [...files, ...Array.from(event.currentTarget.files ?? [])];
                event.currentTarget.value = '';
                const error = validateCommentAttachments(nextFiles);
                if (error) notify(error);
                else setFiles(nextFiles);
              }} />
              {newComment.trim() && files.length > 0 && (
                <ul className="mt-2 space-y-1 text-sm text-slate-700 dark:text-slate-300">
                  {files.map((file, index) => (
                    <li key={index} className="flex items-center gap-2">
                      <span className="min-w-0 wrap-anywhere">{file.name}</span>
                      <button type="button" aria-label={`Убрать файл ${file.name}`} disabled={isPending || sendingComment}
                        className="shrink-0 cursor-pointer px-1 hover:text-red-600 disabled:opacity-50"
                        onClick={() => setFiles(current => current.filter((_, fileIndex) => fileIndex !== index))}>
                        ×
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {newComment.trim() && (
                <>
                  <div className="flex flex-wrap gap-2 mt-2">
                    <TaskCommentSendButton key={taskId} taskId={taskId} comment={newComment} files={files} disabled={isPending}
                      onSendingChange={setSendingComment}
                      onSent={async () => {
                        setNewComment('');
                        setFiles([]);
                        if (onActionsUpdate) await onActionsUpdate(files.length > 0);
                        else setActions(await getTaskActions(taskId));
                      }} />
                    <button
                      onClick={handleAddComment}
                      disabled={isPending || sendingComment || !newComment.trim()}
                      className="
                        px-4 py-1.5
                        text-sm font-medium
                        bg-gray-100 hover:bg-gray-200 dark:bg-gray-700 dark:hover:bg-gray-600
                        disabled:opacity-50 disabled:cursor-not-allowed
                        text-gray-700 dark:text-gray-200
                        rounded
                        transition-colors
                        cursor-pointer
                      "
                    >
                      {isPending ? 'Сохранение...' : 'Сохранить без письма'}
                    </button>
                    <button
                      onClick={() => { setNewComment(''); setFiles([]); }}
                      disabled={isPending || sendingComment}
                      className="
                        px-4 py-1.5
                        text-sm font-medium
                        text-gray-700 dark:text-gray-300
                        hover:bg-gray-100 dark:hover:bg-gray-600
                        rounded
                        transition-colors
                        cursor-pointer
                      "
                    >
                      Отмена
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInput.current?.click()}
                      disabled={isPending || sendingComment}
                      className="ml-auto grid size-8 shrink-0 cursor-pointer place-items-center self-center rounded text-gray-600 hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-50 dark:text-gray-300 dark:hover:bg-gray-700"
                      aria-label="Прикрепить файлы"
                      title="Прикрепить файлы (до 10 файлов общим размером до 4 МБ)"
                    >
                      <PaperclipIcon className="size-5" />
                    </button>
                  </div>
                  <div className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                    Ctrl+Enter — сохранить без письма
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Список комментариев */}
        <div className="flex-1 overflow-y-auto space-y-4">
          {actions.length === 0 ? (
            <div className="text-center py-12 text-gray-500 dark:text-gray-400">
              <p className="text-lg mb-2">📝</p>
              <p className="text-sm">Пока нет комментариев</p>
              <p className="text-xs mt-1">Добавьте первый комментарий или заметку</p>
            </div>
          ) : (
            actions.map((action) => {
              const isSubtaskComment = action.taskId !== taskId;
              const isEditing = !isSubtaskComment && editingId === action.id;
              const isProcessing = processingId === action.id;
              const isOwnComment = action.userId === currentUserId;

              return (
                <div
                  key={action.id}
                  className="flex gap-2 items-start group/comment"
                >
                  {/* Аватар */}
                  <div className="w-8 h-8 rounded-full bg-gray-400 dark:bg-gray-600 flex items-center justify-center text-white text-sm font-medium flex-shrink-0">
                    {action.userName?.charAt(0)?.toUpperCase() || 'U'}
                  </div>

                  {/* Контент комментария */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-baseline gap-2 mb-1">
                      <span className="text-sm font-medium text-gray-900 dark:text-gray-100">
                        {action.userName || 'Пользователь'}
                      </span>
                      <span className="text-xs text-gray-500 dark:text-gray-400">
                        {formatDateTime(action.dtc)}
                      </span>
                      {action.dtu && (
                        <span className="text-xs text-gray-400 dark:text-gray-500">
                          (изм.)
                        </span>
                      )}
                      {isOwnComment && !isSubtaskComment && !isEditing && (
                        <label className="ml-auto grid size-8 shrink-0 cursor-pointer place-items-center self-center rounded text-gray-600 hover:bg-gray-100 focus-within:ring-2 focus-within:ring-blue-500 has-disabled:cursor-not-allowed has-disabled:opacity-50 dark:text-gray-300 dark:hover:bg-gray-700"
                          title="Прикрепить файлы к комментарию">
                          <input type="file" multiple className="sr-only" aria-label="Прикрепить файлы к комментарию"
                            disabled={isProcessing || isPending || sendingComment} onChange={event => {
                              const selectedFiles = Array.from(event.currentTarget.files ?? []);
                              event.currentTarget.value = '';
                              handleAttachToSavedComment(action.id, selectedFiles);
                            }} />
                          <PaperclipIcon className="size-4" />
                        </label>
                      )}
                    </div>

                    {isSubtaskComment && (
                      <p className="mb-1 text-xs font-medium wrap-anywhere text-slate-500 dark:text-slate-400">
                        Подзадача #{action.taskId}{action.subtaskName ? ` · ${action.subtaskName}` : ''}
                      </p>
                    )}

                    {isEditing ? (
                      <>
                        <textarea
                          value={editingText}
                          onChange={(e) => setEditingText(e.target.value)}
                          className="
                            w-full px-3 py-2
                            text-sm
                            border border-gray-300 dark:border-gray-600
                            rounded-lg
                            bg-white dark:bg-gray-700
                            text-gray-900 dark:text-gray-100
                            focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent
                            resize-none
                          "
                          rows={3}
                          disabled={isProcessing}
                          autoFocus
                        />
                        <div className="flex gap-2 mt-2">
                          <button
                            onClick={() => handleSaveEdit(action.id)}
                            disabled={isProcessing || !editingText.trim()}
                            className="
                              px-3 py-1
                              text-xs font-medium
                              bg-blue-600 hover:bg-blue-700
                              disabled:bg-blue-400 disabled:cursor-not-allowed
                              text-white
                              rounded
                              transition-colors
                              cursor-pointer
                            "
                          >
                            {isProcessing ? 'Сохранение...' : 'Сохранить'}
                          </button>
                          <button
                            onClick={handleCancelEdit}
                            disabled={isProcessing}
                            className="
                              px-3 py-1
                              text-xs font-medium
                              text-gray-700 dark:text-gray-300
                              hover:bg-gray-100 dark:hover:bg-gray-600
                              rounded
                              transition-colors
                              cursor-pointer
                            "
                          >
                            Отмена
                          </button>
                        </div>
                      </>
                    ) : (
                      <>
                        <p className="text-sm text-gray-700 dark:text-gray-300 whitespace-pre-wrap break-words">
                          {action.description}
                        </p>
                        {Boolean(action.attachments?.length) && (
                          <ul className="mt-2 space-y-1 text-sm">
                            {action.attachments?.map(file => (
                              <li key={file.id}>
                                <a href={`/api/files/task/${file.id}?download=1`} download={file.originalName}
                                  className="wrap-anywhere text-blue-700 underline dark:text-blue-300">
                                  {file.originalName}
                                </a>
                              </li>
                            ))}
                          </ul>
                        )}
                        {!isSubtaskComment && (
                          <div className="mt-2 opacity-0 pointer-events-none transition-opacity group-hover/comment:opacity-100 group-hover/comment:pointer-events-auto group-focus-within/comment:opacity-100 group-focus-within/comment:pointer-events-auto">
                            <TaskCommentSendButton taskId={taskId} actionId={action.id} comment={action.description}
                              compact disabled={isProcessing || isPending || sendingComment}>
                              {isOwnComment && !isProcessing && <>
                                <button
                                  onClick={() => handleStartEdit(action)}
                                  className="
                                    text-xs
                                    text-gray-500 hover:text-gray-700
                                    dark:text-gray-400 dark:hover:text-gray-200
                                    transition-colors
                                    cursor-pointer
                                  "
                                >
                                  Изменить
                                </button>
                                <span className="text-gray-300 dark:text-gray-600">•</span>
                                <button
                                  onClick={() => handleDelete(action.id)}
                                  className="
                                    text-xs
                                    text-gray-500 hover:text-red-600
                                    dark:text-gray-400 dark:hover:text-red-400
                                    transition-colors
                                    cursor-pointer
                                  "
                                >
                                  Удалить
                                </button>
                              </>}
                            </TaskCommentSendButton>
                          </div>
                        )}

                        {isProcessing && (
                          <div className="text-xs text-gray-500 dark:text-gray-400 mt-2">
                            Обработка...
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
