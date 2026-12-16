IF OBJECT_ID(N'dbo.ProjectChatPresence', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.ProjectChatPresence (
        projectId INT NOT NULL,
        connectionId UNIQUEIDENTIFIER NOT NULL,
        userId INT NOT NULL,
        expiresAt DATETIME2 NOT NULL,
        CONSTRAINT PK_ProjectChatPresence PRIMARY KEY (projectId, connectionId),
        CONSTRAINT FK_ProjectChatPresence_Project FOREIGN KEY (projectId) REFERENCES dbo.Project(id) ON DELETE CASCADE
    );

    CREATE INDEX IX_ProjectChatPresence_Expiry
        ON dbo.ProjectChatPresence (projectId, expiresAt) INCLUDE (userId);
END;
