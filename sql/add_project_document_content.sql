IF COL_LENGTH('dbo.ProjectDocuments', 'fileContent') IS NULL
BEGIN
    ALTER TABLE dbo.ProjectDocuments ADD fileContent VARBINARY(MAX) NULL;
END;
