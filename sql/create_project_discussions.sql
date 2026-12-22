SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF OBJECT_ID(N'dbo.ProjectDiscussion', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.ProjectDiscussion (
        id INT IDENTITY PRIMARY KEY,
        projectId INT NOT NULL,
        title NVARCHAR(160) NOT NULL,
        createdBy INT NOT NULL,
        createdAt DATETIME NOT NULL CONSTRAINT DF_ProjectDiscussion_createdAt DEFAULT GETDATE(),
        CONSTRAINT UQ_ProjectDiscussion_ProjectId_Id UNIQUE (projectId, id),
        CONSTRAINT FK_ProjectDiscussion_Project FOREIGN KEY (projectId) REFERENCES dbo.Project(id) ON DELETE CASCADE
    );
END;

IF COL_LENGTH(N'dbo.ProjectActions', N'discussionId') IS NULL
    ALTER TABLE dbo.ProjectActions ADD discussionId INT NULL;

IF OBJECT_ID(N'dbo.FK_ProjectActions_Discussion', N'F') IS NULL
    EXEC (N'ALTER TABLE dbo.ProjectActions ADD CONSTRAINT FK_ProjectActions_Discussion
        FOREIGN KEY (project_id, discussionId) REFERENCES dbo.ProjectDiscussion(projectId, id)');

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.ProjectActions') AND name = N'IX_ProjectActions_Discussion')
    EXEC (N'CREATE INDEX IX_ProjectActions_Discussion ON dbo.ProjectActions(project_id, discussionId, dtc, id)');

IF OBJECT_ID(N'dbo.ProjectDiscussionTask', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.ProjectDiscussionTask (
        taskId INT NOT NULL PRIMARY KEY,
        discussionId INT NOT NULL,
        CONSTRAINT FK_ProjectDiscussionTask_Task FOREIGN KEY (taskId) REFERENCES dbo.Task(id) ON DELETE CASCADE,
        CONSTRAINT FK_ProjectDiscussionTask_Discussion FOREIGN KEY (discussionId) REFERENCES dbo.ProjectDiscussion(id)
    );
    CREATE INDEX IX_ProjectDiscussionTask_Discussion ON dbo.ProjectDiscussionTask(discussionId);
END;

COMMIT TRANSACTION;
