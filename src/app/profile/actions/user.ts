'use server';
import { requireApprovedUser } from '@/lib/requireApprovedUser';

import { query } from '@/db/connect';
import { getCurrentUser } from '@/app/(auth)/actions/login';
import { revalidatePath } from 'next/cache';
import { getSession } from '@/lib/session';

export async function updateUserProfile(formData: FormData) {
  await requireApprovedUser();
  try {
    // Проверяем авторизацию
    const currentUser = await getCurrentUser();
    // Если пользователь не авторизован - возвращаем ошибку
    if (!currentUser) {
      return { success: false, error: 'Требуется авторизация' };
    }
    
    const userId = parseInt(formData.get('userId') as string);
    const nicName = formData.get('nicName') as string;
    const fullName = formData.get('fullName') as string;
    const email = formData.get('email') as string;
    const phone = formData.get('phone') as string;

    // Проверяем, что пользователь редактирует свой профиль
    if (currentUser.id !== userId) {
      return { success: false, error: 'Нет прав для редактирования этого профиля' };
    }

    // Валидация
    if (!nicName.trim()) {
      return { success: false, error: 'Никнейм обязателен для заполнения' };
    }

    // Проверяем уникальность никнейма (исключая текущего пользователя)
    const existingUser = await query(
      'SELECT id FROM [Users] WHERE nicName = @nicName AND id != @userId',
      { nicName: nicName.trim(), userId }
    );

    if (existingUser.length > 0) {
      return { success: false, error: 'Пользователь с таким никнеймом уже существует' };
    }

    // Обновляем профиль
    await query(`
      UPDATE [Users] SET 
        nicName = @nicName,
        fullName = @fullName,
        email = @email,
        phone = @phone
      WHERE id = @userId
    `, {
      userId,
      nicName: nicName.trim(),
      fullName: fullName.trim() || null,
      email: email.trim() || null,
      phone: phone.trim() || null
    });

    const session = await getSession();
    session.userNicName = nicName.trim();
    await session.save();

    revalidatePath('/tasks/views');
    // Обновляем кеш для текущей страницы
    revalidatePath('/profile');
    revalidatePath('/dashboard');
    revalidatePath('/companies');
    revalidatePath('/'); // Обновляем layout с информацией о пользователе

    return { success: true };
  } catch (error) {
    console.error('Ошибка при обновлении профиля:', error);
    return { success: false, error: 'Произошла ошибка при обновлении профиля' };
  }
}
