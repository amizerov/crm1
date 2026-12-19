import { projectPermissionCondition } from '@/lib/projectPermissions';

// Queries using this condition alias the project as p.
export function projectAccessCondition(userId: '@userId' | 'u.id') {
  return projectPermissionCondition('view', userId);
}
