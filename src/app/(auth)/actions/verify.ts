'use server';

import { query } from '@/db/connect';

export async function verifyEmail(token: string) {
  if (typeof token !== 'string' || !token || token.length > 255) {
    return { error: 'Неверный или устаревший токен' };
  }

  try {
    const [result] = await query(`SET XACT_ABORT ON;
      BEGIN TRY
        BEGIN TRANSACTION;
        DECLARE @userId INT, @email NVARCHAR(50), @expiresAt DATETIME2;
        DECLARE @status VARCHAR(12) = 'invalid';

        SELECT @userId = userId FROM dbo.VerificationToken WHERE token = @token;
        SELECT @email = email FROM dbo.[Users] WITH (UPDLOCK, HOLDLOCK) WHERE id = @userId AND IsDeleted = 0;
        -- Recheck after locking the account so an email change can invalidate this token.
        SELECT @expiresAt = expiresAt FROM dbo.VerificationToken WHERE token = @token AND userId = @userId;

        IF @expiresAt <= SYSUTCDATETIME()
          SET @status = 'expired';
        ELSE IF @expiresAt IS NOT NULL AND NULLIF(@email, N'') IS NOT NULL
        BEGIN
          UPDATE dbo.[Users] SET isVerified = 1 WHERE id = @userId;
          DELETE FROM dbo.VerificationToken WHERE token = @token;
          SET @status = 'verified';
        END

        COMMIT TRANSACTION;
        SELECT @status AS status;
      END TRY
      BEGIN CATCH
        IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
        THROW;
      END CATCH;`, { token });

    if (result?.status === 'expired') {
      return { error: 'Срок действия ссылки истёк. Обратитесь к администратору за новой ссылкой.' };
    }
    if (result?.status !== 'verified') return { error: 'Неверный или устаревший токен' };
    return { success: true, message: 'Email подтверждён. Теперь можно войти в систему.' };
  } catch {
    return { error: 'Ошибка при подтверждении email. Попробуйте позже.' };
  }
}
