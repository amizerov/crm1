import { getCurrentUser } from '@/app/(auth)/actions/login';
import ProfileForm from './ProfileForm';
import FormPageLayout from '@/components/FormPageLayout';
import ButtonBack from '@/components/ButtonBack';
import ProfileAccountSettings from './ProfileAccountSettings';
import { redirect } from 'next/navigation';

export default async function ProfilePage() {

  // Получаем текущего пользователя
  const currentUser = await getCurrentUser();
  // Если пользователь не авторизован - возвращаем ошибку
  if (!currentUser) {
    redirect('/login');
  }

  return (
    <FormPageLayout 
      title="Редактирование профиля"
      subtitle="Обновите информацию о вашем профиле"
      actionButton={<ButtonBack />}
    >
      <ProfileAccountSettings>
        <ProfileForm user={currentUser} />
      </ProfileAccountSettings>
    </FormPageLayout>
  );
}
