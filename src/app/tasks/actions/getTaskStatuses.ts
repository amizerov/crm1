'use server'
import { requireApprovedUser } from '@/lib/requireApprovedUser';

import { query } from '@/db/connect';
import { getProjectStatuses, type StatusTask } from '@/app/projects/actions/statusActions';

/**
 * Получить статусы для конкретного проекта или статусы по умолчанию
 * @param projectId - ID проекта (если не указан, возвращаются статусы по умолчанию, где projectId IS NULL)
 */
export async function getTaskStatuses(projectId?: number): Promise<StatusTask[]> {
  if (projectId !== undefined) return getProjectStatuses(projectId);
  await requireApprovedUser();
  try {
    const result = await query(`
      SELECT id, projectId, status, statusEng, stepOrder, isHiddenByDefault
      FROM StatusTask
      WHERE projectId IS NULL
      ORDER BY stepOrder
    `);
    return result as StatusTask[];
  } catch (error) {
    console.error('Ошибка при получении статусов задач:', error);
    throw new Error('Не удалось получить статусы задач');
  }
}
