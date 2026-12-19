'use server';
import { requireApprovedUser } from '@/lib/requireApprovedUser';

import { connectDB } from '@/db/connect';
import sql from 'mssql';
import { deleteTaskWithDependencies, taskDeletionError } from '../taskDependencySql';

interface DeleteTaskFromKanbanResult {
  success: boolean;
  error?: string;
}

export async function deleteTaskFromKanban(taskId: number): Promise<DeleteTaskFromKanbanResult> {
  const actorId = await requireApprovedUser();
  try {
    const pool = await connectDB();
    
    // Проверка подзадач и удаление выполняются в одной транзакции.
    const result = await pool
      .request()
      .input('id', sql.Int, taskId)
      .input('actorId', sql.Int, actorId)
      .query(deleteTaskWithDependencies('@id'));

    if (!result.recordset[0]?.deletedCount) return { success: false, error: 'Задача недоступна' };
    return { success: true };
  } catch (error) {
    const blocked = taskDeletionError(error);
    if (blocked) return { success: false, error: blocked };
    console.error('deleteTaskFromKanban error:', error);
    return { success: false, error: 'Ошибка при удалении задачи' };
  }
}
