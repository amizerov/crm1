'use server';
import { projectMutationQuery, requireProjectPermission } from '@/lib/projectPermissions';
import { requireApprovedUser } from '@/lib/requireApprovedUser';

import { query } from '@/db/connect';
import { revalidatePath } from 'next/cache';
import { getCurrentUser } from '@/app/(auth)/actions/login';
import { projectAccessCondition } from '@/app/tasks/views/project/projectAccess';
import { taskMutationTransaction } from '@/app/tasks/taskDependencySql';

export interface StatusTask {
  id: number;
  projectId: number | null;
  stepOrder: number;
  status: string;
  statusEng: string;
  description?: string;
  isHiddenByDefault?: boolean;
}

// Получить статусы по умолчанию (без проекта)
export async function getDefaultStatuses(): Promise<StatusTask[]> {
  await requireApprovedUser();
  try {
    const result = await query(
      `SELECT id, projectId, stepOrder, status, statusEng, description, isHiddenByDefault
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
      `SELECT s.id, s.projectId, s.stepOrder, s.status, s.statusEng, s.description, s.isHiddenByDefault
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
  await requireProjectPermission(projectId, 'manage');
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
      await projectMutationQuery(projectId,
        `INSERT INTO StatusTask (projectId, stepOrder, status, statusEng, description, isHiddenByDefault)
         VALUES (@projectId, @stepOrder, @status, @statusEng, @description, 0)`,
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
  await requireProjectPermission(projectId, 'manage');
  try {
    // Копируем статусы по умолчанию
    await projectMutationQuery(projectId,
      `INSERT INTO StatusTask (projectId, stepOrder, status, statusEng, description, isHiddenByDefault)
       SELECT @projectId, stepOrder, status, statusEng, description, isHiddenByDefault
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
  stepOrder?: number;
  description?: string;
  isHiddenByDefault?: boolean;
}) {
  const userId = await requireProjectPermission(input.projectId, 'manage');
  try {
    const { projectId, status, stepOrder, description, isHiddenByDefault = false } = input;
    if (typeof isHiddenByDefault !== 'boolean') return {success:false,error:'Некорректный признак скрытия'};

    const name = status?.trim();
    if (!name) {
      return { success: false, error: 'Название статуса обязательно' };
    }
    if (!Number.isInteger(projectId) || projectId < 1 || projectId > 2147483647 || name.length > 150 ||
      (stepOrder !== undefined && (!Number.isInteger(stepOrder) || stepOrder < 1 || stepOrder > 2147483647))) {
      return { success: false, error: 'Укажите проект и название колонки не длиннее 150 символов' };
    }

    const [result, ...otherStatuses] = await projectMutationQuery(projectId,
      taskMutationTransaction(`
        DECLARE @createdStatusId INT, @result NVARCHAR(20);
        IF NOT EXISTS (SELECT 1 FROM Project p WITH (UPDLOCK, HOLDLOCK)
          WHERE p.id = @projectId AND ${projectAccessCondition('@userId')})
          SET @result = 'unavailable';
        ELSE IF EXISTS (SELECT 1 FROM StatusTask WITH (UPDLOCK, HOLDLOCK)
          WHERE projectId = @projectId AND LOWER(TRIM(status)) = LOWER(@status))
          SET @result = 'duplicate';
        ELSE
        BEGIN
          DECLARE @position INT = @stepOrder;
          IF @position IS NULL
          BEGIN
            SELECT @position = MIN(stepOrder) FROM StatusTask WITH (UPDLOCK, HOLDLOCK)
            WHERE projectId = @projectId AND (
              LOWER(TRIM(status)) IN (N'готово', N'выполнено', N'завершено', N'done', N'completed')
              OR LOWER(TRIM(statusEng)) IN (N'done', N'completed', N'finished')
            );
            IF @position IS NULL
              SELECT @position = COALESCE(MAX(stepOrder), 0) + 1 FROM StatusTask WITH (UPDLOCK, HOLDLOCK) WHERE projectId = @projectId;
            ELSE
              UPDATE StatusTask SET stepOrder = stepOrder + 1 WHERE projectId = @projectId AND stepOrder >= @position;
          END;

          INSERT INTO StatusTask (projectId, stepOrder, status, statusEng, description, isHiddenByDefault)
          VALUES (@projectId, @position, @status, @statusEng, @description, @isHiddenByDefault);
          SET @createdStatusId = CONVERT(INT, SCOPE_IDENTITY());
          SET @result = 'saved';
        END;
        SELECT @result AS result, @createdStatusId AS statusId,
          s.id, s.projectId, s.stepOrder, s.status, s.statusEng, s.description, s.isHiddenByDefault
        FROM (VALUES (1)) outcome(marker)
        LEFT JOIN StatusTask s ON @result = 'saved' AND s.projectId = @projectId
        ORDER BY s.stepOrder, s.id;
      `),
      {
        userId,
        isHiddenByDefault,
        projectId,
        stepOrder: stepOrder ?? null,
        status: name,
        statusEng: name.replace(/\s+/g, '_'),
        description: description?.trim() || null
      }
    );

    if (result?.result === 'duplicate') return { success: false, error: 'Колонка с таким названием уже есть' };
    if (!result?.statusId) return { success: false, error: 'Проект недоступен' };
    revalidatePath(`/projects/${projectId}`);
    const statuses: StatusTask[] = [result, ...otherStatuses].map(
      ({ id, projectId, stepOrder, status, statusEng, description, isHiddenByDefault }) =>
        ({ id, projectId, stepOrder, status, statusEng, description, isHiddenByDefault })
    );
    return { success: true, statusId: result.statusId as number, statuses };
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
  isHiddenByDefault?: boolean;
  projectId: number;
}) {
  await requireProjectPermission(input.projectId, 'manage');
  try {
    const { id, status, stepOrder, description, projectId, isHiddenByDefault } = input;
    if (isHiddenByDefault !== undefined && typeof isHiddenByDefault !== 'boolean') return {success:false,error:'Некорректный признак скрытия'};

    if (!status?.trim()) {
      return { success: false, error: 'Название статуса обязательно' };
    }

    await projectMutationQuery(projectId,
      `UPDATE StatusTask
       SET status = @status, 
           statusEng = @statusEng,
           stepOrder = @stepOrder, 
           description = @description,
           isHiddenByDefault = COALESCE(@isHiddenByDefault, isHiddenByDefault)
       WHERE id = @id AND projectId = @projectId`,
      {
        id,
        isHiddenByDefault: isHiddenByDefault ?? null,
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
  await requireProjectPermission(projectId, 'manage');
  try {
    // Проверяем, используется ли этот статус в задачах
    const tasksWithStatus = await query(
      `SELECT COUNT(*) as count FROM Task t JOIN StatusTask s ON s.id=t.statusId
       WHERE s.id = @id AND s.projectId = @projectId`,
      { id, projectId }
    ) as { count: number }[];

    if (tasksWithStatus[0]?.count > 0) {
      return { 
        success: false, 
        error: `Невозможно удалить статус, так как он используется в ${tasksWithStatus[0].count} задачах` 
      };
    }

    await projectMutationQuery(projectId,
      `IF EXISTS(SELECT 1 FROM Task WITH(UPDLOCK,HOLDLOCK) WHERE statusId=@id)
         THROW 50002,N'Status contains tasks',1;
       DELETE FROM StatusTask WHERE id = @id AND projectId = @projectId`,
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
  await requireProjectPermission(projectId, 'manage');
  try {
    for (let i = 0; i < statusIds.length; i++) {
      await projectMutationQuery(projectId,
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

// Change visibility without overwriting a concurrently edited name or order.
export async function setProjectStatusVisibility(projectId: number, statusId: number, isHiddenByDefault: boolean) {
  if (!Number.isInteger(projectId) || projectId < 1 || projectId > 2147483647 ||
      !Number.isInteger(statusId) || statusId < 1 || statusId > 2147483647 || typeof isHiddenByDefault !== 'boolean') {
    return { success: false, error: 'Некорректные данные статуса' };
  }
  try {
    const [result] = await projectMutationQuery(projectId, `UPDATE StatusTask SET isHiddenByDefault=@isHiddenByDefault
      WHERE id=@statusId AND projectId=@permissionProjectId;
      SELECT @@ROWCOUNT AS affected;`, {statusId, isHiddenByDefault});
    if (!result?.affected) return {success:false,error:'Статус не найден в проекте'};
    revalidatePath(`/projects/edit/${projectId}`);
    return {success:true};
  } catch {
    return {success:false,error:'Не удалось сохранить видимость статуса'};
  }
}
