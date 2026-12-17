'use server';
import { requireApprovedUser } from '@/lib/requireApprovedUser';

import { updateEmployee } from '../../actions/actions';
import { revalidatePath } from 'next/cache';
import { getCurrentUser } from '@/app/(auth)/actions/login';
import { query } from '@/db/connect';

export async function updateEmployeeAction(formData: FormData) {
  await requireApprovedUser();
  const params = {
    id: Number(formData.get('id')),
    Name: formData.get('Name') as string || undefined,
    userId: formData.get('userId') ? Number(formData.get('userId')) : undefined,
    companyId: formData.get('companyId') ? Number(formData.get('companyId')) : undefined,
  };

  // Обрабатываем пустые строки как undefined для userId и companyId
  if (formData.get('userId') === '') {
    params.userId = undefined; // Это будет означать сброс связи (NULL в БД)
  }
  
  if (formData.get('companyId') === '') {
    params.companyId = undefined; // Это будет означать сброс связи (NULL в БД)
  }

  await updateEmployee(params);
}

// Удаление сотрудника
export async function deleteEmployee(id: number) {
  await requireApprovedUser();
  try {
    const currentUser = await getCurrentUser();
    if (!currentUser) {
      throw new Error('Пользователь не авторизован');
    }

    const [result] = await query(`
      DELETE e FROM Employee e JOIN Company c ON c.id = e.companyId
      WHERE e.id = @id AND c.ownerId = @userId;
      SELECT @@ROWCOUNT AS affected;
    `, { id, userId: currentUser.id });

    if (!result?.affected) {
      return { success: false, error: 'Удалять карточки сотрудников может только владелец компании' };
    }
  } catch (error) {
    console.error('Ошибка в deleteEmployee:', error);
    throw new Error('Не удалось удалить сотрудника');
  }
  
  revalidatePath('/employees');
  return { success: true };
}
