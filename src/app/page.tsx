import { getCurrentUser } from '@/app/(auth)/actions/login';
import { redirect } from 'next/navigation';
import LandingPage from '@/components/landing/LandingPage';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'CRM1',
  description: 'Канбан, Scrum и диаграмма Ганта. Распределяйте задачи, обсуждайте работу и храните файлы команды в CRM1.',
};

export default async function HomePage({ searchParams }: { searchParams?: Promise<{ auth?: string; returnTo?: string }> }) {
  const currentUser = await getCurrentUser();
  if (currentUser) {
    const { auth, returnTo } = await searchParams || {};
    if (auth === 'login' && returnTo?.startsWith('/') && !returnTo.startsWith('//')) redirect(returnTo);
    redirect('/tasks/views');
  }

  return <LandingPage />;
}
