import { taskAccessCondition } from './taskAccess';

export function checkTaskDependencyTransition(task: string, status: string, project?: string, checkAccess = false) {
  return `DECLARE @dependencyBlock NVARCHAR(2048);
    IF OBJECT_ID(N'dbo.GetTaskDependencyBlock', N'P') IS NOT NULL
      OR OBJECT_ID(N'dbo.CheckTaskDependencyTransition', N'P') IS NOT NULL
    BEGIN
      ${checkAccess ? `IF NOT EXISTS (
        SELECT 1 FROM dbo.Task t WITH (UPDLOCK, HOLDLOCK)
        WHERE t.id = ${task} AND ${taskAccessCondition('@actorId')}
      ) SET @dependencyBlock = N'Задача недоступна.';` : ''}
      IF @dependencyBlock IS NULL
      BEGIN
        IF OBJECT_ID(N'dbo.GetTaskDependencyBlock', N'P') IS NOT NULL
          EXEC dbo.GetTaskDependencyBlock @taskId = ${task}, @statusId = ${status},
            ${project ? `@targetProjectId = ${project}, @checkProject = 1,` : ''}
            @blockMessage = @dependencyBlock OUTPUT;
        ELSE
          EXEC dbo.CheckTaskDependencyTransition ${task}, ${status}${project ? `, ${project}, 1` : ''};
      END;
    END;
    IF @dependencyBlock IS NOT NULL
    BEGIN
      COMMIT TRANSACTION;
      SELECT @dependencyBlock AS dependencyBlock;
      RETURN;
    END;`;
}

export function taskMutationTransaction(statement: string) {
  return `SET XACT_ABORT ON;
    BEGIN TRY
      BEGIN TRANSACTION;
      ${statement}
      COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
      IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
      THROW;
    END CATCH;`;
}

export function deleteTaskWithDependencies(task: string) {
  return taskMutationTransaction(`
    DECLARE @deletedCount INT = 0;
    IF EXISTS (SELECT 1 FROM dbo.Task t WITH (UPDLOCK, HOLDLOCK)
      WHERE t.id = ${task} AND ${taskAccessCondition('@actorId')})
    BEGIN
      IF EXISTS (SELECT 1 FROM dbo.Task WITH (UPDLOCK, HOLDLOCK) WHERE parentId = ${task})
        THROW 51022, N'Нельзя удалить задачу с подзадачами. Сначала удалите или переместите подзадачи.', 1;
      IF OBJECT_ID(N'dbo.TaskDependency', N'U') IS NOT NULL
        DELETE FROM dbo.TaskDependency WHERE predecessorId = ${task} OR successorId = ${task};
      DELETE FROM dbo.Task WHERE id = ${task};
      SET @deletedCount = @@ROWCOUNT;
    END;
    SELECT @deletedCount AS deletedCount;
  `);
}

export function taskDeletionError(error: unknown) {
  if (error instanceof Error && 'number' in error && error.number === 51022) return error.message;
}

export function dependencyError(error: unknown) {
  if (error instanceof Error && 'number' in error && error.number === 51021) return error.message;
}
