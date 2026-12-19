-- Apply manually. Existing name-based defaults are migrated once; runtime uses only this flag.
SET XACT_ABORT ON;
BEGIN TRY
 BEGIN TRANSACTION;
 IF COL_LENGTH('dbo.StatusTask','isHiddenByDefault') IS NOT NULL
  THROW 50001,'isHiddenByDefault already exists. Inspect migration state.',1;
 ALTER TABLE dbo.StatusTask ADD isHiddenByDefault bit NOT NULL
  CONSTRAINT DF_StatusTask_isHiddenByDefault DEFAULT 0 WITH VALUES;
 EXEC(N'UPDATE dbo.StatusTask SET isHiddenByDefault=1 WHERE status IN (N''На паузе'',N''Отменено'')');
 COMMIT;
END TRY
BEGIN CATCH
 IF XACT_STATE()<>0 ROLLBACK;
 THROW;
END CATCH;
