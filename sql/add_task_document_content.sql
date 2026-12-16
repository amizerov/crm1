IF COL_LENGTH('dbo.TaskDocuments', 'fileContent') IS NULL
BEGIN
    ALTER TABLE dbo.TaskDocuments ADD fileContent VARBINARY(MAX) NULL;
END;

IF OBJECT_ID(N'dbo.TaskDocumentUpload', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.TaskDocumentUpload (
        taskId INT NOT NULL,
        uploadedBy INT NOT NULL,
        uploadId NVARCHAR(80) NOT NULL,
        originalName NVARCHAR(255) NOT NULL,
        mimeType NVARCHAR(100) NOT NULL,
        totalChunks INT NOT NULL,
        nextChunk INT NOT NULL DEFAULT 0,
        fileContent VARBINARY(MAX) NOT NULL DEFAULT 0x,
        expiresAt DATETIME2 NOT NULL,
        CONSTRAINT PK_TaskDocumentUpload PRIMARY KEY (taskId, uploadedBy, uploadId),
        CONSTRAINT FK_TaskDocumentUpload_Task FOREIGN KEY (taskId) REFERENCES dbo.Task(id) ON DELETE CASCADE
    );

    CREATE INDEX IX_TaskDocumentUpload_Expiry ON dbo.TaskDocumentUpload (expiresAt);
END;
