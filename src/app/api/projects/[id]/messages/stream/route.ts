import { getCurrentUser } from '@/app/(auth)/actions/login';
import { query } from '@/db/connect';
import { projectAccessCondition } from '@/app/tasks/views/project/projectAccess';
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
  let cleanup: () => void = () => {};

  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode(formatEvent('connected', { projectId })));
      const unsubscribe = subscribeProjectMessages(projectId, currentUser.id, event => {
        controller.enqueue(encoder.encode(formatEvent(event.type, event)));
      });
      const heartbeatId = setInterval(() => {
        controller.enqueue(encoder.encode(': keep-alive\n\n'));
      }, 25000);
      const abort = () => {
        cleanup();
        controller.close();
      };
      cleanup = () => {
        unsubscribe();
        clearInterval(heartbeatId);
        request.signal.removeEventListener('abort', abort);
      };
      if (request.signal.aborted) abort();
      else request.signal.addEventListener('abort', abort, { once: true });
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
    notifyProjectTyping(projectId, currentUser.id, name, body.typing);
  } else {
    notifyProjectMessagesChanged(projectId);
  }

  return Response.json({ success: true });
}
