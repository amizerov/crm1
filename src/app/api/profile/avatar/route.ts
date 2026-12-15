import { getSession } from '@/lib/session';
import { readFile } from 'fs/promises';
import { avatarPath } from '@/lib/profileAvatar';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const session = await getSession();
  const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
  if (!session.isLoggedIn || !session.userId) {
    return new Response(null, { status: 401, headers });
  }
  const target = new URL(request.url).searchParams.get('userId');
  const userId = target === null ? session.userId : Number(target);
  if (target !== null && (session.userId !== 1 || !/^\d+$/.test(target) ||
    !Number.isInteger(userId) || userId < 1 || userId > 2147483647)) {
    return new Response(null, { status: 404, headers });
  }

  try {
    const file = await readFile(avatarPath(userId));
    return new Response(new Uint8Array(file), {
      headers: { ...headers, 'Content-Type': 'image/webp' },
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return new Response(null, { status: 404, headers });
    }
    console.error('Ошибка чтения аватара:', error);
    return new Response(null, { status: 500, headers });
  }
}
