import { getCurrentUser } from '@/app/(auth)/actions/login';
import { redirect } from 'next/navigation';
import LandingPage from '@/components/landing/LandingPage';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'CRM1',
  description: 'Канбан, Scrum и диаграмма Ганта. Распределяйте задачи, обсуждайте работу и храните файлы команды в CRM1.',
};

export default async function HomePage() {
  const currentUser = await getCurrentUser();
  if (currentUser) redirect('/tasks/views');

  return <LandingPage />;
}
