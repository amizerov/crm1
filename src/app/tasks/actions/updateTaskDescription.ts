'use server';
import { requireApprovedUser } from '@/lib/requireApprovedUser';

import { query } from '@/db/connect';
import { revalidatePath } from 'next/cache';
import { logTaskHistory } from './taskHistory';
import { taskAccessCondition } from '../taskAccess';

export async function updateTaskDescription(taskId: number, description: string): Promise<
  { success: true; message: string; description: string } | { success: false; message: string }
> {
  const actorId = await requireApprovedUser();
  if (!Number.isInteger(taskId) || taskId < 1 || taskId > 2147483647 || typeof description !== 'string') {
    return { success: false, message: 'Некорректные данные задачи' };
  }
  try {
    const [saved] = await query(`
      UPDATE t
      SET description = @description, dtu = GETDATE()
      OUTPUT DELETED.description AS oldDescription, INSERTED.description AS description
      FROM Task t
      WHERE t.id = @taskId AND ${taskAccessCondition('@actorId')}
    `, { taskId, description, actorId });
    if (!saved) return { success: false, message: 'Задача недоступна' };

    if ((saved.oldDescription || '') !== saved.description) {
      await logTaskHistory(taskId, {
        actionType: 'description_changed',
        fieldName: 'description',
        oldValue: saved.oldDescription,
        newValue: saved.description,
      });
    }

    revalidatePath('/tasks');
    revalidatePath(`/tasks/edit/${taskId}`);
    
    return { success: true, message: 'Описание задачи сохранено', description: saved.description as string };

  } catch (error) {
    console.error('Ошибка обновления описания задачи:', error);
    return { success: false, message: 'Ошибка сохранения описания' };
  }
}
