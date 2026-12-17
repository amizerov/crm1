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
}

interface QuickAddTaskResult {
  success: boolean;
  taskId?: number;
  error?: string;
}

export async function quickAddTask(payload: QuickAddTaskInput): Promise<QuickAddTaskResult> {
  await requireApprovedUser();
  try {
    const { taskName, statusId, companyId, projectId } = payload;

    if (!taskName?.trim() || !statusId || !companyId) {
      return { success: false, error: 'Недостаточно данных' };
    }
    if (!projectId || !Number.isInteger(projectId) || projectId < 1) {
      return { success: false, error: 'Выберите проект, чтобы создать задачу' };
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

    // Получаем максимальное значение orderInStatus для данного статуса
    const maxOrderResult = await query(`
      SELECT COALESCE(MAX(orderInStatus), 0) as maxOrder
      FROM Task 
      WHERE statusId = @statusId
    `, { statusId });

    const maxOrder = maxOrderResult[0]?.maxOrder || 0;
    const newOrder = maxOrder + 1;

    const result = await query(`
        INSERT INTO Task (taskName, statusId, companyId, projectId, userId, orderInStatus)
        OUTPUT INSERTED.id
        SELECT @taskName, @statusId, p.companyId, p.id, @userId, @newOrder
        FROM Project p
        JOIN StatusTask s ON s.id = @statusId AND s.projectId = p.id
        WHERE p.id = @projectId AND p.companyId = @companyId AND ${projectAccessCondition('@userId')}
      `, {
        taskName: taskName.trim(),
        statusId,
        companyId,
        projectId,
        userId,
        newOrder
      });

    const newTaskId = result[0]?.id;
    if (!newTaskId) return { success: false, error: 'Проект или выбранный статус недоступен' };

    // Логируем создание задачи
    await logTaskHistory(newTaskId, { actionType: 'created' });

    return { success: true, taskId: newTaskId };
  } catch (error) {
    console.error('quickAddTask error:', error);
    return { success: false, error: 'Ошибка при создании задачи' };
  }
}
