'use server';
import { requireApprovedUser } from '@/lib/requireApprovedUser';

import { query } from '@/db/connect';
import { revalidatePath } from 'next/cache';
import { getCurrentUser } from '@/app/(auth)/actions/login';
import { projectAccessCondition } from '@/app/tasks/views/project/projectAccess';

export interface StatusTask {
  id: number;
  projectId: number | null;
  stepOrder: number;
  status: string;
  statusEng: string;
  description?: string;
}

// Получить статусы по умолчанию (без проекта)
export async function getDefaultStatuses(): Promise<StatusTask[]> {
  await requireApprovedUser();
  try {
    const result = await query(
      `SELECT id, projectId, stepOrder, status, statusEng, description
       FROM StatusTask
       WHERE projectId IS NULL
       ORDER BY stepOrder`
    );
    return result as StatusTask[];
  } catch (error) {
    console.error('getDefaultStatuses error:', error);
    return [];
  }
}

// Получить статусы конкретного проекта
export async function getProjectStatuses(projectId: number): Promise<StatusTask[]> {
  await requireApprovedUser();
  try {
    const user = await getCurrentUser();
    if (!user) return [];
    const result = await query(
      `SELECT s.id, s.projectId, s.stepOrder, s.status, s.statusEng, s.description
       FROM StatusTask s JOIN Project p ON p.id = s.projectId
       WHERE p.id = @projectId AND ${projectAccessCondition('@userId')}
       ORDER BY s.stepOrder`,
      { projectId, userId: user.id }
    );
    return result as StatusTask[];
  } catch (error) {
    console.error('getProjectStatuses error:', error);
    return [];
  }
}

// Создать статусы для проекта из шаблона
export async function createProjectStatusesFromTemplate(projectId: number, templateId: number) {
  await requireApprovedUser();
  try {
    // Получаем процессы из шаблона
    const processes = await query(
      `SELECT stepName, stepOrder, description
       FROM Process
       WHERE templateId = @templateId
       ORDER BY stepOrder`,
      { templateId }
    ) as { stepName: string; stepOrder: number; description?: string }[];

    // Создаём статусы для проекта
    for (const process of processes) {
      await query(
        `INSERT INTO StatusTask (projectId, stepOrder, status, statusEng, description)
         VALUES (@projectId, @stepOrder, @status, @statusEng, @description)`,
        {
          projectId,
          stepOrder: process.stepOrder,
          status: process.stepName,
          statusEng: process.stepName.replace(/\s+/g, '_'),
          description: process.description || null
        }
      );
    }

    revalidatePath(`/projects/${projectId}`);
    return { success: true };
  } catch (error) {
    console.error('createProjectStatusesFromTemplate error:', error);
    return { success: false, error: 'Ошибка при создании статусов из шаблона' };
  }
}

// Создать статусы для проекта из статусов по умолчанию
export async function createProjectStatusesFromDefault(projectId: number) {
  await requireApprovedUser();
  try {
    // Копируем статусы по умолчанию
    await query(
      `INSERT INTO StatusTask (projectId, stepOrder, status, statusEng, description)
       SELECT @projectId, stepOrder, status, statusEng, description
       FROM StatusTask
       WHERE projectId IS NULL
       ORDER BY stepOrder`,
      { projectId }
    );

    revalidatePath(`/projects/${projectId}`);
    return { success: true };
  } catch (error) {
    console.error('createProjectStatusesFromDefault error:', error);
    return { success: false, error: 'Ошибка при создании статусов по умолчанию' };
  }
}

// Создать новый статус для проекта
export async function createProjectStatus(input: {
  projectId: number;
  status: string;
  stepOrder: number;
  description?: string;
}) {
  await requireApprovedUser();
  try {
    const { projectId, status, stepOrder, description } = input;

    if (!status?.trim()) {
      return { success: false, error: 'Название статуса обязательно' };
    }

    const result = await query(
      `INSERT INTO StatusTask (projectId, stepOrder, status, statusEng, description)
       OUTPUT INSERTED.id
       VALUES (@projectId, @stepOrder, @status, @statusEng, @description)`,
      {
        projectId,
        stepOrder,
        status: status.trim(),
        statusEng: status.trim().replace(/\s+/g, '_'),
        description: description?.trim() || null
      }
    );

    const resultArray = result as any[];
    revalidatePath(`/projects/${projectId}`);
    return { success: true, statusId: resultArray[0]?.id };
  } catch (error) {
    console.error('createProjectStatus error:', error);
    return { success: false, error: 'Ошибка при создании статуса' };
  }
}

// Обновить статус проекта
export async function updateProjectStatus(input: {
  id: number;
  status: string;
  stepOrder: number;
  description?: string;
  projectId: number;
}) {
  await requireApprovedUser();
  try {
    const { id, status, stepOrder, description, projectId } = input;

    if (!status?.trim()) {
      return { success: false, error: 'Название статуса обязательно' };
    }

    await query(
      `UPDATE StatusTask
       SET status = @status, 
           statusEng = @statusEng,
           stepOrder = @stepOrder, 
           description = @description
       WHERE id = @id AND projectId = @projectId`,
      {
        id,
        status: status.trim(),
        statusEng: status.trim().replace(/\s+/g, '_'),
        stepOrder,
        description: description?.trim() || null,
        projectId
      }
    );

    revalidatePath(`/projects/${projectId}`);
    return { success: true };
  } catch (error) {
    console.error('updateProjectStatus error:', error);
    return { success: false, error: 'Ошибка при обновлении статуса' };
  }
}

// Удалить статус проекта
export async function deleteProjectStatus(id: number, projectId: number) {
  await requireApprovedUser();
  try {
    // Проверяем, используется ли этот статус в задачах
    const tasksWithStatus = await query(
      `SELECT COUNT(*) as count FROM Task WHERE statusId = @id`,
      { id }
    ) as { count: number }[];

    if (tasksWithStatus[0]?.count > 0) {
      return { 
        success: false, 
        error: `Невозможно удалить статус, так как он используется в ${tasksWithStatus[0].count} задачах` 
      };
    }

    await query(
      `DELETE FROM StatusTask WHERE id = @id AND projectId = @projectId`,
      { id, projectId }
    );

    revalidatePath(`/projects/${projectId}`);
    return { success: true };
  } catch (error) {
    console.error('deleteProjectStatus error:', error);
    return { success: false, error: 'Ошибка при удалении статуса' };
  }
}

// Изменить порядок статусов проекта
export async function reorderProjectStatuses(projectId: number, statusIds: number[]) {
  await requireApprovedUser();
  try {
    for (let i = 0; i < statusIds.length; i++) {
      await query(
        `UPDATE StatusTask 
         SET stepOrder = @stepOrder
         WHERE id = @statusId AND projectId = @projectId`,
        {
          statusId: statusIds[i],
          stepOrder: i + 1,
          projectId
        }
      );
    }

    revalidatePath(`/projects/${projectId}`);
    return { success: true };
  } catch (error) {
    console.error('reorderProjectStatuses error:', error);
    return { success: false, error: 'Ошибка при изменении порядка статусов' };
  }
}
