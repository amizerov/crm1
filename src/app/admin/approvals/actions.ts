'use server';

import { getCurrentUser } from '@/app/(auth)/actions/login';
import { query } from '@/db/connect';
import { revalidatePath } from 'next/cache';

export async function approveUser(userId: number) {
  const admin = await getCurrentUser();
  if (admin?.id !== 1) return { error: 'Доступ разрешён только администратору' };
  if (!Number.isSafeInteger(userId) || userId <= 1) return { error: 'Некорректный пользователь' };
  try {
    const updated = await query(`UPDATE [Users] SET isAprooved = 1
      OUTPUT INSERTED.id
      WHERE id = @userId AND isVerified = 1 AND ISNULL(isAprooved, 0) = 0`, { userId });
    if (!updated.length) return { error: 'Пользователь уже одобрен или ещё не подтвердил почту' };
    revalidatePath('/admin/approvals');
    return { success: true };
  } catch (error) {
    console.error('Ошибка одобрения пользователя', error);
    return { error: 'Не удалось одобрить пользователя' };
  }
}
