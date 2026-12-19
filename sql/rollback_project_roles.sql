-- Deploy previous application version together with rollback.
-- Export project role assignments first: rollback intentionally discards project roles.
SET XACT_ABORT ON;
BEGIN TRY
 BEGIN TRANSACTION;
 IF EXISTS(SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID('dbo.Project_Employee') AND name='UX_ProjectEmployee_project_employee')
 DROP INDEX UX_ProjectEmployee_project_employee ON dbo.Project_Employee;
 ALTER TABLE dbo.Project_Employee DROP CONSTRAINT CK_ProjectEmployee_projectRole;
 ALTER TABLE dbo.Project_Employee DROP CONSTRAINT DF_ProjectEmployee_projectRole;
 ALTER TABLE dbo.Project_Employee DROP COLUMN projectRole;
 COMMIT;
END TRY
BEGIN CATCH
 IF XACT_STATE()<>0 ROLLBACK;
 THROW;
END CATCH;
