'use server';
import { requireApprovedUser } from '@/lib/requireApprovedUser';

import { unlink } from 'fs/promises';
import { existsSync } from 'fs';
import { resolve } from 'path';
import { query } from '@/db/connect';
import { getCurrentUser } from '@/app/(auth)/actions/login';
import { notifyProjectMessagesChanged } from '@/lib/projectMessageEvents';
import { after } from 'next/server';
import { sendEmail } from '@/lib/email';
import { hasUserAccess } from '@/lib/userApproval';
import { projectAccessCondition } from '../projectAccess';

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

interface DiscussionAttachment {
  name: string;
  path: string;
}

const ATTACHMENT_PREFIX = '__PROJECT_ATTACHMENT__';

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
        ISNULL(u.nicName, u.fullName) as user_name
      FROM ProjectActions pa
      JOIN Project p ON p.id = pa.project_id
      LEFT JOIN [Users] u ON pa.user_id = u.id
      WHERE pa.project_id = @projectId AND ${projectAccessCondition('@userId')}
      ORDER BY pa.dtc ASC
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
export async function addProjectMessage(projectId: number, message: string): Promise<void> {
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

    const description = message.trim();
    const [savedMessage] = await query(`
      INSERT INTO ProjectActions (project_id, user_id, description, dtc)
      OUTPUT INSERTED.id
      SELECT p.id, @userId, @message, GETDATE()
      FROM Project p
      WHERE p.id = @projectId AND ${projectAccessCondition('@userId')}
    `, {
      projectId,
      userId: currentUser.id,
      message: description
    });
    if (!savedMessage) throw new Error('Проект недоступен');

    notifyProjectMessagesChanged(projectId);
    const author = currentUser.nicName || currentUser.fullName || currentUser.login;
    after(async () => {
      try {
        await emailProjectMessage(projectId, author, description);
      } catch (error) {
        console.error('Ошибка рассылки сообщения проекта', { projectId, messageId: savedMessage.id, error });
      }
    });
  } catch (error) {
    console.error('Ошибка при добавлении сообщения:', error);
    throw error;
  }
}

async function emailProjectMessage(projectId: number, author: string, description: string) {
  const users = await query(`
    SELECT p.projectName, u.id, u.email, u.isAprooved, u.isVerified
    FROM Project p
    JOIN [Users] u ON ${projectAccessCondition('u.id')}
    WHERE p.id = @projectId AND u.email IS NOT NULL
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
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, '');
  const body = [
    `Проект: ${projectName}\nАвтор: ${author}`,
    text,
    names.length ? `Вложения в чате: ${names.join(', ')}` : '',
    appUrl ? `Открыть CRM: ${appUrl}/tasks/views` : '',
  ].filter(Boolean).join('\n\n');

  const results = await Promise.allSettled(Array.from(recipients.values(), email =>
    sendEmail(email, `[TMS] Новое сообщение в проекте «${projectName}»`, '', body)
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
    const nextText = text.trim();

    if (!nextText && parsedMessage.attachments.length === 0) {
      return { success: false, message: 'Сообщение не может быть пустым' };
    }

    await query(`
      UPDATE ProjectActions
      SET description = @description, dtu = GETDATE()
      WHERE id = @messageId
    `, {
      messageId,
      description: buildMessageDescription(nextText, parsedMessage.attachments),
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
      await deleteProjectDocumentByPath(messageRecord.project_id, attachment.path);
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

    await deleteProjectDocumentByPath(messageRecord.project_id, attachmentToDelete.path);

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
      description: buildMessageDescription(parsedMessage.text, nextAttachments),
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

function parseMessageDescription(description: string) {
  const lines = description.split('\n');
  const textLines: string[] = [];
  const attachments: DiscussionAttachment[] = [];

  for (const line of lines) {
    if (line.startsWith(ATTACHMENT_PREFIX)) {
      try {
        const attachment = JSON.parse(line.slice(ATTACHMENT_PREFIX.length));
        if (typeof attachment?.name === 'string' && typeof attachment?.path === 'string') {
          attachments.push(attachment);
        }
      } catch {
        textLines.push(line);
      }
    } else {
      textLines.push(line);
    }
  }

  return {
    text: textLines.join('\n').trim(),
    attachments,
  };
}

function buildMessageDescription(text: string, attachments: DiscussionAttachment[]) {
  const attachmentLines = attachments.map((attachment) => (
    `${ATTACHMENT_PREFIX}${JSON.stringify(attachment)}`
  ));

  return [
    text.trim(),
    ...attachmentLines,
  ].filter(Boolean).join('\n');
}

async function deleteProjectDocumentByPath(projectId: number, filePath: string) {
  const documentResult = await query(`
    SELECT id, filePath
    FROM ProjectDocuments
    WHERE project_id = @projectId AND filePath = @filePath
  `, {
    projectId,
    filePath,
  });

  const documents = (documentResult as any).recordset || documentResult;
  const documentInfo = documents && documents.length > 0 ? documents[0] : null;

  if (!documentInfo) {
    return;
  }

  const publicDir = resolve(process.cwd(), 'public');
  const absoluteFilePath = resolve(publicDir, documentInfo.filePath.replace(/^\/+/, ''));

  if (!absoluteFilePath.startsWith(publicDir)) {
    throw new Error('Некорректный путь файла');
  }

  if (existsSync(absoluteFilePath)) {
    await unlink(absoluteFilePath);
  }

  await query(`
    DELETE FROM ProjectDocuments
    WHERE id = @documentId
  `, {
    documentId: documentInfo.id,
  });
}
