'use server';
import { requireApprovedUser } from '@/lib/requireApprovedUser';

import { query } from '@/db/connect';
import { getCurrentUser } from '@/app/(auth)/actions/login';
import { projectAccessCondition } from '../views/project/projectAccess';

export interface Project {
  id: number;
  projectName: string;
}

export async function getProjectsByCompanyForFilter(companyId?: number): Promise<Project[]> {
  await requireApprovedUser();
  try {
    const currentUser = await getCurrentUser();

    if (!currentUser || !companyId) {
      return [];
    }

    const result = await query(`
      SELECT
        p.id,
        p.projectName
      FROM Project p
      WHERE p.companyId = @companyId
        AND ${projectAccessCondition('@userId')}
      ORDER BY p.projectName
    `, {
      companyId,
      userId: currentUser.id
    });

    return (result as any).recordset || result;
  } catch (error) {
    console.error('Ошибка при получении проектов для фильтра:', error);
    return [];
  }
}
