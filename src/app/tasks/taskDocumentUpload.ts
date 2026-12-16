import { projectAccessCondition } from './views/project/projectAccess';

export const taskDocumentAccess = `
  SELECT 1 FROM Task t JOIN Project p ON p.id = t.projectId
  WHERE t.id = @taskId AND ${projectAccessCondition('@userId')}
`;

export const saveTaskDocumentChunk = `
  SET XACT_ABORT ON;
  IF @chunkIndex = 0 DELETE FROM dbo.TaskDocumentUpload WHERE expiresAt <= SYSUTCDATETIME();
  BEGIN TRANSACTION;

  DECLARE @nextChunk INT, @state NVARCHAR(12) = N'rejected';
  DECLARE @now DATETIME2 = SYSUTCDATETIME();

  IF EXISTS (${taskDocumentAccess})
  BEGIN
    SELECT @nextChunk = nextChunk
    FROM dbo.TaskDocumentUpload WITH (UPDLOCK, HOLDLOCK)
    WHERE taskId = @taskId AND uploadedBy = @userId AND uploadId = @uploadId;

    IF EXISTS (SELECT 1 FROM dbo.TaskDocuments
      WHERE taskId = @taskId AND uploadedBy = @userId AND filePath = @filePath)
      SET @state = N'alreadySaved';
    ELSE
    BEGIN
      IF @nextChunk IS NULL AND @chunkIndex = 0
      BEGIN
        INSERT INTO dbo.TaskDocumentUpload
          (taskId, uploadedBy, uploadId, originalName, mimeType, totalChunks, expiresAt)
        VALUES (@taskId, @userId, @uploadId, @originalName, @mimeType, @totalChunks, DATEADD(HOUR, 1, @now));
        SET @nextChunk = 0;
      END;

      IF @chunkIndex < @nextChunk
        SET @state = N'pending';
      ELSE IF @chunkIndex = @nextChunk
      BEGIN
        UPDATE dbo.TaskDocumentUpload
        SET fileContent.WRITE(@fileContent, NULL, 0), nextChunk = nextChunk + 1, expiresAt = DATEADD(HOUR, 1, @now)
        WHERE taskId = @taskId AND uploadedBy = @userId AND uploadId = @uploadId
          AND totalChunks = @totalChunks AND originalName = @originalName
          AND expiresAt > @now AND DATALENGTH(fileContent) + DATALENGTH(@fileContent) <= @maxSize;

        IF @@ROWCOUNT = 1
        BEGIN
          SET @state = N'pending';
          IF @chunkIndex + 1 = @totalChunks
          BEGIN
            INSERT INTO dbo.TaskDocuments (taskId, fileName, originalName, filePath, fileSize, mimeType, uploadedBy, fileContent)
            SELECT taskId, originalName, originalName, @filePath, DATALENGTH(fileContent), mimeType, uploadedBy, fileContent
            FROM dbo.TaskDocumentUpload WHERE taskId = @taskId AND uploadedBy = @userId AND uploadId = @uploadId;

            DELETE FROM dbo.TaskDocumentUpload WHERE taskId = @taskId AND uploadedBy = @userId AND uploadId = @uploadId;
            SET @state = N'saved';
          END;
        END;
      END;
    END;
  END;

  COMMIT TRANSACTION;
  SELECT @state AS state;
`;
