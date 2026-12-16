'use server';
import { requireApprovedUser } from '@/lib/requireApprovedUser';

import { randomUUID } from 'node:crypto';
import { getCurrentUser } from '@/app/(auth)/actions/login';
import { query } from '@/db/connect';
import { validateFileComprehensive, sanitizeFileName } from '@/lib/fileValidation';
import { projectAccessCondition } from '../projectAccess';
import { projectDocumentUrlPrefix } from '../documentPath';

export interface UploadDocumentResult {
  success: boolean;
  message: string;
  documentId?: number;
  filePath?: string;
  originalName?: string;
  mimeType?: string;
  fileSize?: number;
}

export async function uploadProjectDocument(
  projectId: number,
  formData: FormData
): Promise<UploadDocumentResult> {
  await requireApprovedUser();
  try {
    const currentUser = await getCurrentUser();
    
    if (!currentUser) {
      return {
        success: false,
        message: 'Пользователь не авторизован'
      };
    }

    if (!Number.isInteger(projectId) || projectId < 1 || projectId > 2147483647) {
      return { success: false, message: 'Некорректный проект' };
    }

    const file = formData.get('file');
    
    if (!(file instanceof File)) {
      return {
        success: false,
        message: 'Файл не найден'
      };
    }

    const isImage = file.type.startsWith('image/');

    // КРИТИЧНО: Комплексная валидация документа или изображения
    const validation = await validateFileComprehensive(
      file,
      isImage ? 'image' : 'document',
      isImage ? 5 * 1024 * 1024 : 50 * 1024 * 1024
    );
    if (!validation.valid) {
      console.warn(`⚠️ Попытка загрузки недопустимого документа: ${file.name} от пользователя ${currentUser.id}`);
      return {
        success: false,
        message: validation.error || 'Файл не прошел проверку безопасности'
      };
    }

    const token = randomUUID();
    const filename = `${token}_${sanitizeFileName(file.name)}`.slice(0, 255);
    const filePath = `${projectDocumentUrlPrefix}${token}`;
    const mimeType = file.type || 'application/octet-stream';
    const [inserted] = await query(`
      INSERT INTO ProjectDocuments (
        project_id, filename, originalName, filePath,
        mimeType, fileSize, uploaded_by, fileContent
      )
      OUTPUT INSERTED.id
      SELECT p.id, @filename, @originalName, @filePath,
        @mimeType, @fileSize, @userId, @fileContent
      FROM Project p
      WHERE p.id = @projectId AND ${projectAccessCondition('@userId')}
    `, {
      projectId,
      filename,
      originalName: file.name,
      filePath,
      mimeType,
      fileSize: file.size,
      fileContent: Buffer.from(await file.arrayBuffer()),
      userId: currentUser.id
    });

    if (!inserted) return { success: false, message: 'Проект недоступен' };

    return {
      success: true,
      message: 'Документ успешно загружен',
      documentId: inserted.id,
      filePath,
      originalName: file.name,
      mimeType,
      fileSize: file.size
    };
  } catch (error) {
    console.error('Ошибка при загрузке документа:', error);
    return {
      success: false,
      message: 'Ошибка при загрузке документа'
    };
  }
}
