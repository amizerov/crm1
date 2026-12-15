'use server';

import { getCurrentUser } from '@/app/(auth)/actions/login';
import { query } from '@/db/connect';
import { revalidatePath } from 'next/cache';
import { unlink } from 'node:fs/promises';
import { avatarPath } from '@/lib/profileAvatar';

const linkedAccountError = 'У пользователя есть связанные записи. Чтобы закрыть доступ, деактивируйте учётную запись.';

export async function deleteAdminUser(userId: number) {
  const admin = await getCurrentUser();
  if (admin?.id !== 1) return { error: 'Доступ разрешён только администратору' };
  if (userId === 1) return { error: 'Учётную запись администратора удалить нельзя' };
  if (!Number.isInteger(userId) || userId < 1 || userId > 2147483647) {
    return { error: 'Некорректный пользователь' };
  }

  try {
    const [result] = await query(`SET XACT_ABORT ON;
      BEGIN TRY
        BEGIN TRANSACTION;
        DECLARE @deleted TABLE (id INT);

        -- Protect references that do not restrict deletion through a foreign key.
        DELETE FROM dbo.[Users]
        OUTPUT DELETED.id INTO @deleted
        WHERE id = @userId AND id <> 1
          AND NOT EXISTS (SELECT 1 FROM dbo.Company WITH (HOLDLOCK) WHERE ownerId = @userId)
          AND NOT EXISTS (SELECT 1 FROM dbo.Project WITH (HOLDLOCK) WHERE userId = @userId)
          AND NOT EXISTS (SELECT 1 FROM dbo.Task WITH (HOLDLOCK) WHERE userId = @userId)
          AND NOT EXISTS (SELECT 1 FROM dbo.TaskActions WITH (HOLDLOCK) WHERE userId = @userId)
          AND NOT EXISTS (SELECT 1 FROM dbo.TaskChecklist WITH (HOLDLOCK) WHERE userId = @userId)
          AND NOT EXISTS (SELECT 1 FROM dbo.TaskDocuments WITH (HOLDLOCK) WHERE uploadedBy = @userId)
          AND NOT EXISTS (SELECT 1 FROM dbo.Inbox WITH (HOLDLOCK) WHERE userId = @userId OR fromUserId = @userId);

        DECLARE @status VARCHAR(12) = 'missing';
        IF EXISTS (SELECT 1 FROM @deleted)
        BEGIN
          IF OBJECT_ID(N'dbo.VerificationToken', N'U') IS NOT NULL
            DELETE FROM dbo.VerificationToken WHERE userId = @userId;
          IF OBJECT_ID(N'dbo.UserSettings', N'U') IS NOT NULL
            DELETE FROM dbo.UserSettings WHERE userId = @userId;
          SET @status = 'deleted';
        END
        ELSE IF EXISTS (SELECT 1 FROM dbo.[Users] WHERE id = @userId)
          SET @status = 'linked';

        COMMIT TRANSACTION;
        SELECT @status AS status;
      END TRY
      BEGIN CATCH
        IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
        THROW;
      END CATCH;`, { userId });

    if (result?.status === 'linked') return { error: linkedAccountError };
    if (result?.status !== 'deleted') return { error: 'Пользователь не найден' };
  } catch (error) {
    if ((error as { number?: number } | null)?.number === 547) return { error: linkedAccountError };
    console.error('Ошибка удаления пользователя:', error);
    return { error: 'Не удалось удалить пользователя' };
  }

  let avatarError: string | undefined;
  try {
    await unlink(avatarPath(userId));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      console.error('Ошибка удаления аватара пользователя:', error);
      avatarError = 'Учётная запись удалена. Не удалось удалить файл аватара.';
    }
  }
  revalidatePath('/admin/users');
  return { success: true, avatarError };
}

export async function updateAdminUserProfile(userId: number, formData: FormData) {
  const admin = await getCurrentUser();
  if (admin?.id !== 1) return { success: false, error: 'Доступ разрешён только администратору' };
  if (!Number.isInteger(userId) || userId < 1 || userId > 2147483647) {
    return { success: false, error: 'Некорректный пользователь' };
  }

  const values = ['nicName', 'fullName', 'phone', 'email'].map(field => formData.get(field));
  if (!values.every((value): value is string => typeof value === 'string')) {
    return { success: false, error: 'Некорректные данные профиля' };
  }
  const [nicName, fullName, phone, email] = values.map(value => value.trim());
  if (!nicName) return { success: false, error: 'Никнейм обязателен для заполнения' };
  if ([nicName, fullName, phone].some(value => value.length > 50)) {
    return { success: false, error: 'Имя, никнейм и телефон должны содержать не более 50 символов' };
  }
  if (email && (email.length > 50 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
    return { success: false, error: 'Введите корректный email длиной не более 50 символов' };
  }

  try {
    const updated = await query(`SET XACT_ABORT ON;
      BEGIN TRY
        BEGIN TRANSACTION;
        DECLARE @updated TABLE (id INT, emailChanged BIT);

        UPDATE u SET nicName = @nicName, fullName = @fullName, phone = @phone, email = @email,
          isVerified = CASE WHEN ISNULL(u.email, N'') COLLATE Latin1_General_100_BIN2
            <> ISNULL(@email, N'') COLLATE Latin1_General_100_BIN2 THEN 0 ELSE u.isVerified END
        OUTPUT INSERTED.id, CASE WHEN ISNULL(DELETED.email, N'') COLLATE Latin1_General_100_BIN2
          <> ISNULL(INSERTED.email, N'') COLLATE Latin1_General_100_BIN2 THEN 1 ELSE 0 END INTO @updated
        FROM dbo.[Users] AS u WHERE u.id = @userId
          AND (u.nicName = @nicName OR NOT EXISTS (
            SELECT 1 FROM dbo.[Users] WITH (UPDLOCK, HOLDLOCK) WHERE nicName = @nicName AND id <> @userId
          ));

        IF EXISTS (SELECT 1 FROM @updated WHERE emailChanged = 1)
          DELETE FROM dbo.VerificationToken WHERE userId = @userId;

        COMMIT TRANSACTION;
        SELECT id, emailChanged FROM @updated;
      END TRY
      BEGIN CATCH
        IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
        THROW;
      END CATCH;`, { userId, nicName, fullName: fullName || null, phone: phone || null, email: email || null });
    if (!updated.length) {
      const users = await query('SELECT id FROM [Users] WHERE id = @userId', { userId });
      return { success: false, error: users.length ? 'Пользователь с таким никнеймом уже существует' : 'Пользователь не найден' };
    }

    revalidatePath('/admin/users');
    revalidatePath(`/admin/users/${userId}`);
    return { success: true };
  } catch (error) {
    console.error('Ошибка сохранения профиля администратором:', error);
    return { success: false, error: 'Не удалось сохранить профиль' };
  }
}

export async function setUserAccess(userId: number, active: boolean) {
  const admin = await getCurrentUser();
  if (admin?.id !== 1) return { error: 'Доступ разрешён только администратору' };
  if (!Number.isInteger(userId) || userId <= 1 || userId > 2147483647 || typeof active !== 'boolean') {
    return { error: 'Некорректные данные для изменения доступа' };
  }
  try {
    const updated = await query(`UPDATE [Users] SET isAprooved = @active
      OUTPUT INSERTED.id
      WHERE id = @userId AND ISNULL(isAprooved, 0) <> @active
        AND (@active = 0 OR isVerified = 1 OR isVerified IS NULL)`, { userId, active });
    revalidatePath('/admin/users');
    if (!updated.length) {
      return { error: 'Доступ не изменён. Проверьте текущий статус пользователя и подтверждение почты.' };
    }
    return { success: true };
  } catch (error) {
    console.error('Ошибка изменения доступа пользователя', error);
    return { error: 'Не удалось изменить доступ пользователя' };
  }
}
