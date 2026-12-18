IF OBJECT_ID(N'dbo.TaskDependency', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.TaskDependency (
    predecessorId INT NOT NULL,
    successorId INT NOT NULL,
    dependencyType CHAR(2) NOT NULL,
    CONSTRAINT PK_TaskDependency PRIMARY KEY (successorId, predecessorId),
    CONSTRAINT CK_TaskDependency_Type CHECK (dependencyType IN ('SS', 'FS')),
    CONSTRAINT CK_TaskDependency_Distinct CHECK (predecessorId <> successorId),
    CONSTRAINT FK_TaskDependency_Predecessor FOREIGN KEY (predecessorId) REFERENCES dbo.Task(id),
    CONSTRAINT FK_TaskDependency_Successor FOREIGN KEY (successorId) REFERENCES dbo.Task(id)
  );
  CREATE INDEX IX_TaskDependency_Predecessor ON dbo.TaskDependency (predecessorId, successorId);
END;
GO

CREATE OR ALTER FUNCTION dbo.TaskDependencyPhase(@statusId INT)
RETURNS TABLE
AS RETURN
  SELECT CASE
    WHEN names.statusName IN (N'done', N'completed', N'готово', N'выполнено', N'завершено')
      OR names.statusEnglish IN (N'done', N'completed', N'finished') THEN 2
    WHEN names.statusName IN (N'in progress', N'в работе', N'тестирование', N'на проверке', N'code review', N'testing / qa')
      OR names.statusEnglish IN (N'in progress', N'inprogress', N'working', N'code review', N'testing', N'qa', N'in review') THEN 1
    WHEN firstWork.stepOrder IS NOT NULL AND s.stepOrder >= firstWork.stepOrder
      AND names.statusName NOT IN (N'пауза', N'на паузе', N'приостановлено', N'отменено', N'cancelled', N'canceled', N'paused')
      AND names.statusEnglish NOT IN (N'cancelled', N'canceled', N'paused', N'on hold') THEN 1
    ELSE 0 END AS phase
  FROM dbo.StatusTask s
  CROSS APPLY (VALUES (LOWER(TRIM(COALESCE(s.status, N''))),
    LOWER(TRIM(REPLACE(COALESCE(s.statusEng, N''), N'_', N' '))))) names(statusName, statusEnglish)
  OUTER APPLY (
    SELECT MIN(stepOrder) AS stepOrder FROM dbo.StatusTask
    WHERE projectId = s.projectId AND (
      LOWER(TRIM(status)) IN (N'в работе', N'in progress')
      OR LOWER(TRIM(REPLACE(statusEng, N'_', N' '))) IN (N'in progress', N'inprogress', N'working')
    )
  ) firstWork
  WHERE s.id = @statusId;
GO

CREATE OR ALTER PROCEDURE dbo.GetTaskDependencyBlock
  @taskId INT,
  @statusId INT,
  @targetProjectId INT = NULL,
  @checkProject BIT = 0,
  @blockMessage NVARCHAR(2048) OUTPUT
AS
BEGIN
  SET NOCOUNT ON;
  SET @blockMessage = NULL;
  DECLARE @oldStatus INT, @projectId INT, @missing NVARCHAR(MAX);
  SELECT @oldStatus = statusId, @projectId = projectId FROM dbo.Task WITH (UPDLOCK, HOLDLOCK) WHERE id = @taskId;

  IF @checkProject = 1 AND ISNULL(@targetProjectId, 0) <> ISNULL(@projectId, 0)
    AND EXISTS (SELECT 1 FROM dbo.TaskDependency WITH (UPDLOCK, HOLDLOCK) WHERE successorId = @taskId OR predecessorId = @taskId)
  BEGIN
    SET @blockMessage = N'Перед переносом задачи в другой проект удалите её связи.';
    RETURN;
  END;

  IF @projectId IS NULL OR @statusId IS NULL OR @oldStatus = @statusId RETURN;
  IF NOT EXISTS (SELECT 1 FROM dbo.TaskDependency WITH (UPDLOCK, HOLDLOCK) WHERE successorId = @taskId) RETURN;
  IF NOT EXISTS (SELECT 1 FROM dbo.StatusTask WHERE id = @statusId AND projectId = @projectId)
  BEGIN
    SET @blockMessage = N'Выбранный статус не относится к проекту связанной задачи.';
    RETURN;
  END;
  IF COALESCE((SELECT phase FROM dbo.TaskDependencyPhase(@statusId)), 0) = 0 RETURN;

  SELECT @missing = STRING_AGG(CONVERT(NVARCHAR(MAX), CONCAT(
    CASE d.dependencyType WHEN 'SS' THEN N'начать #' ELSE N'завершить #' END, d.predecessorId
  )), N', ') WITHIN GROUP (ORDER BY d.predecessorId)
  FROM dbo.TaskDependency d
  JOIN dbo.Task t WITH (HOLDLOCK) ON t.id = d.predecessorId
  OUTER APPLY dbo.TaskDependencyPhase(t.statusId) p
  WHERE d.successorId = @taskId AND COALESCE(p.phase, 0) < CASE d.dependencyType WHEN 'SS' THEN 1 ELSE 2 END;

  IF @missing IS NOT NULL
    SET @blockMessage = LEFT(CONCAT(N'Задачу нельзя перевести в этот статус. Сначала нужно ', @missing, N'.'), 2048);
END;
GO

-- Older application versions still use this entry point until they are redeployed.
CREATE OR ALTER PROCEDURE dbo.CheckTaskDependencyTransition
  @taskId INT,
  @statusId INT,
  @targetProjectId INT = NULL,
  @checkProject BIT = 0
AS
BEGIN
  SET NOCOUNT ON;
  DECLARE @message NVARCHAR(2048);
  EXEC dbo.GetTaskDependencyBlock @taskId, @statusId, @targetProjectId, @checkProject, @message OUTPUT;
  IF @message IS NOT NULL THROW 51021, @message, 1;
END;
GO
