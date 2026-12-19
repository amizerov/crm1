import 'server-only';
import { query } from '@/db/connect';
import { requireApprovedUser } from '@/lib/requireApprovedUser';
export type ProjectPermission = 'view' | 'manage' | 'members' | 'roles' | 'delete';
export function projectPermissionCondition(permission: ProjectPermission, user = '@userId') {
    const owner = `EXISTS (SELECT 1 FROM Company c WITH(HOLDLOCK) WHERE c.id=p.companyId AND c.ownerId=${user})`;
    if (permission === 'roles' || permission === 'delete')
        return owner;
    return `(${owner} OR EXISTS (SELECT 1 FROM Project_Employee pe WITH(HOLDLOCK) JOIN Employee e WITH(HOLDLOCK) ON e.id=pe.employeeId WHERE pe.projectId=p.id AND e.companyId=p.companyId AND e.userId=${user}${permission === 'view' ? '' : " AND pe.projectRole='admin'"}))`;
}
export async function getProjectPermissions(projectId: number) {
    const userId = await requireApprovedUser();
    const [row] = await query(`SELECT CASE WHEN ${projectPermissionCondition('manage')} THEN 1 ELSE 0 END AS canManage,
    CASE WHEN ${projectPermissionCondition('roles')} THEN 1 ELSE 0 END AS isOwner,
    (SELECT COALESCE(u.nicName,u.fullName,u.login) FROM Company c JOIN Users u ON u.id=c.ownerId WHERE c.id=p.companyId) AS ownerName
    FROM Project p WHERE p.id=@projectId AND ${projectPermissionCondition('view')}`, { projectId, userId });
    return { canManage: Boolean(row?.canManage), isOwner: Boolean(row?.isOwner), ownerName: row?.ownerName as string | undefined };
}
export async function requireProjectPermission(projectId: number, permission: ProjectPermission) {
    const userId = await requireApprovedUser();
    const [row] = await query(`SELECT p.id FROM Project p WHERE p.id=@projectId AND ${projectPermissionCondition(permission)}`, { projectId, userId });
    if (!row)
        throw new Error('Недостаточно прав для управления проектом');
    return userId;
}
/** Recheck authorization inside the same transaction as the mutation. */
export async function projectMutationQuery(projectId: number, statement: string, params: Record<string, unknown> = {}) {
    const userId = await requireApprovedUser();
    return query(`SET XACT_ABORT ON; BEGIN TRY BEGIN TRANSACTION;
    DECLARE @permissionLock int;
    SELECT @permissionLock=p.id FROM Project p WITH(UPDLOCK,HOLDLOCK) WHERE p.id=@permissionProjectId;
    SELECT @permissionLock=c.id FROM Company c WITH(HOLDLOCK) JOIN Project p ON p.companyId=c.id WHERE p.id=@permissionProjectId;
    SELECT @permissionLock=pe.id FROM Project_Employee pe WITH(UPDLOCK,HOLDLOCK) WHERE pe.projectId=@permissionProjectId;
    IF NOT EXISTS(SELECT 1 FROM Project p WHERE p.id=@permissionProjectId AND ${projectPermissionCondition('manage', '@permissionUserId')})
      THROW 50001,N'Недостаточно прав для управления проектом',1;
    ${statement}
    COMMIT; END TRY BEGIN CATCH IF XACT_STATE()<>0 ROLLBACK; THROW; END CATCH;`, { ...params, permissionProjectId: projectId, permissionUserId: userId });
}
