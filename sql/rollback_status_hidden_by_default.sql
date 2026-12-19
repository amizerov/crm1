-- Removes visibility preferences. Use only after exporting flags if needed.
SET XACT_ABORT ON;
BEGIN TRY
 BEGIN TRANSACTION;
 ALTER TABLE dbo.StatusTask DROP CONSTRAINT DF_StatusTask_isHiddenByDefault;
 ALTER TABLE dbo.StatusTask DROP COLUMN isHiddenByDefault;
 COMMIT;
END TRY
BEGIN CATCH
 IF XACT_STATE()<>0 ROLLBACK;
 THROW;
END CATCH;
