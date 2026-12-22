'use client';

import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import Image from 'next/image';
import { useConfirmation } from '@/components/ConfirmationProvider';
import { notify } from '@/lib/notifications';
import { getProjectMembers, type ProjectMember } from '../actions/getMembers';
import {
  getProjectMessages,
  addProjectMessage,
  updateProjectMessageText,
  deleteProjectMessage,
  ProjectMessage
} from '../actions/getMessages';
import { uploadProjectDocument } from '../actions/uploadDocument';
import { buildMessageDescription, parseMessageDescription, type DiscussionAttachment } from '../messageContent';
import { clipboardImageFiles, isChatImageName, isChatImageType } from '../chatImages';
import { isProjectDocumentUrl } from '../documentPath';
import styles from './Discussion.module.css';
import MessageActions from './MessageActions';
import DiscussionMarkdown from './DiscussionMarkdown';
import DiscussionFormDialog, { discussionFieldClass } from './DiscussionFormDialog';
import { getProjectMessageLocation, moveProjectDiscussionMessages, type ProjectDiscussion } from '../actions/projectDiscussions';
import { discussionTitleMaxLength } from '../discussionLinks';

interface DiscussionProps {
  projectId: number;
  currentUserId: number;
  discussionId: number | null;
  draft?: { replyTo?: number; quote?: string };
  focusedMessageId?: number;
  discussions: ProjectDiscussion[];
  canManageProject: boolean;
  onOpenDiscussion: (id: number | null, messageId?: number) => void;
  onContinueDiscussion: (messageId: number, quote: string) => void;
  onDiscussionsChanged: () => void;
}

interface DraftAttachment {
  file: File;
  previewUrl?: string;
}

type FeedbackDialogVariant = 'danger' | 'warning' | 'info';

interface FeedbackDialogState {
  title: string;
  message: string;
  variant: FeedbackDialogVariant;
  confirmLabel: string;
}

const dayFormat = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
const timeFormat = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' });
const chatButton = 'cursor-pointer rounded px-2 py-1 text-xs text-gray-600 hover:bg-gray-100 disabled:opacity-50 dark:text-gray-300 dark:hover:bg-gray-700';
const chatWidth = 'mx-auto w-full max-w-[760px]';

export default function Discussion({
  projectId, currentUserId, discussionId, draft, focusedMessageId, discussions, canManageProject,
  onOpenDiscussion, onContinueDiscussion, onDiscussionsChanged,
}: DiscussionProps) {
  const requestConfirmation = useConfirmation();
  const [messages, setMessages] = useState<ProjectMessage[]>([]);
  const [newMessage, setNewMessage] = useState('');
  const [selectedFiles, setSelectedFiles] = useState<DraftAttachment[]>([]);
  const [editingMessageId, setEditingMessageId] = useState<number | null>(null);
  const [editingText, setEditingText] = useState('');
  const [showEditPreview, setShowEditPreview] = useState(false);
  const [processingMessageId, setProcessingMessageId] = useState<number | null>(null);
  const [isSendingMessage, setIsSendingMessage] = useState(false);
  const [isLoading, setIsLoading] = useState(!draft);
  const [draftTitle, setDraftTitle] = useState('');
  const [selectedMessages, setSelectedMessages] = useState<number[] | null>(null);
  const [showMoveDialog, setShowMoveDialog] = useState(false);
  const [moveTarget, setMoveTarget] = useState('');
  const [feedbackDialog, setFeedbackDialog] = useState<FeedbackDialogState | null>(null);
  const [replyTo, setReplyTo] = useState<number | null>(draft?.replyTo ?? null);
  const [search, setSearch] = useState('');
  const [jumpTo, setJumpTo] = useState<{ id: number } | null>(null);
  const [atEnd, setAtEnd] = useState(!focusedMessageId);
  const [missingAvatars, setMissingAvatars] = useState<number[]>([]);
  const [members, setMembers] = useState<ProjectMember[] | null>(null);
  const [onlineUsers, setOnlineUsers] = useState<Set<number> | null>(null);
  const [typing, setTyping] = useState<Record<number, { name: string; until: number }>>({});
  const messagesContainerRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const editTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previewUrls = useRef(new Set<string>());
  const uploadedFiles = useRef(new WeakMap<File, DiscussionAttachment>());
  const messagesRef = useRef<ProjectMessage[]>([]);
  const isRefreshingRef = useRef(false);
  const refreshAgain = useRef(false);
  const stayAtEnd = useRef(!focusedMessageId);
  const typingSentAt = useRef(0);
  const typingTimer = useRef<number | undefined>(undefined);
  const parsed = useMemo(() => messages.map(message => {
    const sentAt = new Date(message.dtc);
    return {
      ...message,
      content: parseMessageDescription(message.description),
      sentAt: Number.isFinite(sentAt.getTime()) ? sentAt : null,
    };
  }), [messages]);
  const byId = useMemo(() => new Map(parsed.map(message => [message.id, message])), [parsed]);
  const reply = replyTo === null ? undefined : byId.get(replyTo);
  const term = search.trim().toLowerCase();
  const visible = term ? parsed.filter(message =>
    [message.user_name, message.content.text, ...message.content.attachments.map(file => file.name)]
      .some(value => value?.toLowerCase().includes(term))) : parsed;
  const typingNames = Object.values(typing).map(user => user.name);
  const canJumpToLatest = !atEnd || Boolean(term);
  const hasMessageToSend = Boolean(newMessage.trim()) || selectedFiles.length > 0;

  useEffect(() => {
    const urls = previewUrls.current;
    return () => {
      urls.forEach(url => URL.revokeObjectURL(url));
      urls.clear();
    };
  }, []);

  const applyMessages = useCallback((updatedMessages: ProjectMessage[]) => {
    const currentMessages = messagesRef.current;
    const hasChanges =
      updatedMessages.length !== currentMessages.length ||
      updatedMessages.some((message, index) => {
        const currentMessage = currentMessages[index];

        return (
          !currentMessage ||
          message.id !== currentMessage.id ||
          message.description !== currentMessage.description ||
          String(message.dtc) !== String(currentMessage.dtc) ||
          String(message.dtu) !== String(currentMessage.dtu) ||
          message.user_name !== currentMessage.user_name
        );
      });

    if (!hasChanges) return;

    messagesRef.current = updatedMessages;
    setMessages(updatedMessages);
  }, []);

  const refreshMessages = useCallback(async () => {
    if (draft) return;
    if (isRefreshingRef.current) {
      refreshAgain.current = true;
      return;
    }
    isRefreshingRef.current = true;
    try {
      do {
        refreshAgain.current = false;
        const updatedMessages = await getProjectMessages(projectId, discussionId);
        applyMessages(updatedMessages);
      } while (refreshAgain.current);
    } catch (error) {
      console.error('Ошибка обновления сообщений:', error);
    } finally {
      isRefreshingRef.current = false;
    }
  }, [applyMessages, projectId, discussionId, draft]);

  useEffect(() => {
    void refreshMessages().finally(() => setIsLoading(false));
  }, [refreshMessages]);

  useEffect(() => {
    const eventSource = new EventSource(`/api/projects/${projectId}/messages/stream`);
    let disposed = false;
    let loadingMembers = false;
    const refreshMembers = async () => {
      if (loadingMembers) return;
      loadingMembers = true;
      try {
        const updated = await getProjectMembers(projectId);
        if (!disposed) setMembers(updated);
      } catch (error) {
        console.error('Ошибка обновления списка участников проекта:', error);
      } finally {
        loadingMembers = false;
      }
    };
    void refreshMembers();

    const handleConnected = () => {
      void refreshMessages();
      void refreshMembers();
    };
    const handleMessagesChanged = () => {
      void refreshMessages();
      onDiscussionsChanged();
    };
    const handleError = (event: Event) => {
      setOnlineUsers(null);
      console.warn('Project discussion SSE error', { projectId, event });
    };
    const handlePresence = (event: MessageEvent<string>) => {
      const { onlineUserIds } = JSON.parse(event.data) as { onlineUserIds: number[] | null };
      setOnlineUsers(onlineUserIds ? new Set(onlineUserIds) : null);
    };
    const handleTyping = (event: MessageEvent<string>) => {
      const { userId, name, typing: active, discussionId: typingDiscussionId } = JSON.parse(event.data);
      if (draft || userId === currentUserId || (typingDiscussionId ?? null) !== discussionId) return;
      setTyping(previous => {
        const next = { ...previous };
        if (active) next[userId] = { name, until: Date.now() + 5000 };
        else delete next[userId];
        return next;
      });
    };

    eventSource.addEventListener('connected', handleConnected);
    eventSource.addEventListener('messages-changed', handleMessagesChanged);
    eventSource.addEventListener('error', handleError);
    eventSource.addEventListener('typing', handleTyping);
    eventSource.addEventListener('presence', handlePresence);

    const membersIntervalId = window.setInterval(() => { void refreshMembers(); }, 60000);

    const intervalId = window.setInterval(() => {
      void refreshMessages();
    }, 15000);
    const expiryId = window.setInterval(() => {
      const now = Date.now();
      setTyping(previous => {
        const entries = Object.entries(previous);
        const fresh = entries.filter(([, entry]) => entry.until > now);
        return fresh.length === entries.length ? previous : Object.fromEntries(fresh);
      });
    }, 1000);

    return () => {
      disposed = true;
      eventSource.close();
      window.clearInterval(membersIntervalId);
      window.clearInterval(intervalId);
      window.clearInterval(expiryId);
      window.clearTimeout(typingTimer.current);
    };
  }, [projectId, currentUserId, refreshMessages, onDiscussionsChanged, discussionId, draft]);

  useEffect(() => {
    if (!isLoading && !term && stayAtEnd.current) {
      const panel = messagesContainerRef.current;
      if (panel) panel.scrollTop = panel.scrollHeight;
    }
  }, [messages, isLoading, term]);

  useEffect(() => {
    if (jumpTo === null) return;
    document.getElementById(`project-message-${projectId}-${jumpTo.id}`)?.focus();
  }, [jumpTo, projectId]);

  useEffect(() => {
    if (!isLoading && focusedMessageId) {
      document.getElementById(`project-message-${projectId}-${focusedMessageId}`)?.focus();
    }
  }, [focusedMessageId, isLoading, projectId]);

  useEffect(() => {
    if (editingMessageId === null) return;
    const editor = editTextareaRef.current;
    editor?.focus({ preventScroll: true });
    editor?.form?.scrollIntoView({ block: 'nearest' });
  }, [editingMessageId]);

  function publishTyping(active: boolean) {
    if (draft) return;
    void fetch(`/api/projects/${projectId}/messages/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ typing: active, discussionId: discussionId ?? undefined }),
    }).catch(() => {});
  }

  function stopTyping() {
    window.clearTimeout(typingTimer.current);
    if (typingSentAt.current) publishTyping(false);
    typingSentAt.current = 0;
  }

  function changeDraft(value: string) {
    setNewMessage(value);
    if (!value.trim()) return stopTyping();
    const now = Date.now();
    if (now - typingSentAt.current > 2000) {
      typingSentAt.current = now;
      publishTyping(true);
    }
    window.clearTimeout(typingTimer.current);
    typingTimer.current = window.setTimeout(stopTyping, 3000);
  }

  const showErrorDialog = (message: string) => {
    setFeedbackDialog({
      title: 'Ошибка',
      message,
      variant: 'danger',
      confirmLabel: 'Понятно',
    });
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!newMessage.trim() && selectedFiles.length === 0) || isSendingMessage) return;

    try {
      setIsSendingMessage(true);
      const uploadedAttachments: DiscussionAttachment[] = [];

      for (const { file } of selectedFiles) {
        const uploaded = uploadedFiles.current.get(file);
        if (uploaded) {
          uploadedAttachments.push(uploaded);
          continue;
        }

        const formData = new FormData();
        formData.append('file', file);

        const result = await uploadProjectDocument(projectId, formData);

        if (!result.success || !result.filePath || !result.originalName) {
          throw new Error(result.message || 'Ошибка загрузки файла');
        }

        const attachment = {
          name: result.originalName,
          path: result.filePath,
        };
        uploadedFiles.current.set(file, attachment);
        uploadedAttachments.push(attachment);
      }

      const messageText = buildMessageDescription(newMessage, uploadedAttachments);
      const title = draftTitle.trim() || newMessage.trim().replace(/\s+/g, ' ').slice(0, discussionTitleMaxLength) || 'Новое обсуждение';
      const savedDiscussionId = await addProjectMessage(projectId, messageText, replyTo ?? undefined,
        draft ? { title } : discussionId === null ? undefined : { discussionId });
      stayAtEnd.current = true;
      setAtEnd(true);
      setSearch('');
      stopTyping();
      setNewMessage('');
      setReplyTo(null);
      previewUrls.current.forEach(url => URL.revokeObjectURL(url));
      previewUrls.current.clear();
      setSelectedFiles([]);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      
      if (draft && savedDiscussionId !== null) onOpenDiscussion(savedDiscussionId);
      if (draft || discussionId !== null) onDiscussionsChanged();
      if (!draft) await refreshMessages();
    } catch (error) {
      console.error('Ошибка отправки сообщения:', error);
      if (draft || discussionId !== null) notify('Не удалось отправить сообщение в обсуждение');
      else showErrorDialog(error instanceof Error ? error.message : 'Ошибка отправки сообщения');
    } finally {
      setIsSendingMessage(false);
    }
  };

  const attachFiles = (files: File[]) => {
    const attachments = files.map(file => {
      if (!isChatImageType(file.type)) return { file };
      const previewUrl = URL.createObjectURL(file);
      previewUrls.current.add(previewUrl);
      return { file, previewUrl };
    });
    setSelectedFiles(current => [...current, ...attachments]);
  };

  const handlePasteImage = (event: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const images = clipboardImageFiles(event.clipboardData);
    if (!images.length) return;
    event.preventDefault();
    if (isSendingMessage) return;

    const accepted = images.filter(file => isChatImageType(file.type) && file.size <= 5 * 1024 * 1024);
    if (accepted.length !== images.length) {
      notify('Можно вставить изображения PNG, JPG, WebP или GIF размером до 5 МБ.');
    }
    if (accepted.length) attachFiles(accepted);
  };

  const removeSelectedFile = (attachment: DraftAttachment) => {
    if (attachment.previewUrl) {
      URL.revokeObjectURL(attachment.previewUrl);
      previewUrls.current.delete(attachment.previewUrl);
    }
    setSelectedFiles(files => files.filter(file => file !== attachment));
  };

  const startEditMessage = (message: ProjectMessage) => {
    const parsedMessage = parseMessageDescription(message.description);
    setEditingMessageId(message.id);
    setEditingText(parsedMessage.text);
    setShowEditPreview(false);
  };

  const cancelEditMessage = () => {
    setEditingMessageId(null);
    setEditingText('');
  };

  const handleUpdateMessage = async (messageId: number) => {
    try {
      setProcessingMessageId(messageId);
      const result = await updateProjectMessageText(messageId, editingText);

      if (!result.success) {
        showErrorDialog(result.message || 'Ошибка редактирования сообщения');
        return;
      }

      cancelEditMessage();
      await refreshMessages();
    } catch (error) {
      console.error('Ошибка редактирования сообщения:', error);
      showErrorDialog(error instanceof Error ? error.message : 'Ошибка редактирования сообщения');
    } finally {
      setProcessingMessageId(null);
    }
  };

  const handleDeleteMessage = async (messageId: number) => {
    if (!await requestConfirmation({
      title: 'Удалить сообщение?',
      message: 'Прикрепленные к нему файлы тоже будут удалены.',
    })) return;

    try {
      setProcessingMessageId(messageId);
      const result = await deleteProjectMessage(messageId);

      if (!result.success) {
        showErrorDialog(result.message || 'Ошибка удаления сообщения');
        return;
      }

      if (editingMessageId === messageId) {
        cancelEditMessage();
      }

      await refreshMessages();
    } catch (error) {
      console.error('Ошибка удаления сообщения:', error);
      showErrorDialog(error instanceof Error ? error.message : 'Ошибка удаления сообщения');
    } finally {
      setProcessingMessageId(null);
    }
  };

  function scrollToLatest() {
    stayAtEnd.current = true;
    setAtEnd(true);
    setSearch('');
    const panel = messagesContainerRef.current;
    if (panel) panel.scrollTop = panel.scrollHeight;
  }

  async function openReplySource(messageId: number) {
    try {
      const location = await getProjectMessageLocation(projectId, messageId);
      if (!location) {
        notify('Исходное сообщение недоступно');
        return;
      }
      onOpenDiscussion(location.discussionId, messageId);
    } catch { notify('Не удалось открыть исходное сообщение'); }
  }

  if (isLoading) {
    return (
      <div className="flex-1 flex flex-col min-h-0 items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500 mb-4"></div>
        <p className="text-gray-600 dark:text-gray-400">Загрузка обсуждения...</p>
      </div>
    );
  }

  return (
    <div className="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)_auto] gap-3 overflow-hidden lg:grid-cols-[minmax(0,1fr)_14rem] lg:grid-rows-[minmax(0,1fr)] xl:grid-cols-[minmax(0,1fr)_16rem]">
      <div className={`${styles.conversation} flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border border-blue-200 bg-blue-50 dark:border-gray-700 dark:bg-gray-900`}>
        {selectedMessages !== null && (
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-blue-200 bg-white px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-800">
            <span>Выбрано: {selectedMessages.length}</span>
            <div className="flex gap-2">
              <button type="button" className={chatButton} onClick={() => setSelectedMessages(null)}>Отмена</button>
              <button type="button" disabled={!selectedMessages.length} className={chatButton}
                onClick={() => { setMoveTarget(''); setShowMoveDialog(true); }}>Перенести в обсуждение</button>
            </div>
          </div>
        )}
        <div
          ref={messagesContainerRef}
          onScroll={event => {
            const panel = event.currentTarget;
            const nearEnd = panel.scrollHeight - panel.scrollTop - panel.clientHeight < 60;
            stayAtEnd.current = nearEnd;
            setAtEnd(nearEnd);
          }}
          aria-label="История сообщений"
          className="min-h-0 flex-1 overflow-auto px-3 py-4 sm:px-5"
        >
          {visible.length === 0 ? (
            <div className="grid min-h-full place-items-center">
              <p className="rounded-full bg-white px-4 py-2 text-sm text-gray-600 dark:bg-gray-800 dark:text-gray-300">
                {term ? 'Сообщения не найдены' : draft ? 'Новое обсуждение' : 'Сообщений пока нет'}
              </p>
            </div>
          ) : (
            <div className={chatWidth}>
              {visible.map((message, index) => {
                  const parsedMessage = message.content;
                  const original = parsedMessage.replyTo === null ? undefined : byId.get(parsedMessage.replyTo);
                  const isOwnMessage = message.user_id === currentUserId;
                  const canMoveMessage = isOwnMessage || canManageProject;
                  const isEditing = editingMessageId === message.id;
                  const isProcessing = processingMessageId === message.id;
                  const day = message.sentAt && dayFormat.format(message.sentAt);
                  const previous = visible[index - 1];
                  const showDay = day && (!previous?.sentAt || day !== dayFormat.format(previous.sentAt));
                  const grouped = !term && !showDay && message.user_id > 0 &&
                    previous?.user_id === message.user_id && previous.sentAt && message.sentAt &&
                    message.sentAt.getTime() - previous.sentAt.getTime() <= 5 * 60 * 1000;
                  const author = message.user_name || 'Пользователь';

                  return (
                    <div key={message.id} className={index === 0 ? undefined : grouped ? 'mt-1' : 'mt-3'}>
                      {showDay && (
                        <div className="mb-3 text-center">
                          <span className="rounded-full bg-white px-3 py-1 text-xs text-gray-700 dark:bg-gray-800 dark:text-gray-300">{day}</span>
                        </div>
                      )}
                      <article id={`project-message-${projectId}-${message.id}`} tabIndex={-1} aria-label={author}
                        onContextMenu={event => {
                          if (isEditing) return;
                          event.preventDefault();
                          event.currentTarget.querySelector<HTMLButtonElement>('[data-message-menu-trigger]')?.click();
                        }}
                        className={`group flex items-end gap-2 rounded-lg focus-visible:outline-2 focus-visible:outline-blue-500 ${isOwnMessage ? 'flex-row-reverse' : ''}`}>
                        {selectedMessages !== null && canMoveMessage && (
                          <input type="checkbox" className="size-4 shrink-0 self-center accent-blue-600"
                            aria-label={`Выбрать сообщение №${message.id}`}
                            checked={selectedMessages.includes(message.id)}
                            onChange={event => {
                              if (event.target.checked && selectedMessages.length >= 500) {
                                notify('За один раз можно перенести до 500 сообщений');
                                return;
                              }
                              setSelectedMessages(event.target.checked ? [...selectedMessages, message.id] : selectedMessages.filter(id => id !== message.id));
                            }} />
                        )}
                        {grouped ? <span className="w-8 shrink-0" aria-hidden="true" /> : (
                          <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center overflow-hidden rounded-full bg-gray-200 text-sm font-medium text-gray-600 dark:bg-gray-700 dark:text-gray-300">
                            {message.user_id && !missingAvatars.includes(message.user_id) ? (
                              <Image src={`/api/projects/${projectId}/avatars/${message.user_id}`} alt="" width={32} height={32} unoptimized
                                className="size-full object-cover" onError={() => setMissingAvatars(ids =>
                                  ids.includes(message.user_id) ? ids : [...ids, message.user_id])} />
                            ) : author.charAt(0).toUpperCase()}
                          </span>
                        )}
                        <div className={`min-w-0 rounded-2xl border px-3 py-2 ${isEditing ? 'flex-1' : `${styles.messageBubble} max-w-[calc(100%-7.5rem)] sm:max-w-[76%]`} ${isOwnMessage
                          ? 'rounded-br-md border-blue-200 bg-blue-100 dark:border-blue-800 dark:bg-blue-950'
                          : 'rounded-bl-md border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800'}`}>
                          {!grouped && (
                            <div className="flex flex-wrap items-center gap-x-2">
                              <h4 className="wrap-anywhere text-xs font-semibold text-gray-900 dark:text-gray-100">{author}</h4>
                              {isOwnMessage && <span className="text-xs text-gray-500 dark:text-gray-400">Вы</span>}
                            </div>
                          )}
                          {parsedMessage.replyTo !== null && (
                            original ? (
                              <button type="button" className="mt-1 block max-w-full cursor-pointer truncate border-l-2 border-blue-500 px-2 text-left text-xs text-gray-600 hover:underline dark:text-gray-300"
                                onClick={() => {
                                  stayAtEnd.current = false;
                                  setAtEnd(false);
                                  setSearch('');
                                  setJumpTo({ id: original.id });
                                }}>
                                <span className="font-semibold">{original.user_name || 'Пользователь'}: </span>
                                {original.content.text || original.content.attachments[0]?.name || 'Вложение'}
                              </button>
                            ) : (
                              <button type="button" className="mt-1 border-l-2 border-blue-500 px-2 text-left text-xs text-gray-600 hover:underline dark:text-gray-300"
                                onClick={() => { if (parsedMessage.replyTo !== null) void openReplySource(parsedMessage.replyTo); }}>
                                Перейти к исходному сообщению
                              </button>
                            )
                          )}
                          {isEditing ? (
                            <form className="mt-2" onSubmit={event => {
                              event.preventDefault();
                              if (!isProcessing) void handleUpdateMessage(message.id);
                            }}>
                              <textarea
                                ref={editTextareaRef}
                                aria-label="Редактировать сообщение"
                                value={editingText}
                                hidden={showEditPreview}
                                readOnly={isProcessing}
                                onChange={event => setEditingText(event.target.value)}
                                onKeyDown={event => {
                                  if (isProcessing || event.nativeEvent.isComposing) return;
                                  if (event.key === 'Escape') {
                                    event.preventDefault();
                                    event.stopPropagation();
                                    cancelEditMessage();
                                  } else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
                                    event.preventDefault();
                                    event.currentTarget.form?.requestSubmit();
                                  }
                                }}
                                rows={6}
                                className="block min-h-32 max-h-[45dvh] w-full resize-y overflow-y-auto field-sizing-content rounded-lg border border-gray-300 bg-white px-3 py-2 text-base leading-6 text-gray-900 focus:border-blue-500 focus:ring-2 focus:ring-blue-500 focus:outline-none supports-[field-sizing:content]:resize-none dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100"
                              />
                              {showEditPreview && (
                                <div className="min-h-32 max-h-[45dvh] overflow-y-auto rounded-lg border border-gray-300 bg-white px-3 py-2 dark:border-gray-600 dark:bg-gray-800"
                                  role="region" aria-label="Предпросмотр сообщения" tabIndex={0}>
                                  {editingText.trim() ? <DiscussionMarkdown text={editingText} /> : (
                                    <p className="text-sm text-gray-500 dark:text-gray-400">Нет текста для предпросмотра</p>
                                  )}
                                </div>
                              )}
                              <div className="mt-2 flex flex-wrap justify-end gap-2">
                                <button
                                  type="button"
                                  aria-pressed={showEditPreview}
                                  onClick={() => setShowEditPreview(value => !value)}
                                  className="mr-auto rounded-lg border border-gray-300 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-100 aria-pressed:border-blue-500 aria-pressed:bg-blue-50 aria-pressed:text-blue-800 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-700 dark:aria-pressed:bg-blue-950 dark:aria-pressed:text-blue-200"
                                >
                                  Предпросмотр
                                </button>
                                <button
                                  type="button"
                                  onClick={cancelEditMessage}
                                  disabled={isProcessing}
                                  className="rounded-lg bg-gray-100 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-200 disabled:opacity-50 dark:bg-gray-700 dark:text-gray-200 dark:hover:bg-gray-600"
                                >
                                  Отмена
                                </button>
                                <button
                                  type="submit"
                                  disabled={isProcessing}
                                  className="rounded-lg bg-blue-600 px-3 py-1.5 text-sm text-white hover:bg-blue-700 disabled:opacity-50"
                                >
                                  Сохранить
                                </button>
                              </div>
                            </form>
                          ) : parsedMessage.text && (
                            <DiscussionMarkdown text={parsedMessage.text} />
                          )}
                          {parsedMessage.attachments.length > 0 && (
                            <div className="mt-2 flex flex-col gap-2">
                              {parsedMessage.attachments.map(attachment => {
                                const isImage = isProjectDocumentUrl(attachment.path) && isChatImageName(attachment.name);
                                return (
                                  <div
                                    key={`${attachment.path}-${attachment.name}`}
                                    className={isImage
                                      ? 'flex min-w-0 items-start gap-1'
                                      : 'inline-flex w-fit max-w-full items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-700 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950 dark:text-blue-300 dark:hover:bg-blue-900'}
                                  >
                                    <a
                                      href={attachment.path}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="inline-flex min-w-0 items-center gap-2"
                                    >
                                      {isImage ? (
                                        <Image src={attachment.path} alt={attachment.name} width={480} height={300} unoptimized
                                          className="block h-auto max-h-80 w-auto max-w-full rounded-xl object-contain"
                                          onLoad={() => {
                                            const panel = messagesContainerRef.current;
                                            if (panel && !term && stayAtEnd.current) panel.scrollTop = panel.scrollHeight;
                                          }} />
                                      ) : (
                                        <>
                                          <svg className="h-4 w-4 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15.172 7l-6.586 6.586a2 2 0 102.828 2.828l6.586-6.586a4 4 0 00-5.657-5.657l-6.586 6.586a6 6 0 108.485 8.485L20 13" />
                                          </svg>
                                          <span className="truncate">{attachment.name}</span>
                                        </>
                                      )}
                                    </a>

                                  </div>
                                );
                              })}
                            </div>
                          )}
                          <div className="mt-1 flex justify-end">
                            <div className="ml-auto whitespace-nowrap text-right text-xs text-gray-500 dark:text-gray-400">
                              {message.dtu && 'изменено · '}
                              {message.sentAt && <time dateTime={message.sentAt.toISOString()}>{timeFormat.format(message.sentAt)}</time>}
                            </div>
                          </div>
                        </div>
                        {!isEditing && selectedMessages === null && <MessageActions
                          own={isOwnMessage}
                          disabled={isProcessing}
                          text={parsedMessage.text}
                          onReply={() => { setReplyTo(message.id); textareaRef.current?.focus(); }}
                          onEdit={isOwnMessage ? () => startEditMessage(message) : undefined}
                          onDelete={isOwnMessage ? () => { void handleDeleteMessage(message.id); } : undefined}
                          onContinue={() => onContinueDiscussion(message.id, `${author}: ${parsedMessage.text || parsedMessage.attachments[0]?.name || 'Вложение'}`)}
                          onSelect={canMoveMessage ? () => setSelectedMessages([message.id]) : undefined}
                        />}
                      </article>
                    </div>
                  );
              })}
            </div>
          )}
        </div>

        <div className="shrink-0 px-3 pb-3 sm:px-5">
          <div className={chatWidth}>
            <div className={typingNames.length > 0 || canJumpToLatest ? 'mb-2 flex min-h-6 items-center justify-between gap-2' : 'sr-only'}>
              <p role="status" className="min-w-0 truncate text-xs text-gray-500 dark:text-gray-400">
                {typingNames.length > 0 && `${typingNames.join(', ')} — ${typingNames.length > 1 ? 'печатают' : 'печатает'}…`}
              </p>
              {canJumpToLatest && <button type="button" className={chatButton} onClick={scrollToLatest}>К последним сообщениям ↓</button>}
            </div>
            {(reply || (draft?.quote && replyTo !== null)) && (
              <div className="mb-2 flex items-center justify-between gap-2 rounded-md border-l-2 border-blue-500 bg-gray-50 px-3 py-1.5 text-sm dark:bg-gray-800">
                <span className="min-w-0 truncate">
                  {reply && <strong>Ответ {reply.user_name || 'пользователю'}</strong>}
                  <span className="ml-2 text-gray-600 dark:text-gray-300">{reply ? reply.content.text || reply.content.attachments[0]?.name : draft?.quote}</span>
                </span>
                <button type="button" className={chatButton} aria-label="Отменить ответ" onClick={() => setReplyTo(null)}>×</button>
              </div>
            )}
            <form onSubmit={handleSendMessage} className="rounded-2xl border border-gray-300 bg-white shadow-sm focus-within:border-blue-500 dark:border-gray-600 dark:bg-gray-800 dark:focus-within:border-blue-500">
              {draft && (
                <input value={draftTitle} onChange={event => setDraftTitle(event.target.value)} maxLength={discussionTitleMaxLength}
                  aria-label="Название обсуждения" placeholder="Название обсуждения (необязательно)"
                  className="block w-full rounded-t-2xl border-b border-gray-200 px-3 py-2 text-sm dark:border-gray-600 dark:text-gray-100" />
              )}
              {selectedFiles.length > 0 && (
                <div className="flex max-h-24 flex-wrap gap-2 overflow-auto px-3 pt-2">
                  {selectedFiles.map((attachment, index) => (
                    <span
                      key={attachment.previewUrl || `${attachment.file.name}-${attachment.file.size}-${index}`}
                      className="inline-flex max-w-full items-center gap-2 rounded-lg bg-gray-100 px-3 py-1.5 text-sm text-gray-700 dark:bg-gray-700 dark:text-gray-200"
                    >
                      {attachment.previewUrl && (
                        <Image src={attachment.previewUrl} alt="" width={64} height={48} unoptimized
                          className="h-12 w-16 shrink-0 rounded object-cover" />
                      )}
                      <span className="truncate">{attachment.file.name}</span>
                      <button
                        type="button"
                        onClick={() => removeSelectedFile(attachment)}
                        disabled={isSendingMessage}
                        className="text-gray-500 hover:text-red-600 dark:text-gray-400 dark:hover:text-red-400"
                        title="Убрать файл"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
              <input
                ref={fileInputRef}
                type="file"
                multiple
                onChange={event => {
                  attachFiles(Array.from(event.currentTarget.files ?? []));
                  event.currentTarget.value = '';
                }}
                className="hidden"
              />
              <div className="flex items-end gap-1 px-2 py-1.5">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isSendingMessage}
                  className="grid size-9 shrink-0 place-items-center rounded-xl text-gray-600 hover:bg-gray-100 disabled:opacity-50 dark:text-gray-300 dark:hover:bg-gray-700"
                  title="Прикрепить файл"
                  aria-label="Прикрепить файл"
                >
                  <svg className="mx-auto h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15.172 7l-6.586 6.586a2 2 0 102.828 2.828l6.586-6.586a4 4 0 00-5.657-5.657l-6.586 6.586a6 6 0 108.485 8.485L20 13" />
                  </svg>
                </button>
                <textarea
                  value={newMessage}
                  onChange={e => changeDraft(e.target.value)}
                  onPaste={handlePasteImage}
                  onBlur={stopTyping}
                  onKeyDown={event => {
                    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                      event.preventDefault();
                      event.currentTarget.form?.requestSubmit();
                    }
                  }}
                  aria-label="Сообщение"
                  placeholder="Сообщение"
                  rows={1}
                  ref={textareaRef}
                  className="field-sizing-content min-h-9 max-h-36 min-w-0 flex-1 resize-none overflow-y-auto bg-transparent px-1 py-2 text-sm leading-5 text-gray-900 outline-none dark:text-gray-100"
                />
                {(hasMessageToSend || isSendingMessage) && <button
                  type="submit"
                  disabled={isSendingMessage}
                  className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-full bg-[#0088ff] text-white transition-colors hover:bg-[#0077e6] disabled:cursor-wait disabled:opacity-60"
                  aria-label={isSendingMessage ? 'Отправка сообщения' : 'Отправить сообщение'}
                  title={isSendingMessage ? 'Отправка сообщения' : 'Отправить сообщение'}
                >
                  {isSendingMessage ? (
                    <span className="size-4 animate-spin rounded-full border-2 border-white border-t-transparent" aria-hidden="true" />
                  ) : (
                    <svg className="size-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
                      <path d="M12 20V4m-7 7 7-7 7 7" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  )}
                </button>}
              </div>
            </form>
          </div>
        </div>
      </div>

      <aside aria-label="Участники проекта"
        className="flex max-h-36 min-h-0 flex-col overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800 lg:max-h-none">
        <div className="flex shrink-0 flex-wrap items-baseline justify-between gap-x-2 border-b border-gray-200 px-3 py-2.5 dark:border-gray-700">
          <h3 className="text-sm font-semibold">Участники</h3>
          {members && onlineUsers && (
            <span className="text-xs text-gray-500 dark:text-gray-400">
              {members.filter(member => onlineUsers.has(member.id)).length} в сети
            </span>
          )}
          <input type="search" aria-label="Поиск по чату" placeholder="Поиск по чату" value={search}
            onChange={event => setSearch(event.target.value)}
            className="mt-2 w-full min-w-0 rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm dark:border-gray-600 dark:bg-gray-800" />
        </div>
        {members?.length ? (
          <ul className="min-h-0 space-y-3 overflow-y-auto p-3">
            {members.map(member => {
              const isOnline = onlineUsers?.has(member.id);
              return (
                <li key={member.id} className="flex items-center gap-2">
                  <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center overflow-hidden rounded-full bg-gray-200 text-sm font-medium text-gray-600 dark:bg-gray-700 dark:text-gray-300">
                    {!missingAvatars.includes(member.id) ? (
                      <Image src={`/api/projects/${projectId}/avatars/${member.id}`} alt="" width={32} height={32} unoptimized
                        className="size-full object-cover" onError={() => setMissingAvatars(ids =>
                          ids.includes(member.id) ? ids : [...ids, member.id])} />
                    ) : member.name.charAt(0).toUpperCase()}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium" title={member.name}>{member.name}</p>
                    <p className={`text-xs ${isOnline ? 'text-green-800 dark:text-green-300' : 'text-gray-500 dark:text-gray-400'}`}>
                      {isOnline ? 'В сети' : onlineUsers ? 'Не в сети' : 'Статус недоступен'}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="p-3 text-xs text-gray-500 dark:text-gray-400">
            {members ? 'Нет участников' : 'Список пока недоступен'}
          </p>
        )}
      </aside>

      {showMoveDialog && selectedMessages !== null && (
        <DiscussionFormDialog title="Перенести сообщения" submitLabel="Перенести" onCancel={() => setShowMoveDialog(false)}
          onSubmit={async data => {
            const target = String(data.get('destination') ?? '');
            const destination = target === 'new'
              ? { title: String(data.get('title') ?? '') }
              : { id: target === 'general' ? null : Number(target) };
            const id = await moveProjectDiscussionMessages(projectId, discussionId, selectedMessages, destination);
            setSelectedMessages(null);
            onDiscussionsChanged();
            onOpenDiscussion(id);
            notify('Сообщения перенесены', 'success');
          }}>
          <label className="grid gap-1 text-sm">Куда перенести
            <select name="destination" value={moveTarget} onChange={event => setMoveTarget(event.target.value)} required className={discussionFieldClass}>
              <option value="" disabled>Выберите обсуждение</option>
              <option value="new">Новое обсуждение</option>
              {discussionId !== null && <option value="general">Общий чат проекта</option>}
              {discussions.filter(topic => topic.id !== discussionId).map(topic => (
                <option key={topic.id} value={topic.id}>{topic.title}</option>
              ))}
            </select>
          </label>
          {moveTarget === 'new' && (
            <label className="grid gap-1 text-sm">Название
              <input name="title" maxLength={discussionTitleMaxLength} required className={discussionFieldClass} />
            </label>
          )}
        </DiscussionFormDialog>
      )}
      {feedbackDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-950/60 px-4 backdrop-blur-sm">
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-md rounded-lg border border-gray-200 bg-white shadow-2xl dark:border-gray-700 dark:bg-gray-800"
          >
            <div className="flex gap-4 p-5">
              <div
                className={`flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full ${
                  feedbackDialog.variant === 'danger'
                    ? 'bg-red-100 text-red-600 dark:bg-red-950 dark:text-red-300'
                    : feedbackDialog.variant === 'warning'
                      ? 'bg-amber-100 text-amber-600 dark:bg-amber-950 dark:text-amber-300'
                      : 'bg-blue-100 text-blue-600 dark:bg-blue-950 dark:text-blue-300'
                }`}
              >
                {feedbackDialog.variant === 'danger' ? (
                  <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v4m0 4h.01M4.93 19h14.14c1.54 0 2.5-1.67 1.73-3L13.73 4c-.77-1.33-2.69-1.33-3.46 0L3.2 16c-.77 1.33.19 3 1.73 3z" />
                  </svg>
                ) : (
                  <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 16h-1v-4h-1m1-4h.01M12 22a10 10 0 110-20 10 10 0 010 20z" />
                  </svg>
                )}
              </div>

              <div className="min-w-0 flex-1">
                <h4 className="text-base font-semibold text-gray-900 dark:text-gray-100">
                  {feedbackDialog.title}
                </h4>
                <p className="mt-2 text-sm leading-6 text-gray-600 dark:text-gray-300">
                  {feedbackDialog.message}
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-3 border-t border-gray-100 px-5 py-4 dark:border-gray-700">
              <button
                type="button"
                onClick={() => setFeedbackDialog(null)}
                className={`rounded-md px-4 py-2 text-sm font-medium text-white ${
                  feedbackDialog.variant === 'danger'
                    ? 'bg-red-600 hover:bg-red-700'
                    : feedbackDialog.variant === 'warning'
                      ? 'bg-amber-600 hover:bg-amber-700'
                      : 'bg-blue-600 hover:bg-blue-700'
                }`}
              >
                {feedbackDialog.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
