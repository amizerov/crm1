'use server';

import { query } from '@/db/connect';
import { requireApprovedUser } from '@/lib/requireApprovedUser';
import type { DependencyType, TaskDependency } from '../taskDependencies';
import { taskMutationTransaction } from '../taskDependencySql';
import { projectAccessCondition } from '../views/project/projectAccess';

const validId = (id: number) => Number.isInteger(id) && id > 0 && id <= 2147483647;

export async function getTaskDependencies(projectId: number): Promise<TaskDependency[]> {
  const userId = await requireApprovedUser();
  if (!validId(projectId)) return [];

  const rows = await query(`
    IF OBJECT_ID(N'dbo.TaskDependency', N'U') IS NOT NULL AND OBJECT_ID(N'dbo.TaskDependencyPhase', N'IF') IS NOT NULL
      SELECT d.predecessorId, a.taskName AS predecessorName, d.successorId, b.taskName AS successorName,
             d.dependencyType, CAST(CASE WHEN COALESCE(phase.phase, 0) <
              CASE d.dependencyType WHEN 'SS' THEN 1 ELSE 2 END THEN 1 ELSE 0 END AS BIT) AS blocked
      FROM dbo.TaskDependency d
      JOIN dbo.Task a ON a.id = d.predecessorId
      JOIN dbo.Task b ON b.id = d.successorId
      JOIN dbo.Project p ON p.id = b.projectId AND p.id = a.projectId AND p.companyId = a.companyId AND p.companyId = b.companyId
      OUTER APPLY dbo.TaskDependencyPhase(a.statusId) phase
      WHERE p.id = @projectId AND ${projectAccessCondition('@userId')}
      ORDER BY d.successorId, d.predecessorId;
  `, { projectId, userId });
  return rows;
}

export async function saveTaskDependency(projectId: number, predecessorId: number, successorId: number, type: DependencyType | null) {
  const userId = await requireApprovedUser();
  if (![projectId, predecessorId, successorId].every(validId) || predecessorId === successorId ||
      (type !== 'SS' && type !== 'FS' && type !== null)) return { error: 'Выберите две разные задачи одного проекта.' };

  try {
    const [result] = await query(taskMutationTransaction(`
      DECLARE @result VARCHAR(12) = 'unavailable';
      IF OBJECT_ID(N'dbo.CheckTaskDependencyTransition', N'P') IS NULL
        SET @result = 'missing';
      ELSE IF EXISTS (
        SELECT 1 FROM dbo.Project p
        JOIN dbo.Task a WITH (UPDLOCK, HOLDLOCK) ON a.id = @predecessorId AND a.projectId = p.id AND a.companyId = p.companyId
        JOIN dbo.Task b WITH (UPDLOCK, HOLDLOCK) ON b.id = @successorId AND b.projectId = p.id AND b.companyId = p.companyId
        WHERE p.id = @projectId AND ${projectAccessCondition('@userId')}
      )
      BEGIN
        DECLARE @lockResult INT, @resource NVARCHAR(255) = CONCAT(N'TaskDependencies:', @projectId);
        EXEC @lockResult = sys.sp_getapplock @Resource = @resource, @LockMode = 'Exclusive', @LockTimeout = 5000;
        IF @lockResult < 0 THROW 51022, 'Dependency lock unavailable', 1;
        SET @result = 'saved';

        IF @type IS NULL
          DELETE dbo.TaskDependency WHERE predecessorId = @predecessorId AND successorId = @successorId;
        ELSE
        BEGIN
          DECLARE @visited TABLE (id INT PRIMARY KEY, processed BIT NOT NULL DEFAULT 0);
          INSERT @visited (id) VALUES (@successorId);
          DECLARE @current INT;
          WHILE EXISTS (SELECT 1 FROM @visited WHERE processed = 0)
          BEGIN
            SELECT TOP (1) @current = id FROM @visited WHERE processed = 0;
            IF @current = @predecessorId
            BEGIN
              SET @result = 'cycle';
              BREAK;
            END;
            UPDATE @visited SET processed = 1 WHERE id = @current;
            INSERT @visited (id)
              SELECT d.successorId FROM dbo.TaskDependency d
              WHERE d.predecessorId = @current AND NOT EXISTS (SELECT 1 FROM @visited v WHERE v.id = d.successorId);
          END;

          IF @result = 'saved'
          BEGIN
            UPDATE dbo.TaskDependency SET dependencyType = @type WHERE predecessorId = @predecessorId AND successorId = @successorId;
            IF @@ROWCOUNT = 0
              INSERT dbo.TaskDependency (predecessorId, successorId, dependencyType) VALUES (@predecessorId, @successorId, @type);
          END;
        END;
      END;
      SELECT @result AS result;
    `), { projectId, predecessorId, successorId, type, userId });

    switch (result?.result) {
      case 'saved': return { success: true };
      case 'cycle': return { error: 'Эта связь замкнёт цепочку зависимостей.' };
      case 'missing': return { error: 'Для связей задач нужно обновить схему базы данных.' };
      default: return { error: 'Связывать можно только доступные задачи одного проекта.' };
    }
  } catch (error) {
    console.error('Ошибка сохранения связи задач:', error);
    return { error: 'Не удалось сохранить связь задач.' };
  }
}
