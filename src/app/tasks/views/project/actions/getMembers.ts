'use server';

import { getCurrentUser } from '@/app/(auth)/actions/login';
import { query } from '@/db/connect';
import { hasUserAccess } from '@/lib/userApproval';
import { projectAccessCondition } from '../projectAccess';

export interface ProjectMember {
  id: number;
  name: string;
}

export async function getProjectMembers(projectId: number): Promise<ProjectMember[]> {
  if (!Number.isInteger(projectId) || projectId <= 0 || projectId > 2147483647) return [];

  const user = await getCurrentUser();
  if (!user) return [];

  const members: (ProjectMember & { isAprooved: unknown; isVerified: unknown })[] = await query(`
    SELECT u.id, u.isAprooved, u.isVerified,
      COALESCE(NULLIF(LTRIM(RTRIM(u.nicName)), N''), NULLIF(LTRIM(RTRIM(u.fullName)), N''), u.login) AS name
    FROM Project p
    JOIN [Users] u ON ${projectAccessCondition('u.id')}
    WHERE p.id = @projectId AND u.IsDeleted = 0 AND ${projectAccessCondition('@userId')}
    ORDER BY name, u.id
  `, { projectId, userId: user.id });

  return members.filter(hasUserAccess).map(({ id, name }) => ({ id, name }));
}
