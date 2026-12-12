import { getSession } from '@/lib/session';
import { readFile } from 'fs/promises';
import path from 'path';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const session = await getSession();
  const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
  if (!session.isLoggedIn || !session.userId) {
    return new Response(null, { status: 401, headers });
  }

  try {
    const file = await readFile(path.join(process.cwd(), 'public', 'media', 'avatars', `user-${session.userId}.webp`));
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
