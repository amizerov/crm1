import { getCurrentUser } from '../actions/login';
import { redirect } from 'next/navigation';

type LoginPageProps = { searchParams: Promise<{ returnTo?: string }> };

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const { returnTo } = await searchParams;
  const destination = returnTo?.startsWith('/') && !returnTo.startsWith('//') ? returnTo : undefined;
  if (await getCurrentUser()) redirect(destination || '/tasks/views');
  const params = new URLSearchParams({ auth: 'login' });
  if (destination) params.set('returnTo', destination);
  redirect(`/?${params}`);
}
