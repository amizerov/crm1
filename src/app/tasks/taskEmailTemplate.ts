export type TaskCommentEmailDetails = {
  projectName: string;
  creatorName: string;
  executorName: string;
  commentAuthorName: string;
  senderName?: string;
  comment: string;
};

type TaskEmailContent = {
  taskId: number;
  taskName: string;
  subject: string;
  message: string;
  taskUrl?: string;
  details?: TaskCommentEmailDetails;
};

function escapeHtml(text: string) {
  return text.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
}

function paragraphs(text: string) {
  return text.replace(/\r\n?/g, '\n').split(/\n{2,}/).map(paragraph =>
    `<p style="margin:0 0 16px;font-size:15px;line-height:1.75;color:#334155;word-break:break-word;">${escapeHtml(paragraph).replace(/\n/g, '<br>')}</p>`
  ).join('');
}

function safeLink(url?: string) {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? escapeHtml(parsed.href) : null;
  } catch { return null; }
}

function field(label: string, value: string) {
  return `<td class="email-field" width="50%" valign="top" style="padding:12px 16px;word-break:break-word;">
    <div style="font-size:11px;line-height:1.5;color:#64748b;margin-bottom:4px;">${label}</div>
    <div style="font-size:14px;line-height:1.6;color:#0f172a;font-weight:600;">${escapeHtml(value)}</div>
  </td>`;
}

export function renderTaskEmail({ taskId, taskName, subject, message, taskUrl, details }: TaskEmailContent) {
  const link = safeLink(taskUrl);
  return `<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(`Задача (${taskId}): ${taskName}`)}</title>
<style>@media only screen and (max-width:520px){.email-padding{padding:20px!important}.email-field{display:block!important;width:auto!important}.email-shell{padding:16px 8px!important}}</style>
</head><body style="margin:0;padding:0;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f1f5f9;"><tr><td class="email-shell" align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:680px;">
<tr><td style="padding:0 8px 18px;font-family:Arial,Helvetica,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr>
    <td style="font-size:24px;line-height:1.2;font-weight:800;letter-spacing:-1px;color:#1d4ed8;">CRM1</td>
    <td align="right" style="font-size:12px;color:#64748b;">Уведомление по задаче</td>
  </tr></table>
</td></tr>
<tr><td style="background:#ffffff;border:1px solid #d5deeb;border-radius:12px;overflow:hidden;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
    <tr><td class="email-padding" style="padding:28px 32px 24px;border-bottom:1px solid #e2e8f0;">
      <span style="display:inline-block;padding:5px 10px;background:#eff6ff;border:1px solid #dbeafe;border-radius:6px;color:#1d4ed8;font-size:12px;font-weight:600;">${escapeHtml(subject)}</span>
      <h1 style="margin:16px 0 0;font-size:23px;line-height:1.4;font-weight:700;color:#0f172a;word-break:break-word;">${escapeHtml(`Задача (${taskId}): ${taskName}`)}</h1>
      ${details ? `<p style="margin:10px 0 0;font-size:13px;line-height:1.6;color:#64748b;">Проект: <span style="color:#334155;">${escapeHtml(details.projectName)}</span></p>` : ''}
    </td></tr>
    ${details ? `<tr><td class="email-padding" style="padding:20px 32px 0;">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;">
        <tr>${field('Постановщик', details.creatorName)}${field('Исполнитель', details.executorName)}</tr>
        <tr>${field('Автор комментария', details.commentAuthorName)}${details.senderName ? field('Отправил', details.senderName) : '<td></td>'}</tr>
      </table>
    </td></tr>` : ''}
    <tr><td class="email-padding" style="padding:24px 32px 12px;">
      ${details ? '<h2 style="margin:0 0 14px;font-size:14px;font-weight:700;color:#0f172a;">Комментарий</h2>' : ''}
      ${paragraphs(details?.comment ?? message)}
    </td></tr>
    ${details ? `<tr><td class="email-padding" style="padding:0 32px 24px;">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #bfdbfe;border-left:3px solid #2563eb;border-radius:6px;background:#eff6ff;">
        <tr><td style="padding:14px 16px;">
          <div style="margin-bottom:5px;font-size:14px;line-height:1.5;font-weight:700;color:#1e40af;">Ответ — в CRM1</div>
          <div style="font-size:13px;line-height:1.7;color:#334155;">Ответьте в разделе <strong>«Действия»</strong> по задаче в CRM1.<br>На это письмо отвечать не нужно.</div>
        </td></tr>
      </table>
    </td></tr>` : ''}
    ${link ? `<tr><td class="email-padding" style="padding:0 32px 28px;">
      <table role="presentation" cellspacing="0" cellpadding="0"><tr><td align="center" bgcolor="#2563eb" style="border-radius:6px;">
        <a href="${link}" style="display:inline-block;padding:13px 22px;border:1px solid #2563eb;border-radius:6px;color:#ffffff;font-size:14px;font-weight:600;line-height:1.4;text-decoration:none;">Открыть задачу &rarr;</a>
      </td></tr></table>
    </td></tr>` : ''}
  </table>
</td></tr>
<tr><td align="center" style="padding:16px 12px;font-size:11px;line-height:1.7;color:#94a3b8;">CRM1 &middot; Задачи и работа команды</td></tr>
</table></td></tr></table></body></html>`;
}
