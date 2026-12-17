'use server';

import type { Employee } from '@/app/employees/actions/actions';
import { getCurrentUser } from '@/app/(auth)/actions/login';
import { query } from '@/db/connect';
import { projectExecutorAccess } from '../projectExecutors';
import { projectAccessCondition } from '../views/project/projectAccess';

export async function getProjectExecutors(projectId: number): Promise<Employee[]> {
  if (!Number.isInteger(projectId) || projectId < 1 || projectId > 2147483647) return [];
  const user = await getCurrentUser();
  if (!user) return [];

  return query(`
    SELECT e.id, e.Name, e.companyId, e.userId, e.dtc,
      u.nicName AS userNicName, u.fullName AS userFullName,
      e.Name + ' (' + COALESCE(NULLIF(u.nicName, ''), NULLIF(u.fullName, ''), u.login) + ')' AS displayName
    FROM Project p
    JOIN Employee e ON e.companyId = p.companyId
    JOIN [Users] u ON u.id = e.userId AND u.IsDeleted = 0
    WHERE p.id = @projectId AND ${projectAccessCondition('@userId')}
      AND ${projectExecutorAccess}
    ORDER BY e.Name, e.id
  `, { projectId, userId: user.id });
}
