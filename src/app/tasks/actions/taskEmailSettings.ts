'use server';

import { query } from '@/db/connect';
import { requireApprovedUser } from '@/lib/requireApprovedUser';
import { deliverableTaskEmail, deliverTaskEmail, getTaskEmailRecipients, taskEmailAccess, taskEmailConfigured } from '../taskEmail';
import { addTaskAction } from './taskActions';

const notConfigured = 'Оповещения по почте пока не настроены.';
const taskUnavailable = 'Задача недоступна.';
const validId = (id: number) => Number.isInteger(id) && id > 0 && id <= 2147483647;

type RecipientOption = { id: number; name: string; email: string; selected: boolean };

export async function getTaskEmailSettings(taskId: number) {
  try {
    const actorId = await requireApprovedUser();
    if (!validId(taskId)) return { error: taskUnavailable };
    if (!await taskEmailConfigured()) return { error: notConfigured };

    const rows: Array<Omit<RecipientOption, 'id'> & { id: number | null }> = await query(`SELECT u.id,
      COALESCE(NULLIF(u.fullName, N''), NULLIF(u.nicName, N''), u.login) AS name, u.email,
      CAST(CASE WHEN r.userId IS NULL THEN 0 ELSE 1 END AS BIT) AS selected
      FROM Task t
      LEFT JOIN [Users] u ON ${taskEmailAccess('u.id')} AND ${deliverableTaskEmail}
      LEFT JOIN dbo.TaskEmailRecipient r ON r.taskId = t.id AND r.userId = u.id
      WHERE t.id = @taskId AND ${taskEmailAccess('@actorId')}
      ORDER BY name, u.id`, { taskId, actorId });
    if (!rows.length) return { error: taskUnavailable };
    return { recipients: rows.filter((row): row is RecipientOption => row.id !== null) };
  } catch {
    return { error: 'Не удалось загрузить получателей.' };
  }
}

export async function saveTaskEmailSettings(taskId: number, userIds: number[]) {
  try {
    const actorId = await requireApprovedUser();
    if (!validId(taskId) || !Array.isArray(userIds) || !userIds.every(validId)) {
      return { error: 'Некорректный список получателей.' };
    }
    if (!await taskEmailConfigured()) return { error: notConfigured };

    const [result] = await query(`SET XACT_ABORT ON;
      BEGIN TRY
        BEGIN TRANSACTION;
        DECLARE @status VARCHAR(12) = 'unavailable';
        IF EXISTS (SELECT 1 FROM Task t WITH (UPDLOCK, HOLDLOCK)
          WHERE t.id = @taskId AND ${taskEmailAccess('@actorId')})
        BEGIN
          DECLARE @requested TABLE (userId INT PRIMARY KEY);
          INSERT INTO @requested SELECT userId FROM OPENJSON(@userIds) WITH (userId INT '$');

          IF NOT EXISTS (
            SELECT 1 FROM @requested requested WHERE NOT EXISTS (
              SELECT 1 FROM Task t JOIN [Users] u ON u.id = requested.userId
              WHERE t.id = @taskId AND ${taskEmailAccess('u.id')} AND ${deliverableTaskEmail}
            )
          )
          BEGIN
            DELETE FROM dbo.TaskEmailRecipient WHERE taskId = @taskId;
            INSERT INTO dbo.TaskEmailRecipient (taskId, userId) SELECT @taskId, userId FROM @requested;
            SET @status = 'saved';
          END
          ELSE SET @status = 'invalid';
        END
        COMMIT TRANSACTION;
        SELECT @status AS status;
      END TRY
      BEGIN CATCH
        IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
        THROW;
      END CATCH;`, { taskId, actorId, userIds: JSON.stringify(Array.from(new Set(userIds))) });

    if (result?.status === 'saved') return { success: true };
    if (result?.status === 'invalid') return { error: 'Доступ одного из получателей изменился. Откройте настройки заново.' };
    return { error: taskUnavailable };
  } catch (error) {
    console.error('Ошибка сохранения получателей задачи', { taskId, error });
    return { error: 'Не удалось сохранить получателей.' };
  }
}

export async function askTaskQuestion(taskId: number, question: string) {
  try {
    const actorId = await requireApprovedUser();
    if (!validId(taskId)) return { error: taskUnavailable };
    if (typeof question !== 'string' || !question.trim() || question.trim().length > 1000) {
      return { error: 'Введите вопрос длиной до 1000 символов.' };
    }
    if (!await taskEmailConfigured()) return { error: notConfigured };

    const recipients = await getTaskEmailRecipients(taskId, actorId);
    if (!recipients.length) return { error: 'У задачи нет получателей, которым доступна отправка.' };
    const text = question.trim();
    await addTaskAction(taskId, `Вопрос: ${text}`, actorId);

    try {
      const currentRecipients = await getTaskEmailRecipients(taskId, actorId);
      const { sent, failed } = await deliverTaskEmail(currentRecipients, taskId, 'Новый вопрос', text);
      return { saved: true, sent, failed };
    } catch (error) {
      console.error('Вопрос сохранён, но отправка письма не завершена', { taskId, error });
      return { saved: true, sent: 0, failed: recipients.length };
    }
  } catch (error) {
    console.error('Ошибка отправки вопроса по задаче', { taskId, error });
    return { error: 'Не удалось задать вопрос.' };
  }
}
