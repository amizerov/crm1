'use server';

import { revalidatePath } from 'next/cache';
import { query } from '@/db/connect';
import { requireApprovedUser } from '@/lib/requireApprovedUser';
import { projectPermissionCondition } from '@/lib/projectPermissionSql';
import { taskMutationTransaction } from '../taskDependencySql';

const validId = (id: number) => Number.isInteger(id) && id > 0 && id <= 2147483647;

export async function moveTaskToRoot(taskId: number, expectedParentId: number) {
  try {
    const actorId = await requireApprovedUser();
    if (!validId(taskId) || !validId(expectedParentId) || taskId === expectedParentId) {
      return { success: false, error: 'Некорректная задача или её родитель.' };
    }
    const [moved] = await query(taskMutationTransaction(`SET NOCOUNT ON;
      DECLARE @changed TABLE (previousParentId INT);
      UPDATE t WITH (UPDLOCK, HOLDLOCK)
      SET parentId = NULL,
          orderInStatus = COALESCE((SELECT MAX(root.orderInStatus)
            FROM dbo.Task root WITH (UPDLOCK, HOLDLOCK)
            WHERE root.projectId = t.projectId AND root.companyId = t.companyId
              AND root.statusId = t.statusId AND root.parentId IS NULL), -1) + 1,
          dtu = GETDATE()
      OUTPUT DELETED.parentId INTO @changed
      FROM dbo.Task t
      JOIN Project p ON p.id = t.projectId AND p.companyId = t.companyId
      WHERE t.id = @taskId AND t.parentId = @expectedParentId
        AND ${projectPermissionCondition('view', '@actorId')};

      INSERT INTO dbo.TaskHistory (taskId, userId, actionType, fieldName, oldValue, newValue, description)
      SELECT @taskId, @actorId, N'moved', N'parentId', CONVERT(NVARCHAR(255), previousParentId), NULL,
        N'Задача вынесена на верхний уровень из подзадач #' + CONVERT(NVARCHAR(255), previousParentId)
      FROM @changed;

      SELECT previousParentId FROM @changed;
    `), { taskId, expectedParentId, actorId });

    if (!moved) return { success: false, error: 'Задача недоступна или её родитель уже изменился. Обновите доску.' };
    revalidatePath('/tasks/views');
    revalidatePath(`/tasks/edit/${taskId}`);
    revalidatePath(`/tasks/edit/${moved.previousParentId}`);
    return { success: true };
  } catch (error) {
    console.error('Ошибка переноса задачи на верхний уровень', { taskId, error });
    return { success: false, error: 'Не удалось вынести задачу на верхний уровень.' };
  }
}
