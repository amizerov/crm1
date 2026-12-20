import { after } from 'next/server';
import { query } from '@/db/connect';
import { sendEmail, type EmailAttachment } from '@/lib/email';
import { taskAccessCondition as taskEmailAccess } from './taskAccess';
import { renderTaskEmail, type TaskCommentEmailDetails } from './taskEmailTemplate';
import { taskBoardPath } from '@/lib/taskLinks';

export { taskEmailAccess };

export const deliverableTaskEmail = `
  u.IsDeleted = 0 AND u.isVerified = 1 AND (u.isAprooved = 1 OR u.id = 1) AND NULLIF(LTRIM(RTRIM(u.email)), N'') IS NOT NULL
`;

export async function taskEmailConfigured() {
  const [result] = await query("SELECT OBJECT_ID(N'dbo.TaskEmailRecipient', N'U') AS tableId");
  return Boolean(result?.tableId);
}

type StatusChange = { oldStatusId: number | null; newStatusId: number | null };
type TaskEmailRecipient = { taskName: string; email: string };

export async function getTaskEmailRecipients(taskId: number, actorId: number): Promise<TaskEmailRecipient[]> {
  return query(`SELECT t.taskName, u.email
    FROM Task t
    JOIN dbo.TaskEmailRecipient r ON r.taskId = t.id
    JOIN [Users] u ON u.id = r.userId
    WHERE t.id = @taskId AND ${taskEmailAccess('@actorId')}
      AND ${taskEmailAccess('u.id')} AND ${deliverableTaskEmail}`, { taskId, actorId });
}

export async function deliverTaskEmail(recipients: TaskEmailRecipient[], taskId: number, subject: string, message: string,
  details?: TaskCommentEmailDetails, attachments?: EmailAttachment[]) {
  const addresses = new Map<string, string>();
  for (const recipient of recipients) {
    const email = recipient.email.trim();
    if (/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email)) {
      addresses.set(email.toLowerCase(), email);
    }
  }
  const taskName = recipients[0]?.taskName || '';
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, '');
  const taskUrl = baseUrl ? `${baseUrl}${taskBoardPath(taskId)}` : undefined;
  const link = taskUrl ? `\n\nОткрыть задачу: ${taskUrl}` : '';
  const html = renderTaskEmail({ taskId, taskName, subject, message, taskUrl, details });
  const results = await Promise.allSettled(Array.from(addresses.values(), email =>
    sendEmail(email, `[TMS] Задача №${taskId}: ${subject}`, html, `Задача (${taskId}): ${taskName}\n\n${message}${link}`, attachments)
  ));
  const sent = results.filter(result => result.status === 'fulfilled' && result.value.success).length;
  return { sent, failed: results.length - sent };
}

export function notifyTaskStatusChange(taskId: number, actorId: number, change?: StatusChange) {
  if (!change || change.oldStatusId === change.newStatusId) return;

  after(async () => {
    try {
      if (!await taskEmailConfigured()) return;
      const recipients = await getTaskEmailRecipients(taskId, actorId);
      if (!recipients.length) return;
      const [statuses] = await query(`SELECT
        (SELECT status FROM StatusTask WHERE id = @oldStatusId) AS oldStatus,
        (SELECT status FROM StatusTask WHERE id = @newStatusId) AS newStatus`, change);
      const previous = statuses?.oldStatus || 'Без статуса';
      const next = statuses?.newStatus || 'Без статуса';
      const result = await deliverTaskEmail(recipients, taskId, 'Изменён статус', `Статус изменён: ${previous} → ${next}.`);
      if (result.failed) console.error('Не доставлены уведомления о статусе задачи', { taskId, failed: result.failed });
    } catch (error) {
      console.error('Не удалось отправить уведомления о статусе задачи', { taskId, error });
    }
  });
}
