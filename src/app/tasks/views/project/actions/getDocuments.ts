'use server';
import { requireApprovedUser } from '@/lib/requireApprovedUser';

import { query } from '@/db/connect';
import { getCurrentUser } from '@/app/(auth)/actions/login';
import { projectAccessCondition } from '../projectAccess';

export interface ProjectDocument {
  id: number;
  filename: string;
  originalName: string;
  filePath: string;
  mimeType: string;
  fileSize: number;
  uploaded_by: number;
  uploaded_at: string;
  uploader_name: string;
  source: 'project' | 'task';
  origin?: 'documents' | 'discussion';
  task_id?: number;
  task_title?: string;
}

// Получение документов проекта из таблицы ProjectDocuments
export async function getProjectDocuments(projectId: number): Promise<ProjectDocument[]> {
  await requireApprovedUser();
  try {
    const currentUser = await getCurrentUser();
    
    if (!currentUser) {
      return [];
    }

    const result = await query(`
      SELECT 
        pd.id,
        pd.filename,
        pd.originalName,
        pd.filePath,
        pd.mimeType,
        pd.fileSize,
        pd.uploaded_by,
        pd.uploaded_at,
        ISNULL(u.nicName, u.fullName) as uploader_name,
        'project' as source,
        CASE
          WHEN EXISTS (
            SELECT 1
            FROM ProjectActions pa
            WHERE pa.project_id = pd.project_id
              AND pa.description LIKE '%' + pd.filePath + '%'
          )
          THEN 'discussion'
          ELSE 'documents'
        END as origin
      FROM ProjectDocuments pd
      JOIN Project p ON p.id = pd.project_id
      LEFT JOIN [Users] u ON pd.uploaded_by = u.id
      WHERE p.id = @projectId AND ${projectAccessCondition('@userId')}
      ORDER BY pd.uploaded_at DESC
    `, {
      projectId, userId: currentUser.id
    });

    const documents = (result as any).recordset || result;
    return documents;
  } catch (error) {
    console.error('Ошибка при получении документов проекта:', error);
    return [];
  }
}

// Получение документов задач проекта из таблицы TaskDocuments
export async function getTaskDocuments(projectId: number): Promise<ProjectDocument[]> {
  await requireApprovedUser();
  try {
    const currentUser = await getCurrentUser();
    
    if (!currentUser) {
      return [];
    }

    const result = await query(`
      SELECT 
        td.id,
        td.filename,
        td.originalName,
        td.filePath,
        td.mimeType,
        td.fileSize,
        td.uploadedBy as uploaded_by,
        td.dtc as uploaded_at,
        ISNULL(u.nicName, u.fullName) as uploader_name,
        'task' as source,
        t.id as task_id,
        t.taskName as task_title
      FROM TaskDocuments td
      INNER JOIN Task t ON td.taskId = t.id
      JOIN Project p ON p.id = t.projectId AND p.companyId = t.companyId
      LEFT JOIN [Users] u ON td.uploadedBy = u.id
      WHERE p.id = @projectId AND ${projectAccessCondition('@userId')}
      ORDER BY td.dtc DESC
    `, {
      projectId, userId: currentUser.id
    });

    const documents = (result as any).recordset || result;
    return documents;
  } catch (error) {
    console.error('Ошибка при получении документов задач:', error);
    return [];
  }
}
