'use server';

import { getCurrentUser, hashPassword } from '@/app/(auth)/actions/login';
import { query } from '@/db/connect';
import { revalidatePath } from 'next/cache';
import { inspectUserDeletion, type UserDeletionImpact } from './deletionImpact';

const isValidEmail = (email: string) => email.length <= 50 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

export async function createAdminUser(formData: FormData) {
  const admin = await getCurrentUser();
  if (admin?.id !== 1) return { error: 'Доступ разрешён только администратору' };

  const values = ['login', 'nicName', 'fullName', 'email', 'password'].map(field => formData.get(field));
  if (!values.every((value): value is string => typeof value === 'string')) {
    return { error: 'Некорректные данные пользователя' };
  }
  const [login, nicName, fullName, email] = values.slice(0, 4).map(value => value.trim());
  const password = values[4];
  const verified = formData.get('verified') === 'on';
  const active = formData.get('active') === 'on';

  if (!login || login.length > 50 || /\s/.test(login)) return { error: 'Введите логин без пробелов, не длиннее 50 символов' };
  if (!nicName || nicName.length > 50 || fullName.length > 50) {
    return { error: 'Введите никнейм. Никнейм и полное имя должны содержать не более 50 символов' };
  }
  if (!isValidEmail(email)) return { error: 'Введите корректный email длиной не более 50 символов' };
  if (password.length < 8 || Buffer.byteLength(password, 'utf8') > 72) {
    return { error: 'Пароль должен содержать не менее 8 символов и занимать не более 72 байт' };
  }
  if (active && !verified) return { error: 'Для активации сначала подтвердите почту' };

  try {
    const passwordHash = await hashPassword(password);
    const [result] = await query(`SET XACT_ABORT ON;
      BEGIN TRY
        BEGIN TRANSACTION;
        DECLARE @status VARCHAR(12) = 'created';
        DECLARE @created TABLE (id INT);

        IF EXISTS (SELECT 1 FROM dbo.[Users] WITH (UPDLOCK, HOLDLOCK) WHERE login = @login)
          SET @status = 'login';
        ELSE IF EXISTS (SELECT 1 FROM dbo.[Users] WITH (UPDLOCK, HOLDLOCK) WHERE email = @email)
          SET @status = 'email';
        ELSE IF EXISTS (SELECT 1 FROM dbo.[Users] WITH (UPDLOCK, HOLDLOCK) WHERE nicName = @nicName)
          SET @status = 'nickname';
        ELSE
          INSERT INTO dbo.[Users] (login, password, nicName, fullName, email, isVerified, isAprooved, dtc)
          OUTPUT INSERTED.id INTO @created
          VALUES (@login, @passwordHash, @nicName, @fullName, @email, @verified, @active, GETDATE());

        COMMIT TRANSACTION;
        SELECT @status AS status, (SELECT id FROM @created) AS id;
      END TRY
      BEGIN CATCH
        IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
        THROW;
      END CATCH;`, { login, passwordHash, nicName, fullName: fullName || null, email, verified, active });
    if (result?.status === 'login') return { error: 'Такой логин уже используется' };
    if (result?.status === 'email') return { error: 'Такая почта уже используется' };
    if (result?.status === 'nickname') return { error: 'Такой никнейм уже используется' };
    if (!result?.id) return { error: 'Не удалось создать пользователя' };

    revalidatePath('/admin/users');
    return { success: true };
  } catch (error) {
    if ([2601, 2627].includes((error as { number?: number })?.number ?? 0)) {
      return { error: 'Логин, почта или никнейм уже используются' };
    }
    console.error('Ошибка создания пользователя администратором:', error);
    return { error: 'Не удалось создать пользователя' };
  }
}

export async function verifyAdminUserEmail(userId: number, email: string) {
  const admin = await getCurrentUser();
  if (admin?.id !== 1) return { error: 'Доступ разрешён только администратору' };
  if (!Number.isInteger(userId) || userId < 1 || userId > 2147483647 || typeof email !== 'string' || !isValidEmail(email)) {
    return { error: 'Некорректный пользователь или адрес почты' };
  }

  try {
    const [updated] = await query(`SET XACT_ABORT ON;
      BEGIN TRY
        BEGIN TRANSACTION;
        DECLARE @verified TABLE (id INT);

        UPDATE dbo.[Users] SET isVerified = 1
        OUTPUT INSERTED.id INTO @verified
        WHERE id = @userId AND IsDeleted = 0 AND ISNULL(isVerified, 0) = 0
          AND email COLLATE Latin1_General_100_BIN2 = @email COLLATE Latin1_General_100_BIN2;

        IF EXISTS (SELECT 1 FROM @verified) AND OBJECT_ID(N'dbo.VerificationToken', N'U') IS NOT NULL
          DELETE FROM dbo.VerificationToken WHERE userId = @userId;

        COMMIT TRANSACTION;
        SELECT id FROM @verified;
      END TRY
      BEGIN CATCH
        IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
        THROW;
      END CATCH;`, { userId, email });
    if (!updated) return { error: 'Адрес изменился или уже подтверждён. Обновите список пользователей' };

    revalidatePath('/admin/users');
    revalidatePath(`/admin/users/${userId}`);
    return { success: true };
  } catch (error) {
    console.error('Ошибка подтверждения почты администратором:', error);
    return { error: 'Не удалось подтвердить почту' };
  }
}

export async function getAdminUserDeletionImpact(userId: number) {
  return reviewUserDeletion(userId, null);
}

export async function deleteAdminUser(userId: number, expectedSignature: string) {
  if (typeof expectedSignature !== 'string' || !/^[0-9A-F]{64}$/.test(expectedSignature)) {
    return { error: 'Сначала проверьте последствия удаления' };
  }
  return reviewUserDeletion(userId, expectedSignature);
}

async function reviewUserDeletion(userId: number, expectedSignature: string | null): Promise<
  { error: string } | { success: true } | { impact: UserDeletionImpact }
> {
  const admin = await getCurrentUser();
  if (admin?.id !== 1) return { error: 'Доступ разрешён только администратору' };
  if (userId === 1) return { error: 'Учётную запись администратора удалить нельзя' };
  if (!Number.isInteger(userId) || userId < 1 || userId > 2147483647) {
    return { error: 'Некорректный пользователь' };
  }

  try {
    const [result] = await query(inspectUserDeletion, { userId, expectedSignature });
    if (!result?.found) return { error: 'Пользователь не найден' };
    if (!result.deleted) return { impact: {
      signature: result.signature,
      companies: JSON.parse(result.companies),
      projects: JSON.parse(result.projects),
    } };

    revalidatePath('/admin/users');
    revalidatePath(`/admin/users/${userId}`);
    return { success: true };
  } catch (error) {
    console.error('Ошибка удаления пользователя:', error);
    return { error: expectedSignature ? 'Не удалось удалить пользователя' : 'Не удалось проверить последствия удаления' };
  }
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
  if (email && !isValidEmail(email)) {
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
        FROM dbo.[Users] AS u WHERE u.id = @userId AND u.IsDeleted = 0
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
      const users = await query('SELECT id FROM [Users] WHERE id = @userId AND IsDeleted = 0', { userId });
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
      WHERE id = @userId AND IsDeleted = 0 AND ISNULL(isAprooved, 0) <> @active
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
