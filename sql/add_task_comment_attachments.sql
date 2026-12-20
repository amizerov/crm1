IF COL_LENGTH('dbo.TaskDocuments', 'taskActionId') IS NULL
BEGIN
    ALTER TABLE dbo.TaskDocuments ADD taskActionId INT NULL;
END;
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE object_id = OBJECT_ID(N'dbo.TaskDocuments') AND name = N'IX_TaskDocuments_TaskActionId'
)
BEGIN
    CREATE INDEX IX_TaskDocuments_TaskActionId ON dbo.TaskDocuments (taskActionId, taskId, id)
        INCLUDE (originalName) WHERE taskActionId IS NOT NULL;
END;
