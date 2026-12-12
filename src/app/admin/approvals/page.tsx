import { getCurrentUser } from '@/app/(auth)/actions/login';
import { query } from '@/db/connect';
import { notFound, redirect } from 'next/navigation';
import ApproveButton from './ApproveButton';

export default async function ApprovalsPage() {
  const admin = await getCurrentUser();
  if (!admin) redirect('/login');
  if (admin.id !== 1) notFound();
  const users = await query(`SELECT id, login, fullName, email, isVerified, dtc FROM [Users]
    WHERE id <> 1 AND ISNULL(isAprooved, 0) = 0 ORDER BY dtc DESC, id DESC`);
  return <section className="space-y-5">
    <h1 className="text-2xl font-semibold">Подтверждение пользователей</h1>
    {users.length === 0 ? <p>Нет пользователей, ожидающих одобрения.</p> : <div className="overflow-x-auto"><table className="w-full text-left">
      <thead><tr><th className="p-3">Пользователь</th><th className="p-3">Почта / логин</th><th className="p-3">Статус</th><th /></tr></thead>
      <tbody>{users.map((user: any) => <tr key={user.id} className="border-t border-gray-300 dark:border-gray-600">
        <td className="p-3">{user.fullName || user.login} (ID {user.id})</td>
        <td className="p-3">{user.email || user.login}</td>
        <td className="p-3">{user.isVerified === true || user.isVerified === 1 ? 'Почта подтверждена' : 'Ожидает подтверждения почты'}</td>
        <td className="p-3">{(user.isVerified === true || user.isVerified === 1) && <ApproveButton userId={user.id} />}</td>
      </tr>)}</tbody>
    </table></div>}
  </section>;
}
