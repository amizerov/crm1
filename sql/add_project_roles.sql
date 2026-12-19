-- Run manually after inspect-project-permissions.cjs. No data is removed.
SET XACT_ABORT ON;
BEGIN TRY
 BEGIN TRANSACTION;
 IF EXISTS (SELECT 1 FROM dbo.Project_Employee WITH (UPDLOCK,HOLDLOCK) GROUP BY projectId,employeeId HAVING COUNT(*)>1)
  THROW 50001, 'Duplicate project memberships. Resolve before migration.', 1;
 IF EXISTS (SELECT 1 FROM dbo.Project_Employee pe LEFT JOIN dbo.Project p ON p.id=pe.projectId LEFT JOIN dbo.Employee e ON e.id=pe.employeeId WHERE p.id IS NULL OR e.id IS NULL OR e.companyId IS NULL OR p.companyId IS NULL OR e.companyId<>p.companyId)
  THROW 50002, 'Invalid project memberships. Resolve before migration.', 1;
 IF COL_LENGTH('dbo.Project_Employee','projectRole') IS NOT NULL
  THROW 50003, 'Role column already exists. Inspect migration state.', 1;
 ALTER TABLE dbo.Project_Employee ADD projectRole varchar(20) NOT NULL CONSTRAINT DF_ProjectEmployee_projectRole DEFAULT 'member' WITH VALUES;
 EXEC('ALTER TABLE dbo.Project_Employee ADD CONSTRAINT CK_ProjectEmployee_projectRole CHECK (projectRole IN (''member'',''admin''))');
 IF NOT EXISTS(SELECT 1 FROM sys.key_constraints WHERE parent_object_id=OBJECT_ID('dbo.Project_Employee') AND name='UQ_ProjectEmployee_Project_Employee')
 CREATE UNIQUE INDEX UX_ProjectEmployee_project_employee ON dbo.Project_Employee(projectId,employeeId);
 COMMIT;
END TRY
BEGIN CATCH
 IF XACT_STATE()<>0 ROLLBACK;
 THROW;
END CATCH;
