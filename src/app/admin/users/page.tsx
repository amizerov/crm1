import { getCurrentUser } from '@/app/(auth)/actions/login';
import { query } from '@/db/connect';
import { hasUserAccess } from '@/lib/userApproval';
import { notFound, redirect } from 'next/navigation';
import UserTable, { type UserRow } from './UserTable';

const dateFormat = new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC' });

export default async function UsersPage() {
  const admin = await getCurrentUser();
  if (!admin) redirect('/login');
  if (admin.id !== 1) notFound();

  const [users, companies, projects, memberships] = await Promise.all([
    query(`SELECT id, login, fullName, nicName, email, isVerified, isAprooved, dtc
      FROM [Users] WHERE IsDeleted = 0 ORDER BY dtc DESC, id DESC`),
    query('SELECT id, companyName AS name FROM Company ORDER BY companyName, id'),
    query(`SELECT p.id, p.projectName AS name, p.companyId, c.companyName
      FROM Project p LEFT JOIN Company c ON c.id = p.companyId ORDER BY p.projectName, p.id`),
    query(`WITH CompanyMembership AS (
        SELECT ownerId AS userId, id AS companyId FROM Company
        UNION SELECT userId, companyId FROM Employee
        UNION SELECT userId, companyId FROM User_Company
        UNION SELECT id, companyId FROM [Users] WHERE companyId IS NOT NULL
      ), ProjectMembership AS (
        SELECT c.ownerId AS userId, p.id AS projectId
        FROM Project p JOIN Company c ON c.id = p.companyId
        UNION
        SELECT e.userId, p.id
        FROM Project_Employee pe JOIN Project p ON p.id = pe.projectId
        JOIN Employee e ON e.id = pe.employeeId AND e.companyId = p.companyId
      )
      SELECT u.id AS userId, cm.companyId AS groupId, 'company' AS kind
      FROM CompanyMembership cm JOIN [Users] u ON u.id = cm.userId AND u.IsDeleted = 0
      UNION ALL
      SELECT u.id, pm.projectId, 'project'
      FROM ProjectMembership pm JOIN [Users] u ON u.id = pm.userId AND u.IsDeleted = 0`),
  ]);
  const groups = new Map<number, { companyIds: number[]; projectIds: number[] }>();
  for (const { userId, groupId, kind } of memberships) {
    const userGroups = groups.get(userId) ?? { companyIds: [], projectIds: [] };
    (kind === 'company' ? userGroups.companyIds : userGroups.projectIds).push(groupId);
    groups.set(userId, userGroups);
  }

  const rows: UserRow[] = users.map(user => ({
    id: user.id,
    name: user.fullName?.trim() || user.login?.trim() || user.email?.trim() || `Пользователь №${user.id}`,
    nickname: user.nicName?.trim() || null,
    login: user.login,
    email: user.email,
    emailStatus: user.isVerified == null ? 'legacy' : user.isVerified ? 'verified' : 'unverified',
    active: hasUserAccess(user),
    approved: user.isAprooved === true || user.isAprooved === 1,
    registeredAt: user.dtc ? dateFormat.format(user.dtc) : null,
    registeredAtTimestamp: user.dtc ? new Date(user.dtc).getTime() : null,
    companyIds: groups.get(user.id)?.companyIds ?? [],
    projectIds: groups.get(user.id)?.projectIds ?? [],
  }));

  return <UserTable users={rows} companies={companies} projects={projects} />;
}
