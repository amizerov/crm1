'use server';

import { query } from '@/db/connect';
import type { EmailAttachment } from '@/lib/email';
import { requireApprovedUser } from '@/lib/requireApprovedUser';
import { projectPermissionCondition } from '@/lib/projectPermissionSql';
import { deliverableTaskEmail, deliverTaskEmail, taskEmailAccess } from '../taskEmail';
import { addTaskAction } from './taskActions';

export type CommentRecipient = { id: number; name: string; email: string };
type RecipientRow = {
  taskName: string;
  projectId: number | null;
  projectName: string;
  authorName: string;
  creatorName: string;
  executorName: string;
  id: number | null;
  name: string;
  email: string | null;
};

const validId = (id: number) => Number.isInteger(id) && id > 0 && id <= 2147483647;
const replyInstructions = 'Ответьте в разделе «Действия» по задаче в CRM1. На это письмо отвечать не нужно.';

async function loadCommentAttachments(taskId: number, actionId: number, actorId: number): Promise<EmailAttachment[]> {
  const rows: Array<{ id: number | null; filename: string | null; content: Buffer | null }> = await query(`
    SELECT d.id, d.originalName AS filename, d.fileContent AS content
    FROM TaskActions ta
    JOIN Task t ON t.id = ta.taskId
    JOIN Project p ON p.id = t.projectId AND p.companyId = t.companyId
    LEFT JOIN dbo.TaskDocuments d ON d.taskActionId = ta.id AND d.taskId = ta.taskId
    WHERE ta.id = @actionId AND ta.taskId = @taskId AND ${taskEmailAccess('@actorId')}
      AND ${projectPermissionCondition('view', '@actorId')}
    ORDER BY d.id`, { taskId, actionId, actorId });
  if (!rows.length) throw new Error('Комментарий недоступен.');

  return rows.flatMap(file => {
    if (file.id === null) return [];
    if (!file.filename || !Buffer.isBuffer(file.content)) throw new Error('Не удалось прочитать вложение комментария.');
    return [{ filename: file.filename, content: file.content }];
  });
}

async function loadRecipients(taskId: number, actorId: number) {
  const rows: RecipientRow[] = await query(`SELECT t.taskName, p.id AS projectId, p.projectName,
      COALESCE(NULLIF(author.fullName, N''), NULLIF(author.nicName, N''), author.login) AS authorName,
      COALESCE(NULLIF(creator.fullName, N''), NULLIF(creator.nicName, N''), creator.login, N'Не указан') AS creatorName,
      COALESCE(NULLIF(executorUser.fullName, N''), NULLIF(executorUser.nicName, N''), NULLIF(executor.Name, N''), executorUser.login, N'Не назначен') AS executorName,
      u.id, COALESCE(NULLIF(u.fullName, N''), NULLIF(u.nicName, N''), u.login) AS name, u.email
    FROM Task t
    LEFT JOIN Project p ON p.id = t.projectId AND p.companyId = t.companyId
    JOIN [Users] author ON author.id = @actorId
    LEFT JOIN [Users] creator ON creator.id = t.userId
    LEFT JOIN Employee executor ON executor.id = t.executorId AND executor.companyId = t.companyId
    LEFT JOIN [Users] executorUser ON executorUser.id = executor.userId
    LEFT JOIN [Users] u ON p.id IS NOT NULL AND ${projectPermissionCondition('view', 'u.id')}
      AND ${deliverableTaskEmail}
    WHERE t.id = @taskId AND ${taskEmailAccess('@actorId')}
      AND (t.projectId IS NULL OR ${projectPermissionCondition('view', '@actorId')})
    ORDER BY name, u.id`, { taskId, actorId });

  if (!rows.length) return { error: 'Задача недоступна.' } as const;
  if (!rows[0].projectId) return { error: 'Отправка участникам доступна только для задачи проекта.' } as const;
  const recipients = rows.flatMap(row => row.id !== null && row.email && /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(row.email.trim())
    ? [{ id: row.id, name: row.name, email: row.email.trim() }] : []);
  return { recipients, taskName: rows[0].taskName, projectName: rows[0].projectName, authorName: rows[0].authorName,
    creatorName: rows[0].creatorName, executorName: rows[0].executorName };
}

export async function getTaskCommentRecipients(taskId: number): Promise<{ recipients: CommentRecipient[] } | { error: string }> {
  try {
    const actorId = await requireApprovedUser();
    if (!validId(taskId)) return { error: 'Задача недоступна.' };
    const result = await loadRecipients(taskId, actorId);
    return 'error' in result ? { error: result.error } : { recipients: result.recipients };
  } catch (error) {
    console.error('Ошибка загрузки получателей комментария', { taskId, error });
    return { error: 'Не удалось загрузить участников проекта.' };
  }
}

export async function sendTaskComment(taskId: number, comment: string, userIds: number[], attachments?: FormData): Promise<
  { error: string } | { saved: true; sent: number; failed: number }
> {
  try {
    const actorId = await requireApprovedUser();
    if (!validId(taskId)) return { error: 'Задача недоступна.' };
    if (typeof comment !== 'string' || !comment.trim() || comment.trim().length > 10000) {
      return { error: 'Введите комментарий длиной до 10 000 символов.' };
    }
    if (!Array.isArray(userIds) || !userIds.length || !userIds.every(validId)) {
      return { error: 'Выберите участников, которым нужно отправить комментарий.' };
    }
    const selectedIds = new Set(userIds);
    const context = await loadRecipients(taskId, actorId);
    if ('error' in context) return { error: context.error };
    if ([...selectedIds].some(id => !context.recipients.some(recipient => recipient.id === id))) {
      return { error: 'Список участников или их доступ изменился. Выберите получателей заново.' };
    }

    const text = comment.trim();
    const actionId = attachments
      ? await addTaskAction(taskId, text, actorId, attachments)
      : await addTaskAction(taskId, text, actorId);

    // Saving succeeded: delivery failures must not make the client save the comment again.
    try {
      const current = await loadRecipients(taskId, actorId);
      if ('error' in current) return { saved: true, sent: 0, failed: selectedIds.size };
      const recipients = current.recipients.filter(recipient => selectedIds.has(recipient.id));
      const unavailable = selectedIds.size - recipients.length;
      if (!recipients.length) return { saved: true, sent: 0, failed: unavailable };
      const files = attachments ? await loadCommentAttachments(taskId, actionId, actorId) : undefined;
      const result = await deliverTaskEmail(recipients.map(recipient => ({ ...recipient, taskName: current.taskName })), taskId,
        'Новый комментарий', `Проект: ${current.projectName}\nПостановщик: ${current.creatorName}\nИсполнитель: ${current.executorName}\nАвтор комментария: ${current.authorName}\n\n${text}\n\n${replyInstructions}`,
        { projectName: current.projectName, creatorName: current.creatorName, executorName: current.executorName, commentAuthorName: current.authorName, comment: text }, files);
      return { saved: true, sent: result.sent, failed: result.failed + unavailable };
    } catch (error) {
      console.error('Комментарий сохранён, но письма не отправлены', { taskId, error });
      return { saved: true, sent: 0, failed: selectedIds.size };
    }
  } catch (error) {
    console.error('Ошибка отправки комментария задачи', { taskId, error });
    return { error: 'Не удалось сохранить и отправить комментарий.' };
  }
}

export async function sendSavedTaskComment(taskId: number, actionId: number, userIds: number[]): Promise<
  { error: string } | { saved: true; sent: number; failed: number }
> {
  try {
    const actorId = await requireApprovedUser();
    if (!validId(taskId) || !validId(actionId)) return { error: 'Комментарий недоступен.' };
    if (!Array.isArray(userIds) || !userIds.length || !userIds.every(validId)) {
      return { error: 'Выберите участников, которым нужно отправить комментарий.' };
    }
    const [comment]: Array<{ description: string; authorName: string }> = await query(`
      SELECT ta.description,
        COALESCE(NULLIF(author.fullName, N''), NULLIF(author.nicName, N''), author.login, N'Пользователь') AS authorName
      FROM TaskActions ta
      JOIN Task t ON t.id = ta.taskId
      JOIN Project p ON p.id = t.projectId AND p.companyId = t.companyId
      LEFT JOIN [Users] author ON author.id = ta.userId
      WHERE ta.id = @actionId AND ta.taskId = @taskId AND ${taskEmailAccess('@actorId')}
        AND ${projectPermissionCondition('view', '@actorId')}`, { taskId, actionId, actorId });
    if (!comment) return { error: 'Комментарий недоступен.' };
    const context = await loadRecipients(taskId, actorId);
    if ('error' in context) return { error: context.error };
    const selectedIds = new Set(userIds);
    if ([...selectedIds].some(id => !context.recipients.some(recipient => recipient.id === id))) {
      return { error: 'Список участников или их доступ изменился. Выберите получателей заново.' };
    }
    const recipients = context.recipients.filter(recipient => selectedIds.has(recipient.id));
    const files = await loadCommentAttachments(taskId, actionId, actorId);
    const result = await deliverTaskEmail(recipients.map(recipient => ({ ...recipient, taskName: context.taskName })), taskId,
      'Комментарий по задаче', `Проект: ${context.projectName}\nПостановщик: ${context.creatorName}\nИсполнитель: ${context.executorName}\nАвтор комментария: ${comment.authorName}\nОтправил: ${context.authorName}\n\n${comment.description}\n\n${replyInstructions}`,
      { projectName: context.projectName, creatorName: context.creatorName, executorName: context.executorName, commentAuthorName: comment.authorName, senderName: context.authorName, comment: comment.description }, files);
    return { saved: true, ...result };
  } catch (error) {
    console.error('Ошибка отправки сохранённого комментария', { taskId, actionId, error });
    return { error: 'Не удалось отправить комментарий.' };
  }
}
