import { notFound, redirect } from 'next/navigation';
import { getCurrentUser } from '@/app/(auth)/actions/login';
import { getAdminProfileDialogData } from '@/app/profile/actions/account';
import AdminProfileDialog from '../AdminProfileDialog';

export default async function AdminUserProfile({ params }: { params: Promise<{ id: string }> }) {
  const admin = await getCurrentUser();
  if (!admin) redirect('/login');
  if (admin.id !== 1) notFound();

  const { id } = await params;
  const userId = Number(id);
  if (!/^\d+$/.test(id) || !Number.isInteger(userId) || userId < 1 || userId > 2147483647) notFound();

  const data = await getAdminProfileDialogData(userId);
  if (!data) notFound();

  return <AdminProfileDialog userId={userId} initialData={data} />;
}
