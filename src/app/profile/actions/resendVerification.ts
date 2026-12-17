'use server';

import { requireApprovedUser } from '@/lib/requireApprovedUser';
import { query } from '@/db/connect';
import { sendVerificationEmail } from '@/lib/email';
import { randomBytes } from 'node:crypto';

export async function resendVerificationEmail(userId: number) {
  try {
    const actorId = await requireApprovedUser();
    if (!Number.isInteger(userId) || userId < 1 || userId > 2147483647 ||
      (actorId !== userId && actorId !== 1)) {
      return { error: 'Доступ к подтверждению почты запрещён' };
    }

    const token = randomBytes(32).toString('hex');
    const [user] = await query(`SET XACT_ABORT ON;
      BEGIN TRY
        BEGIN TRANSACTION;
        DECLARE @email NVARCHAR(50), @isVerified BIT;
        SELECT @email = email, @isVerified = isVerified
          FROM dbo.[Users] WITH (UPDLOCK, HOLDLOCK) WHERE id = @userId AND IsDeleted = 0;

        IF NULLIF(@email, N'') IS NOT NULL AND COALESCE(@isVerified, 0) = 0
        BEGIN
          DELETE FROM dbo.VerificationToken WHERE userId = @userId;
          INSERT INTO dbo.VerificationToken (userId, token, expiresAt, createdAt)
            VALUES (@userId, @token, DATEADD(HOUR, 24, SYSUTCDATETIME()), SYSUTCDATETIME());
        END

        COMMIT TRANSACTION;
        SELECT @email AS email, @isVerified AS isVerified;
      END TRY
      BEGIN CATCH
        IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
        THROW;
      END CATCH;`, { userId, token });

    if (user?.isVerified) return { error: 'Email уже подтверждён' };
    if (!user?.email) return { error: 'У пользователя нет сохранённого email' };

    const result = await sendVerificationEmail(user.email, token);
    if (result.error) return { error: 'Не удалось отправить письмо подтверждения. Попробуйте позже.' };
    return { success: true };
  } catch {
    return { error: 'Не удалось отправить письмо подтверждения. Попробуйте позже.' };
  }
}
