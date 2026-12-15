import { getCurrentUser } from '@/app/(auth)/actions/login';
import Dashboard from './Dashboard';

export default async function DashboardPage() {
  const user = await getCurrentUser();
  return <Dashboard canManageUsers={user?.id === 1} />;
}
