'use server'
import { requireApprovedUser } from '@/lib/requireApprovedUser';

import { query } from '@/db/connect'
import { redirect } from 'next/navigation'
import { logTaskHistory } from './taskHistory'
import { deleteTaskWithDependencies } from '../taskDependencySql'

export async function deleteTask(id: number) {
  const actorId = await requireApprovedUser();
  try {
    // Получаем информацию о задаче перед удалением
    const taskInfo = await query(`
      SELECT taskName FROM Task WHERE id = @id
    `, { id });

    const taskName = taskInfo[0]?.taskName;

    // Логируем удаление
    if (taskName) {
      await logTaskHistory(id, {
        actionType: 'deleted',
        oldValue: taskName
      });
    }

    const [result] = await query(deleteTaskWithDependencies('@id'), { id, actorId })
    if (!result?.deletedCount) throw new Error('Задача недоступна');
  } catch (error) {
    console.error('Error deleting task:', error)
    throw new Error('Failed to delete task')
  }

  redirect('/tasks')
}

export async function deleteTaskById(id: number) {
  const actorId = await requireApprovedUser();
  try {
    // Получаем информацию о задаче перед удалением
    const taskInfo = await query(`
      SELECT taskName FROM Task WHERE id = @id
    `, { id });

    const taskName = taskInfo[0]?.taskName;

    // Логируем удаление
    if (taskName) {
      await logTaskHistory(id, {
        actionType: 'deleted',
        oldValue: taskName
      });
    }

    const [result] = await query(deleteTaskWithDependencies('@id'), { id, actorId })
    if (!result?.deletedCount) throw new Error('Задача недоступна');
  } catch (error) {
    console.error('Error deleting task:', error)
    throw new Error('Failed to delete task')
  }
}
