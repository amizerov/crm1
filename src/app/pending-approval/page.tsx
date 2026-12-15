import { getIdentitySession } from '@/lib/session';
import { getUserAccess } from '@/lib/userApproval';
import { logoutAction } from '@/app/(auth)/actions/login';
import { redirect } from 'next/navigation';
import HomePage from '../page';

export default async function PendingApprovalPage() {
  const session = await getIdentitySession();
  if (!session.isLoggedIn || !session.userId) redirect('/login');
  if (await getUserAccess(session.userId)) redirect('/tasks/views');
  return <>
    <section className="mx-auto mb-6 max-w-3xl rounded-lg border border-gray-300 p-5 dark:border-gray-600">
      <h1 className="text-xl font-semibold">Доступ к системе закрыт</h1>
      <p className="mt-2">Открыть доступ может администратор. Если вы только зарегистрировались, дождитесь подтверждения регистрации.</p>
      <div className="mt-4 flex gap-4">
        <a href="/pending-approval" className="underline">Проверить статус</a>
        <form action={async () => { 'use server'; await logoutAction(); redirect('/login'); }}>
          <button className="cursor-pointer underline">Выйти</button>
        </form>
      </div>
    </section>
    <HomePage />
  </>;
}
