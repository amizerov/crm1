'use server';
import { query } from '@/db/connect';
import { requireApprovedUser } from '@/lib/requireApprovedUser';
import { projectPermissionCondition, requireProjectPermission } from '@/lib/projectPermissions';
import { revalidatePath } from 'next/cache';
export interface ProjectAccessEmployee {
    id: number;
    name: string;
    displayName: string;
    hasAccess: boolean;
    projectRole: 'member' | 'admin';
    isOwner: boolean;
}
export async function deleteProject(id: number): Promise<{
    success: boolean;
    error?: string;
}> {
    const userId = await requireApprovedUser();
    try {
        await query(`SET XACT_ABORT ON; BEGIN TRY BEGIN TRANSACTION;
   IF NOT EXISTS(SELECT 1 FROM Project p WITH(UPDLOCK,HOLDLOCK) WHERE p.id=@id AND ${projectPermissionCondition('delete')})
    THROW 50001,N'Удалять проект может только владелец компании',1;
   IF EXISTS(SELECT 1 FROM Task WITH(UPDLOCK,HOLDLOCK) WHERE projectId=@id)
    THROW 50002,N'Нельзя удалить проект с задачами',1;
   DELETE FROM Project_Employee WHERE projectId=@id;
   DELETE FROM StatusTask WHERE projectId=@id;
   DELETE FROM TaskTypes WHERE projectId=@id;
   IF OBJECT_ID(N'dbo.ProjectDiscussionTask', N'U') IS NOT NULL
     EXEC sp_executesql N'DELETE link FROM dbo.ProjectDiscussionTask link
       JOIN dbo.ProjectDiscussion discussion ON discussion.id = link.discussionId WHERE discussion.projectId = @projectId',
       N'@projectId INT', @projectId = @id;
   DELETE FROM Project WHERE id=@id;
   COMMIT; END TRY BEGIN CATCH IF XACT_STATE()<>0 ROLLBACK; THROW; END CATCH;`, { id, userId });
        revalidatePath('/projects');
        return { success: true };
    }
    catch {
        return { success: false, error: 'Не удалось удалить проект: проверьте права и связанные данные' };
    }
}
export async function getProjectAccessEmployees(projectId: number): Promise<ProjectAccessEmployee[]> {
    await requireProjectPermission(projectId, 'members');
    const rows = await query(`SELECT e.id,e.Name AS name,e.Name AS displayName,
  CAST(CASE WHEN pe.id IS NULL THEN 0 ELSE 1 END AS bit) AS hasAccess,
  COALESCE(pe.projectRole,'member') AS projectRole,
  CAST(CASE WHEN e.userId=c.ownerId THEN 1 ELSE 0 END AS bit) AS isOwner
  FROM Project p JOIN Company c ON c.id=p.companyId JOIN Employee e ON e.companyId=p.companyId
  LEFT JOIN Users u ON u.id=e.userId
  LEFT JOIN Project_Employee pe ON pe.projectId=p.id AND pe.employeeId=e.id
  WHERE p.id=@projectId AND ISNULL(u.IsDeleted,0)=0 ORDER BY e.Name`, { projectId });
    return rows.map(r => ({ ...r, hasAccess: Boolean(r.hasAccess), isOwner: Boolean(r.isOwner) }));
}
export async function updateProjectAccess(projectId: number, members: {
    employeeId: number;
    projectRole: 'member' | 'admin';
}[]): Promise<{
    success: boolean;
    error?: string;
}> {
    const userId = await requireApprovedUser();
    if (!Number.isInteger(projectId) || projectId < 1 || projectId > 2147483647 || !Array.isArray(members) || members.some(m => !m || typeof m !== 'object' || !Number.isInteger(m.employeeId) || m.employeeId < 1 || m.employeeId > 2147483647 || !['member', 'admin'].includes(m.projectRole)) || new Set(members.map(m => m.employeeId)).size !== members.length)
        return { success: false, error: 'Некорректный состав участников' };
    try {
        await query(`SET XACT_ABORT ON; BEGIN TRY BEGIN TRANSACTION;
 DECLARE @companyId int,@ownerId int;
 SELECT @companyId=p.companyId FROM Project p WITH(UPDLOCK,HOLDLOCK) WHERE p.id=@projectId;
 SELECT @ownerId=ownerId FROM Company WITH(HOLDLOCK) WHERE id=@companyId;
 IF NOT EXISTS(SELECT 1 FROM Project p WHERE p.id=@projectId AND ${projectPermissionCondition('members')})
  THROW 50001,N'Недостаточно прав',1;
 DECLARE @members TABLE(employeeId int PRIMARY KEY,projectRole varchar(20));
 INSERT INTO @members SELECT employeeId,projectRole FROM OPENJSON(@membersJson) WITH(employeeId int,projectRole varchar(20));
 IF EXISTS(SELECT 1 FROM @members m LEFT JOIN Employee e ON e.id=m.employeeId LEFT JOIN Users u ON u.id=e.userId
  WHERE e.id IS NULL OR e.companyId<>@companyId OR e.companyId IS NULL OR ISNULL(u.IsDeleted,0)=1)
  THROW 50002,N'Выберите сотрудников компании проекта',1;
 -- Lock all memberships before checking or changing roles.
 DECLARE @count int; SELECT @count=COUNT(*) FROM Project_Employee WITH(UPDLOCK,HOLDLOCK) WHERE projectId=@projectId;
 IF @ownerId<>@userId AND (
  EXISTS(SELECT 1 FROM Project_Employee pe WHERE pe.projectId=@projectId AND pe.projectRole='admin'
   AND NOT EXISTS(SELECT 1 FROM Employee e JOIN Users u ON u.id=e.userId WHERE e.id=pe.employeeId AND u.IsDeleted=1)
   AND NOT EXISTS(SELECT 1 FROM @members m WHERE m.employeeId=pe.employeeId AND m.projectRole='admin'))
  OR EXISTS(SELECT 1 FROM @members m WHERE m.projectRole='admin' AND NOT EXISTS(
   SELECT 1 FROM Project_Employee pe WHERE pe.projectId=@projectId AND pe.employeeId=m.employeeId AND pe.projectRole='admin')))
  THROW 50003,N'Менять администраторов может только владелец',1;
 DELETE pe FROM Project_Employee pe JOIN Employee e ON e.id=pe.employeeId LEFT JOIN Users u ON u.id=e.userId
  WHERE pe.projectId=@projectId AND ISNULL(u.IsDeleted,0)=0 AND NOT EXISTS(SELECT 1 FROM @members m WHERE m.employeeId=pe.employeeId);
 UPDATE pe SET projectRole=m.projectRole FROM Project_Employee pe JOIN @members m ON m.employeeId=pe.employeeId WHERE pe.projectId=@projectId;
 INSERT INTO Project_Employee(projectId,employeeId,projectRole,dtc)
 SELECT @projectId,m.employeeId,m.projectRole,GETDATE() FROM @members m WHERE NOT EXISTS(
  SELECT 1 FROM Project_Employee pe WHERE pe.projectId=@projectId AND pe.employeeId=m.employeeId);
 COMMIT; END TRY BEGIN CATCH IF XACT_STATE()<>0 ROLLBACK; THROW; END CATCH;`, { projectId, userId, membersJson: JSON.stringify(members) });
        revalidatePath(`/projects/edit/${projectId}`);
        return { success: true };
    }
    catch {
        return { success: false, error: 'Не удалось сохранить участников. Проверьте права, состав сотрудников и роли администраторов' };
    }
}
