export type UserDeletionImpact = {
  signature: string;
  companies: { id: number; name: string | null }[];
  projects: {
    id: number;
    name: string | null;
    companyName: string | null;
    creator: boolean;
    owner: boolean;
    otherAccess: boolean;
  }[];
};

export const inspectUserDeletion = `
  SET XACT_ABORT ON;
  BEGIN TRY
    BEGIN TRANSACTION;

    DECLARE @found BIT = 0, @deleted BIT = 0;
    DECLARE @companies NVARCHAR(MAX) = N'[]', @projects NVARCHAR(MAX) = N'[]', @signature VARCHAR(64);

    IF EXISTS (SELECT 1 FROM dbo.[Users] WITH (UPDLOCK, HOLDLOCK)
      WHERE id = @userId AND id <> 1 AND IsDeleted = 0)
    BEGIN
      SET @found = 1;
      SET @companies = (SELECT id, companyName AS name
        FROM dbo.Company WITH (HOLDLOCK) WHERE ownerId = @userId
        ORDER BY id FOR JSON PATH, INCLUDE_NULL_VALUES);

      SET @projects = (
        SELECT p.id, p.projectName AS name, c.companyName,
          CAST(CASE WHEN p.userId = @userId THEN 1 ELSE 0 END AS BIT) AS creator,
          CAST(CASE WHEN c.ownerId = @userId THEN 1 ELSE 0 END AS BIT) AS owner,
          remaining.otherAccess
        FROM dbo.Project p WITH (HOLDLOCK)
        LEFT JOIN dbo.Company c WITH (HOLDLOCK) ON c.id = p.companyId
        CROSS APPLY (SELECT CAST(CASE WHEN EXISTS (
          SELECT 1 FROM dbo.[Users] u WITH (HOLDLOCK)
          WHERE u.id <> @userId AND u.IsDeleted = 0
            AND (u.id = 1 OR (u.isAprooved = 1 AND ISNULL(u.isVerified, 1) = 1))
            AND (u.id = c.ownerId OR EXISTS (
              SELECT 1 FROM dbo.Project_Employee pe WITH (HOLDLOCK)
              JOIN dbo.Employee e WITH (HOLDLOCK) ON e.id = pe.employeeId
              WHERE pe.projectId = p.id AND e.companyId = p.companyId AND e.userId = u.id
            ))
        ) THEN 1 ELSE 0 END AS BIT) AS otherAccess) remaining
        WHERE p.userId = @userId OR c.ownerId = @userId OR (
          remaining.otherAccess = 0 AND EXISTS (
            SELECT 1 FROM dbo.Project_Employee pe WITH (HOLDLOCK)
            JOIN dbo.Employee e WITH (HOLDLOCK) ON e.id = pe.employeeId
            WHERE pe.projectId = p.id AND e.companyId = p.companyId AND e.userId = @userId
          ))
        ORDER BY p.id FOR JSON PATH, INCLUDE_NULL_VALUES
      );

      SET @signature = CONVERT(VARCHAR(64), HASHBYTES('SHA2_256',
        CONCAT(@userId, N':', @companies, N':', @projects)), 2);

      IF @expectedSignature = @signature
      BEGIN
        UPDATE dbo.[Users] SET IsDeleted = 1 WHERE id = @userId AND IsDeleted = 0;
        SET @deleted = CASE WHEN @@ROWCOUNT = 1 THEN 1 ELSE 0 END;
      END;
    END;

    COMMIT TRANSACTION;
    SELECT @found AS found, @deleted AS deleted, @signature AS signature,
      @companies AS companies, @projects AS projects;
  END TRY
  BEGIN CATCH
    IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
    THROW;
  END CATCH;
`;
