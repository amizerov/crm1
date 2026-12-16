'use server';

import { randomUUID } from 'node:crypto';
import { realpath, unlink } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { revalidatePath } from 'next/cache';
import { requireApprovedUser } from '@/lib/requireApprovedUser';
import { query } from '@/db/connect';
import { logTaskHistory } from './taskHistory';
import { saveTaskDocumentChunk, taskDocumentAccess } from '../taskDocumentUpload';
import { taskDocumentChunkSize, taskDocumentSizeLimit } from '../taskDocumentLimits';

export async function uploadTaskDocument(taskId: number, formData: FormData) {
  const userId = await requireApprovedUser();
  const file = formData.get('file');
  if (!(file instanceof File) || file.size === 0) return { success: false, message: 'Выберите непустой файл' };

  const isChunk = formData.get('isChunk') === 'true';
  const originalName = isChunk ? formData.get('originalName') : file.name;
  if (typeof originalName !== 'string' || !originalName.trim() || originalName.length > 255 || /[/\\\x00-\x1f]/.test(originalName)) {
    return { success: false, message: 'Некорректное имя файла' };
  }
  if (file.size > taskDocumentSizeLimit) return { success: false, message: 'Максимальный размер файла — 10 МБ' };

  const uploadedId = formData.get('fileId');
  const chunkIndex = Number(formData.get('chunkIndex') ?? NaN);
  const totalChunks = Number(formData.get('totalChunks') ?? NaN);
  if (isChunk && (typeof uploadedId !== 'string' || !/^[\w-]{1,80}$/.test(uploadedId) ||
      !Number.isInteger(totalChunks) || totalChunks < 2 || totalChunks > Math.ceil(taskDocumentSizeLimit / taskDocumentChunkSize) ||
      !Number.isInteger(chunkIndex) || chunkIndex < 0 || chunkIndex >= totalChunks ||
      file.size > taskDocumentChunkSize || (chunkIndex < totalChunks - 1 && file.size !== taskDocumentChunkSize))) {
    return { success: false, message: 'Некорректная часть файла' };
  }

  try {
    const uploadId = isChunk ? uploadedId : randomUUID();
    const params = {
      taskId, userId, originalName, filePath: `/db/task/${uploadId}`,
      fileContent: Buffer.from(await file.arrayBuffer()),
      mimeType: (file.type || 'application/octet-stream').slice(0, 100),
    };
    const [result] = isChunk
      ? await query(saveTaskDocumentChunk, {
        ...params, uploadId, chunkIndex, totalChunks, maxSize: taskDocumentSizeLimit,
      })
      : await query(`
        INSERT INTO dbo.TaskDocuments (taskId, fileName, originalName, filePath, fileSize, mimeType, uploadedBy, fileContent)
        OUTPUT N'saved' AS state, INSERTED.id
        SELECT @taskId, @originalName, @originalName, @filePath, DATALENGTH(@fileContent), @mimeType, @userId, @fileContent
        WHERE EXISTS (${taskDocumentAccess})
      `, params);

    if (!result || result.state === 'rejected') {
      return { success: false, message: isChunk ? 'Загрузка прервана. Загрузите файл заново' : 'Задача недоступна' };
    }
    if (result.state === 'pending') return { success: true, message: 'Часть файла загружена' };
    if (result.state === 'saved') {
      await logTaskHistory(taskId, { actionType: 'document_added', newValue: originalName });
      revalidatePath(`/tasks/edit/${taskId}`);
    }
    return { success: true, message: 'Документ успешно загружен' };
  } catch (error) {
    console.error('Ошибка загрузки документа:', error);
    return { success: false, message: 'Ошибка загрузки документа' };
  }
}

export async function getTaskDocuments(taskId: number) {
  const userId = await requireApprovedUser();
  try {
    return await query(`
      SELECT td.id, td.fileName, td.originalName, td.filePath, td.fileSize, td.mimeType, td.dtc,
        u.nicName AS uploadedByName
      FROM dbo.TaskDocuments td
      LEFT JOIN [Users] u ON td.uploadedBy = u.id
      WHERE td.taskId = @taskId AND EXISTS (${taskDocumentAccess})
      ORDER BY td.dtc DESC
    `, { taskId, userId });
  } catch (error) {
    console.error('Ошибка получения документов:', error);
    return [];
  }
}

export async function deleteTaskDocument(documentId: number, taskId: number) {
  const userId = await requireApprovedUser();
  try {
    const [file] = await query(`
      DELETE FROM dbo.TaskDocuments
      OUTPUT DELETED.originalName, DELETED.filePath,
        CASE WHEN DELETED.fileContent IS NULL THEN 0 ELSE 1 END AS storedInDatabase
      WHERE id = @documentId AND taskId = @taskId AND EXISTS (${taskDocumentAccess})
    `, { documentId, taskId, userId });
    if (!file) return { success: false, message: 'Документ недоступен' };
    if (!file.storedInDatabase) {
      await unlinkLegacyTaskFile(file.filePath).catch(error => {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') console.error('Ошибка удаления файла с диска:', error);
      });
    }
    await logTaskHistory(taskId, { actionType: 'document_deleted', oldValue: file.originalName });
    revalidatePath(`/tasks/edit/${taskId}`);
    return { success: true, message: 'Документ удален' };
  } catch (error) {
    console.error('Ошибка удаления документа:', error);
    return { success: false, message: 'Ошибка удаления документа' };
  }
}

async function unlinkLegacyTaskFile(filePath: string) {
  if (!/^\/media\/p\d+\/t\d+\/[^/\\]+$/.test(filePath)) return;
  const publicDir = resolve(process.cwd(), 'public');
  const [mediaDir, file] = await Promise.all([
    realpath(resolve(publicDir, 'media')),
    realpath(resolve(publicDir, `.${filePath}`)),
  ]);
  const name = relative(mediaDir, file);
  if (name && name !== '..' && !name.startsWith(`..${sep}`) && !isAbsolute(name)) await unlink(file);
}
