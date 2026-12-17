import { projectAccessCondition } from './views/project/projectAccess';

export const projectExecutorAccess = `(
  (u.id = 1 OR (u.isAprooved = 1 AND ISNULL(u.isVerified, 1) = 1))
  AND ${projectAccessCondition('u.id')}
)`;

export function projectExecutorCondition(projectId: '@projectId' | 'Task.projectId') {
  return `(${projectId} IS NULL OR @executorId IS NULL OR EXISTS (
    SELECT 1 FROM Project p
    JOIN Employee e ON e.companyId = p.companyId
    JOIN [Users] u ON u.id = e.userId AND u.IsDeleted = 0
    WHERE p.id = ${projectId} AND e.id = @executorId AND ${projectExecutorAccess}
  ))`;
}

export const unavailableExecutorMessage = 'У исполнителя нет доступа к этому проекту';
