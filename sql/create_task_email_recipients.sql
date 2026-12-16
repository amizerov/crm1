IF OBJECT_ID(N'dbo.TaskEmailRecipient', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.TaskEmailRecipient (
        taskId INT NOT NULL,
        userId INT NOT NULL,
        CONSTRAINT PK_TaskEmailRecipient PRIMARY KEY (taskId, userId),
        CONSTRAINT FK_TaskEmailRecipient_Task FOREIGN KEY (taskId)
            REFERENCES dbo.Task(id) ON DELETE CASCADE,
        CONSTRAINT FK_TaskEmailRecipient_User FOREIGN KEY (userId)
            REFERENCES dbo.[Users](id) ON DELETE CASCADE
    );

    CREATE INDEX IX_TaskEmailRecipient_User ON dbo.TaskEmailRecipient(userId);
END;
