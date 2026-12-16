import { isProjectDocumentUrl } from './documentPath';

export interface DiscussionAttachment {
  name: string;
  path: string;
}

const ATTACHMENT_PREFIX = '__PROJECT_ATTACHMENT__';
const REPLY_PREFIX = '__PROJECT_REPLY__:';

export function parseMessageDescription(description: string) {
  const textLines: string[] = [];
  const attachments: DiscussionAttachment[] = [];
  let replyTo: number | null = null;

  for (const line of description.split('\n')) {
    if (line.startsWith(REPLY_PREFIX)) {
      const id = Number(line.slice(REPLY_PREFIX.length));
      if (Number.isInteger(id) && id > 0 && id <= 2147483647) {
        replyTo = id;
        continue;
      }
    }
    if (line.startsWith(ATTACHMENT_PREFIX)) {
      try {
        const attachment = JSON.parse(line.slice(ATTACHMENT_PREFIX.length));
        if (typeof attachment?.name === 'string' && typeof attachment?.path === 'string' &&
          (isProjectDocumentUrl(attachment.path) || (attachment.path.startsWith('/media/') && !/[\\\r\n]/.test(attachment.path)))) {
          attachments.push(attachment);
          continue;
        }
      } catch {
        // Keep malformed metadata visible as ordinary text.
      }
    }
    textLines.push(line);
  }

  return { text: textLines.join('\n').trim(), attachments, replyTo };
}

export function buildMessageDescription(text: string, attachments: DiscussionAttachment[], replyTo?: number | null) {
  return [
    text.trim(),
    ...attachments.map(attachment => `${ATTACHMENT_PREFIX}${JSON.stringify(attachment)}`),
    replyTo ? `${REPLY_PREFIX}${replyTo}` : '',
  ].filter(Boolean).join('\n');
}

