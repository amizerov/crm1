IF COL_LENGTH(N'dbo.Users', N'IsDeleted') IS NULL
BEGIN
    ALTER TABLE dbo.Users ADD IsDeleted BIT NOT NULL
        CONSTRAINT DF_Users_IsDeleted DEFAULT (0);
END;
