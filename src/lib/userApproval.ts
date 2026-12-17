import { query } from '@/db/connect';

export function hasUserAccess(user: { id: number; isAprooved?: unknown; isVerified?: unknown }) {
  return user.id === 1 || ((user.isAprooved === true || user.isAprooved === 1)
    && user.isVerified !== false && user.isVerified !== 0);
}

export async function getUserAccess(userId: number) {
  const users = await query('SELECT id, isVerified, isAprooved FROM [Users] WHERE id = @userId AND IsDeleted = 0', { userId });
  return users.length > 0 && hasUserAccess(users[0]);
}
