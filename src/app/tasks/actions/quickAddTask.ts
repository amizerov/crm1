'use server';
import { requireApprovedUser } from '@/lib/requireApprovedUser';

import { query } from '@/db/connect';
import { getCurrentUser } from '@/app/(auth)/actions/login';
import { logTaskHistory } from './taskHistory';
import { projectAccessCondition } from '../views/project/projectAccess';

interface QuickAddTaskInput {
    taskName: string;
    statusId: number;
    companyId: number;
    projectId?: number;
    parentId?: number;
}

interface QuickAddTaskResult {
  success: boolean;
  taskId?: number;
  error?: string;
}

export async function quickAddTask(payload: QuickAddTaskInput): Promise<QuickAddTaskResult> {
  await requireApprovedUser();
  try {
    const { taskName, statusId, companyId, projectId, parentId } = payload;

    if (!taskName?.trim() || !statusId || !companyId) {
      return { success: false, error: 'Недостаточно данных' };
    }
    if (!projectId || !Number.isInteger(projectId) || projectId < 1) {
      return { success: false, error: 'Выберите проект, чтобы создать задачу' };
    }
    if (parentId !== undefined && (!Number.isInteger(parentId) || parentId < 1 || parentId > 2147483647)) {
      return { success: false, error: 'Некорректная родительская задача' };
    }

    // Получаем текущего пользователя для фильтрации по компании
    const currentUser = await getCurrentUser()
    if (!currentUser) {
      throw new Error('Пользователь не авторизован')
    }

    const userId = currentUser.id;

    if (Number.isNaN(userId)) {
      return { success: false, error: 'Некорректный идентификатор пользователя' };
    }

    const result = await query(`
        INSERT INTO Task (taskName, statusId, companyId, projectId, userId, parentId, orderInStatus)
        OUTPUT INSERTED.id
        SELECT @taskName, @statusId, p.companyId, p.id, @userId, @parentId,
          COALESCE((SELECT MAX(t.orderInStatus) FROM Task t WITH (UPDLOCK, HOLDLOCK)
            WHERE t.projectId = p.id AND t.companyId = p.companyId AND t.statusId = s.id
              AND (t.parentId = @parentId OR (t.parentId IS NULL AND @parentId IS NULL))), -1) + 1
        FROM Project p
        JOIN StatusTask s ON s.id = @statusId AND s.projectId = p.id
        WHERE p.id = @projectId AND p.companyId = @companyId AND ${projectAccessCondition('@userId')}
          AND (@parentId IS NULL OR EXISTS (
            SELECT 1 FROM Task parent WITH (HOLDLOCK)
            WHERE parent.id = @parentId AND parent.projectId = p.id AND parent.companyId = p.companyId
          ))
      `, {
        taskName: taskName.trim(),
        statusId,
        companyId,
        projectId,
        userId,
        parentId: parentId ?? null
      });

    const newTaskId = result[0]?.id;
    if (!newTaskId) return { success: false, error: 'Проект, статус или родительская задача недоступны' };

    // Логируем создание задачи
    await logTaskHistory(newTaskId, { actionType: 'created' });

    return { success: true, taskId: newTaskId };
  } catch (error) {
    console.error('quickAddTask error:', error);
    return { success: false, error: 'Ошибка при создании задачи' };
  }
}
