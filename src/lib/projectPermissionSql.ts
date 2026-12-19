export type ProjectPermission = 'view' | 'manage' | 'members' | 'roles' | 'delete';
export function projectPermissionCondition(permission: ProjectPermission, user = '@userId') {
    const owner = `EXISTS (SELECT 1 FROM Company c WITH(HOLDLOCK) WHERE c.id=p.companyId AND c.ownerId = ${user})`;
    if (permission === 'roles' || permission === 'delete')
        return owner;
    return `(${owner} OR EXISTS (SELECT 1 FROM Project_Employee pe WITH(HOLDLOCK) JOIN Employee e WITH(HOLDLOCK) ON e.id=pe.employeeId WHERE pe.projectId=p.id AND e.companyId = p.companyId AND e.userId = ${user}${permission === 'view' ? '' : " AND pe.projectRole='admin'"}))`;
}
