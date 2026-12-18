import { getTasks } from '@/app/tasks/actions/getTasks';
import { getTaskDependencies } from '@/app/tasks/actions/taskDependencies';
import { getSession } from '@/lib/session';

export async function GET(request: Request) {
  const headers = { 'Cache-Control': 'private, no-store' };
  const session = await getSession();
  if (!session.isLoggedIn || !session.userId) {
    return new Response(null, { status: 401, headers });
  }

  const search = new URL(request.url).searchParams;
  const companyId = Number(search.get('companyId') ?? 0);
  const projectId = Number(search.get('projectId') ?? 0);
  if ([companyId, projectId].some(id => !Number.isInteger(id) || id < 0 || id > 2147483647)) {
    return new Response(null, { status: 400, headers });
  }

  const [tasks, expandedTasks, dependencies] = await Promise.all([
    getTasks(undefined, companyId || undefined),
    search.get('includeHidden') === 'true'
      ? getTasks(undefined, companyId || undefined, true)
      : undefined,
    projectId ? getTaskDependencies(projectId) : undefined,
  ]);
  return Response.json({ tasks, expandedTasks, dependencies }, { headers });
}
