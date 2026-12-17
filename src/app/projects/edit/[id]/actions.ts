'use server';
import { requireApprovedUser } from '@/lib/requireApprovedUser';

import { redirect } from 'next/navigation';
import { query } from '@/db/connect';
import { getCurrentUser } from '@/app/(auth)/actions/login';

export interface ProjectAccessEmployee {
  id: number;
  name: string;
  displayName: string;
  hasAccess: boolean;
}

function getRows(result: any) {
  return result?.recordset || result || [];
}

export async function deleteProject(id: number): Promise<{ success: boolean; error?: string }> {
  await requireApprovedUser();
  try {
    const currentUser = await getCurrentUser();
    
    if (!currentUser) {
      return { success: false, error: 'Пользователь не авторизован' };
    }

    // Проверяем, есть ли задачи в этом проекте
    const tasksResult = await query(`
      SELECT COUNT(*) as taskCount
      FROM Task
      WHERE projectId = @projectId
    `, {
      projectId: id
    });

    const taskCount = (tasksResult as any)[0]?.taskCount || 0;

    if (taskCount > 0) {
      return { 
        success: false, 
        error: `Невозможно удалить проект. В проекте есть задачи (${taskCount} шт.). Сначала удалите все задачи проекта.` 
      };
    }

    // Удаляем проект только если пользователь его создал
    await query(`
      delete StatusTask where projectId = @id;
      
      DELETE FROM Project
      WHERE id = @id
        AND userId = @userId
    `, {
      id,
      userId: currentUser.id
    });

    return { success: true };

  } catch (error) {
    console.error('Ошибка при удалении проекта:', error);
    return { success: false, error: 'Ошибка при удалении проекта' };
  }
}

export async function getProjectAccessEmployees(projectId: number): Promise<ProjectAccessEmployee[]> {
  await requireApprovedUser();
  try {
    const currentUser = await getCurrentUser();

    if (!currentUser) {
      return [];
    }

    const result = await query(`
      SELECT
        e.id,
        e.Name as name,
        CASE
          WHEN e.userId IS NOT NULL THEN e.Name + ' (' + COALESCE(u.nicName, u.fullName, u.login, 'Пользователь') + ')'
          ELSE e.Name
        END as displayName,
        CASE WHEN pe.id IS NULL THEN CAST(0 AS bit) ELSE CAST(1 AS bit) END as hasAccess
      FROM Project p
      JOIN Company c ON c.id = p.companyId AND c.ownerId = @userId
      INNER JOIN Employee e ON e.companyId = p.companyId
      LEFT JOIN [Users] u ON e.userId = u.id
      LEFT JOIN Project_Employee pe ON pe.projectId = p.id AND pe.employeeId = e.id
      WHERE p.id = @projectId AND ISNULL(u.IsDeleted, 0) = 0
      ORDER BY e.Name
    `, {
      projectId,
      userId: currentUser.id,
    });

    return getRows(result).map((employee: any) => ({
      id: employee.id,
      name: employee.name,
      displayName: employee.displayName || employee.name,
      hasAccess: Boolean(employee.hasAccess),
    }));
  } catch (error) {
    console.error('Ошибка при получении доступов проекта:', error);
    return [];
  }
}

export async function updateProjectAccess(
  projectId: number,
  employeeIds: number[]
): Promise<{ success: boolean; error?: string }> {
  await requireApprovedUser();
  try {
    const currentUser = await getCurrentUser();

    if (!currentUser) {
      return { success: false, error: 'Пользователь не авторизован' };
    }

    const [result] = await query(`
      SET XACT_ABORT ON;
      BEGIN TRY
        BEGIN TRANSACTION;
        DECLARE @companyId INT;
        SELECT @companyId = p.companyId
        FROM Project p WITH (UPDLOCK, HOLDLOCK)
        JOIN Company c WITH (HOLDLOCK) ON c.id = p.companyId AND c.ownerId = @userId
        WHERE p.id = @projectId;

        IF @companyId IS NOT NULL
        BEGIN
          DELETE pe FROM Project_Employee pe
          WHERE pe.projectId = @projectId AND NOT EXISTS (
            SELECT 1 FROM Employee e JOIN dbo.[Users] u ON u.id = e.userId
            WHERE e.id = pe.employeeId AND u.IsDeleted = 1
          );
          INSERT INTO Project_Employee (projectId, employeeId, dtc)
          SELECT @projectId, e.id, GETDATE()
          FROM Employee e LEFT JOIN dbo.[Users] u ON u.id = e.userId
          WHERE e.companyId = @companyId AND ISNULL(u.IsDeleted, 0) = 0
            AND EXISTS (SELECT 1 FROM OPENJSON(@employeeIds) ids WHERE TRY_CONVERT(INT, ids.value) = e.id);
        END;

        COMMIT TRANSACTION;
        SELECT CAST(CASE WHEN @companyId IS NOT NULL THEN 1 ELSE 0 END AS BIT) AS success;
      END TRY
      BEGIN CATCH
        IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
        THROW;
      END CATCH;
    `, { projectId, userId: currentUser.id, employeeIds: JSON.stringify(employeeIds) });

    return result?.success
      ? { success: true }
      : { success: false, error: 'Управлять доступом к проекту может только владелец компании' };
  } catch (error) {
    console.error('Ошибка при обновлении доступов проекта:', error);
    return { success: false, error: 'Не удалось обновить доступы проекта' };
  }
}
