import { getTasks } from '@/app/tasks/actions/getTasks';
import { getSession } from '@/lib/session';

export async function GET(request: Request) {
  const headers = { 'Cache-Control': 'private, no-store' };
  const session = await getSession();
  if (!session.isLoggedIn || !session.userId) {
    return new Response(null, { status: 401, headers });
  }

  const search = new URL(request.url).searchParams;
  const companyId = Number(search.get('companyId') ?? 0);
  if (!Number.isInteger(companyId) || companyId < 0 || companyId > 2147483647) {
    return new Response(null, { status: 400, headers });
  }

  const [tasks, expandedTasks] = await Promise.all([
    getTasks(undefined, companyId || undefined),
    search.get('includeHidden') === 'true'
      ? getTasks(undefined, companyId || undefined, true)
      : undefined,
  ]);
  return Response.json({ tasks, expandedTasks }, { headers });
}
