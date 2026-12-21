'use server';
import { requireApprovedUser } from '@/lib/requireApprovedUser';

import { randomUUID } from 'node:crypto';
import { unlink } from 'fs/promises';
import { existsSync } from 'fs';
import { isAbsolute, relative, resolve, sep } from 'path';
import { query } from '@/db/connect';
import { getCurrentUser } from '@/app/(auth)/actions/login';
import { notifyProjectMessagesChanged } from '@/lib/projectMessageEvents';
import { after } from 'next/server';
import { sendEmail, type EmailAttachment } from '@/lib/email';
import { ALLOWED_IMAGE_TYPES } from '@/lib/fileValidation';
import { hasUserAccess } from '@/lib/userApproval';
import { projectAccessCondition } from '../projectAccess';
import { buildMessageDescription, parseMessageDescription } from '../messageContent';
import { isProjectDocumentUrl } from '../documentPath';

export interface ProjectMessage {
  id: number;
  project_id: number;
  user_id: number;
  description: string;
  dtc: string;
  dtu?: string;
  user_name: string;
}

export interface MessageActionResult {
  success: boolean;
  message: string;
}

interface ProjectMessageRecord {
  id: number;
  project_id: number;
  user_id: number;
  description: string;
}

// Получение сообщений чата проекта
export async function getProjectMessages(projectId: number): Promise<ProjectMessage[]> {
  await requireApprovedUser();
  try {
    const currentUser = await getCurrentUser();
    
    if (!currentUser) {
      return [];
    }

    const result = await query(`
      SELECT 
        pa.id,
        pa.project_id,
        pa.user_id,
        pa.description,
        pa.dtc,
        pa.dtu,
        COALESCE(NULLIF(u.nicName, ''), NULLIF(u.fullName, ''), u.login) AS user_name
      FROM ProjectActions pa
      JOIN Project p ON p.id = pa.project_id
      LEFT JOIN [Users] u ON pa.user_id = u.id
      WHERE pa.project_id = @projectId AND ${projectAccessCondition('@userId')}
      ORDER BY pa.dtc ASC, pa.id ASC
    `, {
      projectId,
      userId: currentUser.id
    });

    const messages = (result as any).recordset || result;
    return messages;
  } catch (error) {
    console.error('Ошибка при получении сообщений проекта:', error);
    return [];
  }
}

// Добавление сообщения в чат проекта
export async function addProjectMessage(projectId: number, message: string, replyTo?: number): Promise<void> {
  await requireApprovedUser();
  try {
    const currentUser = await getCurrentUser();
    
    if (!currentUser) {
      throw new Error('Пользователь не авторизован');
    }

    if (typeof message !== 'string' || !message.trim()) {
      throw new Error('Сообщение не может быть пустым');
    }
    if (!Number.isInteger(projectId) || projectId < 1 || projectId > 2147483647) {
      throw new Error('Некорректный проект');
    }

    const parsed = parseMessageDescription(message);
    if (!parsed.text && !parsed.attachments.length) throw new Error('Сообщение не может быть пустым');
    if (replyTo !== undefined && (!Number.isInteger(replyTo) || replyTo < 1 || replyTo > 2147483647)) {
      throw new Error('Некорректное сообщение для ответа');
    }
    const description = buildMessageDescription(parsed.text, parsed.attachments, replyTo);
    const [savedMessage] = await query(`
      INSERT INTO ProjectActions (project_id, user_id, description, dtc)
      OUTPUT INSERTED.id
      SELECT p.id, @userId, @message, GETDATE()
      FROM Project p
      WHERE p.id = @projectId AND ${projectAccessCondition('@userId')}
        AND (@replyTo IS NULL OR EXISTS (SELECT 1 FROM ProjectActions pa WHERE pa.project_id = p.id AND pa.id = @replyTo))
    `, {
      projectId,
      userId: currentUser.id,
      message: description,
      replyTo: replyTo ?? null,
    });
    if (!savedMessage) throw new Error(replyTo ? 'Проект или сообщение для ответа недоступны' : 'Проект недоступен');

    notifyProjectMessagesChanged(projectId);
    const author = currentUser.nicName || currentUser.fullName || currentUser.login;
    after(async () => {
      try {
        await emailProjectMessage(projectId, currentUser.id, author, description);
      } catch (error) {
        console.error('Ошибка рассылки сообщения проекта', { projectId, messageId: savedMessage.id, error });
      }
    });
  } catch (error) {
    console.error('Ошибка при добавлении сообщения:', error);
    throw error;
  }
}

function escapeEmailHtml(text: string) {
  return text.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
}

async function loadProjectEmailImages(projectId: number, userId: number, paths: string[]) {
  if (!paths.length) return [];

  const rows: { originalName: string; mimeType: string; fileContent: Buffer }[] = await query(`
    WITH Images AS (
      SELECT d.id, CONVERT(INT, requested.[key]) AS position,
        SUM(DATALENGTH(d.fileContent)) OVER (ORDER BY CONVERT(INT, requested.[key]), d.id ROWS UNBOUNDED PRECEDING) AS totalBytes
      FROM OPENJSON(@pathsJson) requested
      JOIN ProjectDocuments d ON d.filePath = requested.[value] AND d.project_id = @projectId
      JOIN Project p ON p.id = d.project_id
      WHERE ${projectAccessCondition('@userId')}
        AND d.mimeType IN (SELECT [value] FROM OPENJSON(@mimeTypesJson)) AND DATALENGTH(d.fileContent) > 0
    )
    SELECT d.originalName, d.mimeType, d.fileContent
    FROM Images i JOIN ProjectDocuments d ON d.id = i.id
    WHERE i.totalBytes <= @maxBytes
    ORDER BY i.position, i.id`, {
    projectId, userId, pathsJson: JSON.stringify(paths), mimeTypesJson: JSON.stringify(Object.keys(ALLOWED_IMAGE_TYPES)),
    maxBytes: 15 * 1024 * 1024,
  });
  return rows.map(({ originalName, mimeType, fileContent }) => ({
    filename: originalName,
    content: fileContent,
    cid: `${randomUUID()}@crm1`,
    contentType: mimeType,
  } satisfies EmailAttachment));
}

async function emailProjectMessage(projectId: number, userId: number, author: string, description: string) {
  const users = await query(`
    SELECT p.projectName, u.id, u.email, u.isAprooved, u.isVerified
    FROM Project p
    JOIN [Users] u ON ${projectAccessCondition('u.id')}
    WHERE p.id = @projectId AND u.IsDeleted = 0 AND u.email IS NOT NULL
  `, { projectId });

  const recipients = new Map<string, string>();
  for (const user of users) {
    const email = user.email.trim();
    if (hasUserAccess(user) && /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email)) {
      recipients.set(email.toLowerCase(), email);
    }
  }
  if (!recipients.size) return;

  const { text, attachments } = parseMessageDescription(description);
  const projectName = users[0].projectName;
  const names = attachments.map(attachment => attachment.name).filter(Boolean);
  const paths = [...new Set(attachments.map(attachment => attachment.path).filter(isProjectDocumentUrl))];
  const images = await loadProjectEmailImages(projectId, userId, paths).catch(error => {
    console.error('Ошибка загрузки изображений для письма проекта', { projectId, error });
    return [];
  });
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, '');
  const bodyParts = [
    `Проект: ${projectName}\nАвтор: ${author}`,
    text,
    names.length ? `Вложения в чате: ${names.join(', ')}` : '',
  ].filter(Boolean);
  const crmUrl = appUrl ? `${appUrl}/tasks/views` : '';
  const body = [...bodyParts, crmUrl ? `Открыть CRM: ${crmUrl}` : ''].filter(Boolean).join('\n\n');
  const html = images.length ? [
    ...bodyParts.map(part => `<p>${escapeEmailHtml(part).replace(/\r?\n/g, '<br>')}</p>`),
    ...images.map(image => `<p><img src="cid:${image.cid}" alt="${escapeEmailHtml(image.filename)}" style="max-width:100%;height:auto"></p>`),
    /^https?:\/\//i.test(crmUrl) ? `<p><a href="${escapeEmailHtml(crmUrl)}">Открыть CRM</a></p>` : '',
  ].join('') : '';

  const results = await Promise.allSettled(Array.from(recipients.values(), email =>
    sendEmail(email, `[TMS] Новое сообщение в проекте «${projectName}»`, html, body, images.length ? images : undefined)
  ));
  const failed = results.filter(result => result.status === 'rejected' || !result.value.success).length;
  if (failed) console.error('Не доставлены письма чата проекта', { projectId, failed });
}

export async function updateProjectMessageText(
  messageId: number,
  text: string
): Promise<MessageActionResult> {
  await requireApprovedUser();
  try {
    const currentUser = await getCurrentUser();

    if (!currentUser) {
      return { success: false, message: 'Пользователь не авторизован' };
    }

    const messageRecord = await getOwnedMessage(messageId, currentUser.id);

    if (!messageRecord) {
      return { success: false, message: 'Сообщение не найдено или недостаточно прав' };
    }

    const parsedMessage = parseMessageDescription(messageRecord.description);
    const nextText = parseMessageDescription(text).text;

    if (!nextText && parsedMessage.attachments.length === 0) {
      return { success: false, message: 'Сообщение не может быть пустым' };
    }

    await query(`
      UPDATE ProjectActions
      SET description = @description, dtu = GETDATE()
      WHERE id = @messageId
    `, {
      messageId,
      description: buildMessageDescription(nextText, parsedMessage.attachments, parsedMessage.replyTo),
    });
    notifyProjectMessagesChanged(messageRecord.project_id);

    return { success: true, message: 'Сообщение обновлено' };
  } catch (error) {
    console.error('Ошибка при редактировании сообщения:', error);
    return {
      success: false,
      message: error instanceof Error ? error.message : 'Ошибка при редактировании сообщения'
    };
  }
}

export async function deleteProjectMessage(messageId: number): Promise<MessageActionResult> {
  await requireApprovedUser();
  try {
    const currentUser = await getCurrentUser();

    if (!currentUser) {
      return { success: false, message: 'Пользователь не авторизован' };
    }

    const messageRecord = await getOwnedMessage(messageId, currentUser.id);

    if (!messageRecord) {
      return { success: false, message: 'Сообщение не найдено или недостаточно прав' };
    }

    const parsedMessage = parseMessageDescription(messageRecord.description);

    for (const attachment of parsedMessage.attachments) {
      await deleteProjectDocumentByPath(messageRecord.project_id, currentUser.id, attachment.path);
    }

    await query(`
      DELETE FROM ProjectActions
      WHERE id = @messageId
    `, { messageId });
    notifyProjectMessagesChanged(messageRecord.project_id);

    return { success: true, message: 'Сообщение удалено' };
  } catch (error) {
    console.error('Ошибка при удалении сообщения:', error);
    return {
      success: false,
      message: error instanceof Error ? error.message : 'Ошибка при удалении сообщения'
    };
  }
}

export async function deleteProjectMessageAttachment(
  messageId: number,
  attachmentPath: string
): Promise<MessageActionResult> {
  await requireApprovedUser();
  try {
    const currentUser = await getCurrentUser();

    if (!currentUser) {
      return { success: false, message: 'Пользователь не авторизован' };
    }

    const messageRecord = await getOwnedMessage(messageId, currentUser.id);

    if (!messageRecord) {
      return { success: false, message: 'Сообщение не найдено или недостаточно прав' };
    }

    const parsedMessage = parseMessageDescription(messageRecord.description);
    const attachmentToDelete = parsedMessage.attachments.find((attachment) => (
      attachment.path === attachmentPath
    ));

    if (!attachmentToDelete) {
      return { success: false, message: 'Файл не найден в сообщении' };
    }

    const nextAttachments = parsedMessage.attachments.filter((attachment) => (
      attachment.path !== attachmentPath
    ));

    await deleteProjectDocumentByPath(messageRecord.project_id, currentUser.id, attachmentToDelete.path);

    if (!parsedMessage.text && nextAttachments.length === 0) {
      await query(`
        DELETE FROM ProjectActions
        WHERE id = @messageId
      `, { messageId });
      notifyProjectMessagesChanged(messageRecord.project_id);

      return { success: true, message: 'Файл и пустое сообщение удалены' };
    }

    await query(`
      UPDATE ProjectActions
      SET description = @description, dtu = GETDATE()
      WHERE id = @messageId
    `, {
      messageId,
      description: buildMessageDescription(parsedMessage.text, nextAttachments, parsedMessage.replyTo),
    });
    notifyProjectMessagesChanged(messageRecord.project_id);

    return { success: true, message: 'Файл удален' };
  } catch (error) {
    console.error('Ошибка при удалении файла из сообщения:', error);
    return {
      success: false,
      message: error instanceof Error ? error.message : 'Ошибка при удалении файла'
    };
  }
}

async function getOwnedMessage(
  messageId: number,
  userId: number
): Promise<ProjectMessageRecord | null> {
  const result = await query(`
    SELECT pa.id, pa.project_id, pa.user_id, pa.description
    FROM ProjectActions pa
    JOIN Project p ON p.id = pa.project_id
    WHERE pa.id = @messageId AND pa.user_id = @userId AND ${projectAccessCondition('@userId')}
  `, {
    messageId,
    userId,
  });

  const queryResult = (result as any).recordset || result;
  return queryResult && queryResult.length > 0 ? queryResult[0] : null;
}

async function deleteProjectDocumentByPath(projectId: number, userId: number, filePath: string) {
  const [documentInfo] = await query(`
    SELECT id, filePath, CASE WHEN fileContent IS NULL THEN 0 ELSE 1 END AS storedInDatabase
    FROM ProjectDocuments
    WHERE project_id = @projectId AND uploaded_by = @userId AND filePath = @filePath
  `, {
    projectId,
    userId,
    filePath,
  });

  if (!documentInfo) {
    return;
  }

  if (!documentInfo.storedInDatabase) {
    const publicDir = resolve(process.cwd(), 'public');
    const mediaDir = resolve(publicDir, 'media');
    const absoluteFilePath = resolve(publicDir, `.${documentInfo.filePath}`);
    const relativePath = relative(mediaDir, absoluteFilePath);

    if (!documentInfo.filePath.startsWith('/media/') || !relativePath ||
        relativePath === '..' || relativePath.startsWith(`..${sep}`) || isAbsolute(relativePath)) {
      throw new Error('Некорректный путь файла');
    }

    if (existsSync(absoluteFilePath)) await unlink(absoluteFilePath);
  }

  await query(`
    DELETE FROM ProjectDocuments
    WHERE id = @documentId
  `, {
    documentId: documentInfo.id,
  });
}
