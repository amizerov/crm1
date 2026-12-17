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

  const users = await query(`SELECT id, login, fullName, nicName, email, isVerified, isAprooved, dtc
    FROM [Users] WHERE IsDeleted = 0 ORDER BY dtc DESC, id DESC`);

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
  }));

  return <UserTable users={rows} />;
}
