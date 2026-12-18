'use server';
import { requireApprovedUser } from '@/lib/requireApprovedUser';

import { connectDB, query } from '@/db/connect';
import sql from 'mssql';
import { logTaskHistory } from './taskHistory';
import { deleteTaskWithDependencies } from '../taskDependencySql';

interface DeleteTaskFromKanbanResult {
  success: boolean;
  error?: string;
}

export async function deleteTaskFromKanban(taskId: number): Promise<DeleteTaskFromKanbanResult> {
  const actorId = await requireApprovedUser();
  try {
    // Получаем информацию о задаче перед удалением для истории
    const taskInfo = await query(`
      SELECT taskName FROM Task WHERE id = @id
    `, { id: taskId });

    const taskName = taskInfo[0]?.taskName;

    // Логируем удаление перед фактическим удалением (CASCADE удалит и историю)
    if (taskName) {
      await logTaskHistory(taskId, {
        actionType: 'deleted',
        oldValue: taskName
      });
    }

    const pool = await connectDB();
    
    // Удаляем задачу (CASCADE удалит историю, но запись об удалении уже создана)
    const result = await pool
      .request()
      .input('id', sql.Int, taskId)
      .input('actorId', sql.Int, actorId)
      .query(deleteTaskWithDependencies('@id'));

    if (!result.recordset[0]?.deletedCount) return { success: false, error: 'Задача недоступна' };
    return { success: true };
  } catch (error) {
    console.error('deleteTaskFromKanban error:', error);
    return { success: false, error: 'Ошибка при удалении задачи' };
  }
}
