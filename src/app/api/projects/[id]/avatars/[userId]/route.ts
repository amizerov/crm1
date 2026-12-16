import { readFile } from 'node:fs/promises';
import { query } from '@/db/connect';
import { getSession } from '@/lib/session';
import { avatarPath } from '@/lib/profileAvatar';
import { projectAccessCondition } from '@/app/tasks/views/project/projectAccess';

type Context = { params: Promise<{ id: string; userId: string }> };
const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };

export async function GET(_request: Request, { params }: Context) {
  const session = await getSession();
  if (!session.isLoggedIn || !session.userId) return new Response(null, { status: 401, headers });
  const { id, userId } = await params;
  const projectId = Number(id);
  const authorId = Number(userId);
  if (![projectId, authorId].every(value => Number.isInteger(value) && value > 0 && value <= 2147483647)) {
    return new Response(null, { status: 404, headers });
  }

  const [allowed] = await query(`SELECT p.id FROM Project p
    WHERE p.id = @projectId AND ${projectAccessCondition('@userId')}
      AND (
        p.userId = @authorId
        OR EXISTS (SELECT 1 FROM ProjectActions pa WHERE pa.project_id = p.id AND pa.user_id = @authorId)
        OR EXISTS (SELECT 1 FROM [Users] u WHERE u.id = @authorId AND ${projectAccessCondition('u.id')})
      )`,
  { projectId, userId: session.userId, authorId });
  if (!allowed) return new Response(null, { status: 404, headers });

  try {
    const file = await readFile(avatarPath(authorId));
    return new Response(new Uint8Array(file), { headers: { ...headers, 'Content-Type': 'image/webp' } });
  } catch (error) {
    const status = (error as NodeJS.ErrnoException).code === 'ENOENT' ? 404 : 500;
    return new Response(null, { status, headers });
  }
}
