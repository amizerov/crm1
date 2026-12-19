import { projectPermissionCondition } from '@/lib/projectPermissionSql';

// Queries using this condition alias the project as p.
export function projectAccessCondition(userId: '@userId' | 'u.id') {
  return projectPermissionCondition('view', userId);
}
