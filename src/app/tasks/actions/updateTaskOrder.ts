'use server';

import { requireApprovedUser } from '@/lib/requireApprovedUser';
import { query } from '@/db/connect';
import { logTaskHistory } from './taskHistory';
import { notifyTaskStatusChange } from '../taskEmail';
import { projectAccessCondition } from '../views/project/projectAccess';
import { checkTaskDependencyTransition, dependencyError } from '../taskDependencySql';

interface TaskPlacement {
  parentId: number | null;
  siblingId?: number;
  after: boolean;
}

function isValidId(value: number) {
  return Number.isInteger(value) && value > 0 && value <= 2147483647;
}

export async function updateTaskOrder(taskId: number, newStatusId: number, placement: TaskPlacement) {
  const userId = await requireApprovedUser();
  if (!isValidId(taskId) || !isValidId(newStatusId) || !placement ||
      (placement.parentId !== null && !isValidId(placement.parentId)) ||
      (placement.siblingId !== undefined && !isValidId(placement.siblingId))) {
    return { error: 'Некорректная позиция задачи' };
  }

  try {
    const [change] = await query(`
      SET NOCOUNT ON;
      SET XACT_ABORT ON;
      BEGIN TRY
        BEGIN TRANSACTION;

        DECLARE @projectId INT, @companyId INT, @oldStatusId INT, @oldOrder INT,
                @oldStatusName NVARCHAR(255), @newStatusName NVARCHAR(255), @newOrder INT;

        SELECT @projectId = t.projectId, @companyId = t.companyId,
               @oldStatusId = t.statusId, @oldOrder = t.orderInStatus,
               @oldStatusName = oldStatus.status, @newStatusName = newStatus.status
        FROM Task t WITH (UPDLOCK, HOLDLOCK)
        JOIN Project p ON p.id = t.projectId AND p.companyId = t.companyId
        JOIN StatusTask newStatus ON newStatus.id = @newStatusId AND newStatus.projectId = p.id
        LEFT JOIN StatusTask oldStatus ON oldStatus.id = t.statusId
        WHERE t.id = @taskId AND ${projectAccessCondition('@userId')}
          AND (t.parentId = @parentId OR (t.parentId IS NULL AND @parentId IS NULL));

        IF @projectId IS NOT NULL
        BEGIN
          ${checkTaskDependencyTransition('@taskId', '@newStatusId')}
          DECLARE @siblings TABLE (id INT PRIMARY KEY, statusId INT, position INT);
          INSERT INTO @siblings
          SELECT id, statusId, ROW_NUMBER() OVER (
            PARTITION BY statusId ORDER BY COALESCE(orderInStatus, 2147483647), id
          ) - 1
          FROM Task WITH (UPDLOCK, HOLDLOCK)
          WHERE id <> @taskId AND projectId = @projectId AND companyId = @companyId
            AND statusId IN (@oldStatusId, @newStatusId)
            AND (parentId = @parentId OR (parentId IS NULL AND @parentId IS NULL));

          SELECT @newOrder = position + @after FROM @siblings
          WHERE id = @siblingId AND statusId = @newStatusId;
          IF @newOrder IS NULL
            SELECT @newOrder = COUNT(*) FROM @siblings WHERE statusId = @newStatusId;

          UPDATE t SET orderInStatus = target.position, dtu = GETDATE()
          FROM Task t
          JOIN @siblings s ON s.id = t.id
          CROSS APPLY (VALUES (s.position + CASE
            WHEN s.statusId = @newStatusId AND s.position >= @newOrder THEN 1 ELSE 0 END)) target(position)
          WHERE t.orderInStatus IS NULL OR t.orderInStatus <> target.position;

          UPDATE Task SET statusId = @newStatusId, orderInStatus = @newOrder, dtu = GETDATE()
          WHERE id = @taskId AND (@oldStatusId IS NULL OR @oldStatusId <> @newStatusId
            OR @oldOrder IS NULL OR @oldOrder <> @newOrder);
        END

        COMMIT TRANSACTION;
        SELECT @projectId AS projectId, @oldStatusId AS oldStatusId, @newStatusId AS newStatusId,
               @oldStatusName AS oldStatusName, @newStatusName AS newStatusName,
               @oldOrder AS oldOrder, @newOrder AS newOrder;
      END TRY
      BEGIN CATCH
        IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
        THROW;
      END CATCH;
    `, {
      taskId, userId, newStatusId, parentId: placement.parentId,
      siblingId: placement.siblingId ?? null, after: Number(placement.after === true),
    });

    if (change?.dependencyBlock) return { error: change.dependencyBlock, dependencyBlocked: true };
    if (!change?.projectId) return { error: 'Задача или выбранный статус недоступны' };
    if (change.oldStatusId !== change.newStatusId) {
      notifyTaskStatusChange(taskId, userId, change);
      await logTaskHistory(taskId, {
        actionType: 'order_changed',
        fieldName: 'status_and_order',
        oldValue: change.oldStatusName,
        newValue: change.newStatusName,
        description: `переместил(а) задачу из «${change.oldStatusName}» в «${change.newStatusName}»`,
      });
    } else if (change.oldOrder !== change.newOrder) {
      await logTaskHistory(taskId, {
        actionType: 'order_changed',
        fieldName: 'order_in_status',
        oldValue: change.oldOrder == null ? undefined : `позиция ${change.oldOrder + 1}`,
        newValue: `позиция ${change.newOrder + 1}`,
        description: `изменил(а) порядок задачи в «${change.newStatusName}»`,
      });
    }

    return { success: true };
  } catch (error) {
    const blocked = dependencyError(error);
    if (blocked) return { error: blocked, dependencyBlocked: true };
    console.error('Ошибка обновления порядка задачи:', error);
    return { error: 'Не удалось обновить порядок задачи' };
  }
}
