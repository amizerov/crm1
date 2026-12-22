import { randomUUID } from 'node:crypto';
import { getCurrentUser } from '@/app/(auth)/actions/login';
import { query } from '@/db/connect';
import { projectAccessCondition } from '@/app/tasks/views/project/projectAccess';
import { refreshProjectChatPresence, removeProjectChatPresence } from '@/lib/projectChatPresence';
import {
  notifyProjectMessagesChanged,
  notifyProjectTyping,
  subscribeProjectMessages
} from '@/lib/projectMessageEvents';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

function formatEvent(eventName: string, data: unknown) {
  return `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`;
}

function getProjectIdFromRequest(request: Request) {
  const url = new URL(request.url);
  return Number(url.pathname.split('/')[3]);
}

async function canAccessProject(projectId: number, userId: number) {
  const [project] = await query(`SELECT p.id FROM Project p
    WHERE p.id = @projectId AND ${projectAccessCondition('@userId')}`, { projectId, userId });
  return Boolean(project);
}

export async function GET(request: Request) {
  const currentUser = await getCurrentUser();

  if (!currentUser) {
    return new Response('Unauthorized', { status: 401 });
  }

  const projectId = getProjectIdFromRequest(request);

  if (!Number.isInteger(projectId) || projectId <= 0 || projectId > 2147483647) {
    return new Response('Invalid project id', { status: 400 });
  }

  if (!await canAccessProject(projectId, currentUser.id)) return new Response(null, { status: 404 });

  const encoder = new TextEncoder();
  const connectionId = randomUUID();
  let cleanup: () => void = () => {};

  const stream = new ReadableStream({
    start(controller) {
      let closed = false;
      let pending: Promise<void> | undefined;
      let presenceFailed = false;

      controller.enqueue(encoder.encode(formatEvent('connected', { projectId })));
      const unsubscribe = subscribeProjectMessages(projectId, event => {
        controller.enqueue(encoder.encode(formatEvent(event.type, event)));
      });

      const refreshPresence = () => {
        if (closed || pending) return;
        pending = refreshProjectChatPresence(projectId, currentUser.id, connectionId)
          .then(onlineUserIds => {
            if (closed) return;
            presenceFailed = false;
            if (!onlineUserIds.includes(currentUser.id)) {
              abort();
              return;
            }
            controller.enqueue(encoder.encode(formatEvent('presence', { onlineUserIds })));
          })
          .catch(error => {
            if (closed || presenceFailed) return;
            presenceFailed = true;
            console.error('Ошибка обновления статусов обсуждения:', error);
            controller.enqueue(encoder.encode(formatEvent('presence', { onlineUserIds: null })));
          })
          .finally(() => { pending = undefined; });
      };

      const heartbeatId = setInterval(() => {
        controller.enqueue(encoder.encode(': keep-alive\n\n'));
        refreshPresence();
      }, 12000);
      const abort = () => {
        cleanup();
        controller.close();
      };
      cleanup = () => {
        if (closed) return;
        closed = true;
        unsubscribe();
        clearInterval(heartbeatId);
        request.signal.removeEventListener('abort', abort);
        void Promise.resolve(pending)
          .then(() => removeProjectChatPresence(projectId, connectionId))
          .catch(error => {
            if (!presenceFailed) console.error('Ошибка закрытия статуса обсуждения:', error);
          });
      };
      if (request.signal.aborted) abort();
      else {
        request.signal.addEventListener('abort', abort, { once: true });
        refreshPresence();
      }
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}

export async function POST(request: Request) {
  const currentUser = await getCurrentUser();

  if (!currentUser) {
    return Response.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }

  const projectId = getProjectIdFromRequest(request);

  if (!Number.isInteger(projectId) || projectId <= 0 || projectId > 2147483647) {
    return Response.json({ success: false, message: 'Invalid project id' }, { status: 400 });
  }

  if (!await canAccessProject(projectId, currentUser.id)) return new Response(null, { status: 404 });
  if (request.headers.get('content-type')?.includes('application/json')) {
    const body = await request.json().catch(() => null);
    if (typeof body?.typing !== 'boolean') return new Response(null, { status: 400 });
    const name = currentUser.nicName?.trim() || currentUser.fullName?.trim() || currentUser.login;
    if (body.discussionId === undefined) {
      notifyProjectTyping(projectId, currentUser.id, name, body.typing);
    } else {
      const discussionId = body.discussionId;
      if (!Number.isInteger(discussionId) || discussionId < 1 || discussionId > 2147483647) {
        return new Response(null, { status: 400 });
      }
      const [discussion] = await query(`
        SELECT id FROM ProjectDiscussion WHERE id = @discussionId AND projectId = @projectId
      `, { discussionId, projectId });
      if (!discussion) return new Response(null, { status: 404 });
      notifyProjectTyping(projectId, currentUser.id, name, body.typing, discussionId);
    }
  } else {
    notifyProjectMessagesChanged(projectId);
  }

  return Response.json({ success: true });
}
