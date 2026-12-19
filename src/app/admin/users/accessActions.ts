'use server';

import { getCurrentUser } from '@/app/(auth)/actions/login';
import { query } from '@/db/connect';
import { revalidatePath } from 'next/cache';

type Company = { id: number; name: string; ownerName: string | null; owner: boolean; employee: boolean; allowed: boolean };
type Project = { id: number; companyId: number; name: string; allowed: boolean };
type Access = { companies: Company[]; projects: Project[] };

function validId(id: number) {
  return Number.isInteger(id) && id > 0 && id <= 2147483647;
}

export async function getAdminUserAccess(userId: number): Promise<{ access: Access } | { error: string }> {
  if ((await getCurrentUser())?.id !== 1) return { error: 'Доступ разрешён только администратору' };
  if (!validId(userId)) return { error: 'Некорректный пользователь' };
  try {
    const [user] = await query('SELECT id FROM dbo.[Users] WHERE id = @userId AND IsDeleted = 0', { userId });
    if (!user) return { error: 'Пользователь не найден' };

    const [companies, projects] = await Promise.all([
      query(`SELECT c.id, c.companyName AS name,
        COALESCE(NULLIF(TRIM(companyOwner.fullName), N''), NULLIF(TRIM(companyOwner.nicName), N''), NULLIF(TRIM(companyOwner.login), N'')) AS ownerName,
        CAST(CASE WHEN c.ownerId = @userId THEN 1 ELSE 0 END AS BIT) AS owner,
        CAST(CASE WHEN EXISTS (SELECT 1 FROM dbo.Employee e WHERE e.companyId = c.id AND e.userId = @userId)
          THEN 1 ELSE 0 END AS BIT) AS employee,
        CAST(CASE WHEN c.ownerId = @userId
          OR EXISTS (SELECT 1 FROM dbo.Employee e WHERE e.companyId = c.id AND e.userId = @userId)
          OR EXISTS (SELECT 1 FROM dbo.User_Company uc WHERE uc.companyId = c.id AND uc.userId = @userId)
          OR EXISTS (SELECT 1 FROM dbo.[Users] u WHERE u.id = @userId AND u.companyId = c.id)
          THEN 1 ELSE 0 END AS BIT) AS allowed
        FROM dbo.Company c
        LEFT JOIN dbo.[Users] companyOwner ON companyOwner.id = c.ownerId AND companyOwner.IsDeleted = 0
        ORDER BY c.companyName, c.id`, { userId }),
      query(`SELECT p.id, p.companyId, p.projectName AS name,
        CAST(CASE WHEN c.ownerId = @userId OR EXISTS (
          SELECT 1 FROM dbo.Project_Employee pe JOIN dbo.Employee e ON e.id = pe.employeeId
          WHERE pe.projectId = p.id AND e.companyId = c.id AND e.userId = @userId
        ) THEN 1 ELSE 0 END AS BIT) AS allowed
        FROM dbo.Project p JOIN dbo.Company c ON c.id = p.companyId ORDER BY p.projectName, p.id`, { userId }),
    ]);
    return { access: { companies, projects } };
  } catch (error) {
    console.error('Ошибка загрузки доступов пользователя:', error);
    return { error: 'Не удалось загрузить доступы' };
  }
}

export async function setAdminUserMembership(userId: number, kind: 'company' | 'project', id: number, allowed: boolean) {
  const actor = await getCurrentUser();
  if (actor?.id !== 1) return { error: 'Доступ разрешён только администратору' };
  if (!validId(userId) || !validId(id) || !['company', 'project'].includes(kind) || typeof allowed !== 'boolean') {
    return { error: 'Некорректные данные доступа' };
  }
  try {
    const [result] = await query(`SET XACT_ABORT ON;
      BEGIN TRY
        BEGIN TRANSACTION;
        DECLARE @companyId INT, @ownerId INT, @employeeId INT, @primaryCompanyId INT, @userName NVARCHAR(50);
        DECLARE @status VARCHAR(12) = 'saved';

        SELECT @primaryCompanyId = companyId,
          @userName = COALESCE(NULLIF(fullName, N''), NULLIF(nicName, N''), NULLIF(login, N''), CONCAT(N'Пользователь №', id))
        FROM dbo.[Users] WITH (UPDLOCK, HOLDLOCK) WHERE id = @userId AND IsDeleted = 0;
        IF @kind = 'company' SET @companyId = @id;
        ELSE SELECT @companyId = companyId FROM dbo.Project WITH (HOLDLOCK) WHERE id = @id;
        SELECT @ownerId = ownerId FROM dbo.Company WITH (HOLDLOCK) WHERE id = @companyId;

        -- Serialize with project role writers before checking all affected admin links.
        DECLARE @projectLock INT, @membershipLock INT;
        SELECT @projectLock=p.id FROM dbo.Project p WITH(UPDLOCK,HOLDLOCK)
          WHERE p.companyId=@companyId AND (@kind='company' OR p.id=@id);
        SELECT @membershipLock=pe.id FROM dbo.Project_Employee pe WITH(UPDLOCK,HOLDLOCK)
          JOIN dbo.Project p ON p.id=pe.projectId
          WHERE p.companyId=@companyId AND (@kind='company' OR p.id=@id);
        IF @allowed=0 AND @ownerId<>@actorId AND EXISTS (
          SELECT 1 FROM dbo.Project_Employee pe JOIN dbo.Project p ON p.id=pe.projectId
          JOIN dbo.Employee e WITH(HOLDLOCK) ON e.id=pe.employeeId
          WHERE p.companyId=@companyId AND e.companyId=@companyId AND e.userId=@userId
            AND pe.projectRole='admin' AND (@kind='company' OR p.id=@id)
        ) THROW 50003,N'Only company owner can remove project administrators',1;

        IF @userName IS NULL OR NOT EXISTS (SELECT 1 FROM dbo.Company WITH (HOLDLOCK) WHERE id = @companyId)
          SET @status = 'missing';
        ELSE IF @ownerId = @userId
          SET @status = 'owner';
        ELSE
        BEGIN
          SELECT @employeeId = MIN(id) FROM dbo.Employee WITH (UPDLOCK, HOLDLOCK)
            WHERE companyId = @companyId AND userId = @userId;

          IF @allowed = 1
          BEGIN
            IF @kind = 'project' AND @employeeId IS NULL AND ISNULL(@primaryCompanyId, 0) <> @companyId
              AND NOT EXISTS (SELECT 1 FROM dbo.User_Company WITH (HOLDLOCK)
                WHERE companyId = @companyId AND userId = @userId)
              SET @status = 'company';
            ELSE
            BEGIN
              IF @employeeId IS NULL
              BEGIN
                INSERT INTO dbo.Employee (Name, userId, companyId, dtc)
                VALUES (@userName, @userId, @companyId, GETDATE());
                SET @employeeId = CONVERT(INT, SCOPE_IDENTITY());
              END;
              IF @kind = 'project' AND NOT EXISTS (
                SELECT 1 FROM dbo.Project_Employee pe WITH (UPDLOCK, HOLDLOCK)
                  JOIN dbo.Employee e ON e.id = pe.employeeId
                WHERE pe.projectId = @id AND e.companyId = @companyId AND e.userId = @userId
              )
                INSERT INTO dbo.Project_Employee (projectId, employeeId, dtc) VALUES (@id, @employeeId, GETDATE());
            END;
          END;
          ELSE
          BEGIN
            DELETE pe FROM dbo.Project_Employee pe
              JOIN dbo.Project p ON p.id = pe.projectId
              JOIN dbo.Employee e ON e.id = pe.employeeId
            WHERE p.companyId = @companyId AND e.companyId = @companyId AND e.userId = @userId
              AND (@kind = 'company' OR pe.projectId = @id);
            IF @kind = 'company'
            BEGIN
              DELETE FROM dbo.User_Company WHERE userId = @userId AND companyId = @companyId;
              UPDATE dbo.Employee SET userId = NULL WHERE userId = @userId AND companyId = @companyId;
              SET @employeeId = NULL;
              UPDATE dbo.[Users] SET companyId = NULL WHERE id = @userId AND companyId = @companyId;
            END;
          END;
        END;

        COMMIT TRANSACTION;
        SELECT @status AS status, CAST(CASE WHEN @employeeId IS NULL THEN 0 ELSE 1 END AS BIT) AS employee;
      END TRY
      BEGIN CATCH
        IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
        THROW;
      END CATCH;`, { userId, kind, id, allowed, actorId: actor.id });
    if (result?.status === 'owner') return { error: 'Владелец получает доступ ко всем проектам компании' };
    if (result?.status === 'company') return { error: 'Сначала откройте доступ к компании' };
    if (result?.status !== 'saved') return { error: 'Пользователь, компания или проект недоступны' };

    revalidatePath('/admin/users');
    revalidatePath(`/admin/users/${userId}`);
    return { success: true, employee: Boolean(result.employee) };
  } catch (error) {
    console.error('Ошибка изменения доступов пользователя:', error);
    return { error: 'Не удалось изменить доступ' };
  }
}
