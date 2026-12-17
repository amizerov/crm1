import { getCurrentUser } from '@/app/(auth)/actions/login';
import Dashboard from './Dashboard';
import { getCompanies } from '@/app/employees/actions/actions';

export default async function DashboardPage() {
  const user = await getCurrentUser();
  const canManageEmployees = !!user && (await getCompanies()).length > 0;
  return <Dashboard canManageUsers={user?.id === 1} canManageEmployees={canManageEmployees} />;
}
