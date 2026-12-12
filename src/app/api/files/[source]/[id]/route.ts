import { getSession } from '@/lib/session';
import { query } from '@/db/connect';
import { open, realpath } from 'fs/promises';
import path from 'path';
import { Readable } from 'stream';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const privateHeaders = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "sandbox; default-src 'none'",
};

function isInside(root: string, file: string) {
  const relative = path.relative(root, file);
  return relative !== '' && !relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative);
}

// Only passive formats are previewed; XML/JSON/code are displayed as plain text.
function previewType(name: string) {
  const extension = path.extname(name).toLowerCase();
  const types: Record<string, string> = {
    '.pdf': 'application/pdf', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
    '.png': 'image/png', '.gif': 'image/gif', '.webp': 'image/webp',
    '.txt': 'text/plain; charset=utf-8', '.csv': 'text/plain; charset=utf-8',
    '.xml': 'text/plain; charset=utf-8', '.json': 'text/plain; charset=utf-8',
  };
  return types[extension];
}

type Context = { params: Promise<{ source: string; id: string }> };

export async function GET(request: Request, context: Context) {
  try {
    const session = await getSession();
    if (!session.isLoggedIn || !session.userId) return new Response(null, { status: 401, headers: privateHeaders });
    const { source, id } = await context.params;
    if (!['task', 'project'].includes(source) || !/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) {
      return new Response(null, { status: 400, headers: privateHeaders });
    }

    const documentQuery = source === 'task'
      ? 'SELECT d.filePath, d.originalName, t.projectId FROM TaskDocuments d INNER JOIN Task t ON t.id = d.taskId WHERE d.id = @id'
      : 'SELECT d.filePath, d.originalName, d.project_id AS projectId FROM ProjectDocuments d WHERE d.id = @id';
    const files = await query(documentQuery, { id: Number(id) });
    if (!files.length) return new Response(null, { status: 404, headers: privateHeaders });
    const file = files[0];

    // Same project membership rules as the project details page. Check on every request.
    const access = await query(`SELECT p.id FROM Project p WHERE p.id = @projectId AND (
      EXISTS (SELECT 1 FROM Company c WHERE c.id = p.companyId AND c.ownerId = @userId)
      OR EXISTS (SELECT 1 FROM Project_Employee pe INNER JOIN Employee e ON e.id = pe.employeeId
        WHERE pe.projectId = p.id AND e.companyId = p.companyId AND e.userId = @userId)
    )`, { projectId: file.projectId, userId: session.userId });
    if (!access.length) return new Response(null, { status: 404, headers: privateHeaders });

    if (typeof file.filePath !== 'string' || !file.filePath.startsWith('/media/') || /[\\\0]/.test(file.filePath)) {
      return new Response(null, { status: 404, headers: privateHeaders });
    }
    const root = path.resolve(process.cwd(), 'public', 'media');
    const requestedPath = path.resolve(process.cwd(), 'public', `.${file.filePath}`);
    if (!isInside(root, requestedPath)) return new Response(null, { status: 404, headers: privateHeaders });
    const [resolvedRoot, resolvedFile] = await Promise.all([realpath(root), realpath(requestedPath)]);
    if (!isInside(resolvedRoot, resolvedFile)) return new Response(null, { status: 404, headers: privateHeaders });

    const handle = await open(resolvedFile, 'r');
    try {
      const info = await handle.stat();
      if (!info.isFile()) {
        await handle.close();
        return new Response(null, { status: 404, headers: privateHeaders });
      }
      const name = path.basename(String(file.originalName || resolvedFile)).replace(/[\r\n\0]/g, '');
      const mimeType = previewType(name);
      const download = new URL(request.url).searchParams.get('download') === '1' || !mimeType;
      const encodedName = encodeURIComponent(name).replace(/['()*]/g, char => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
      const headers = {
        ...privateHeaders,
        'Content-Type': mimeType || 'application/octet-stream',
        'Content-Length': String(info.size),
        'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="file"; filename*=UTF-8''${encodedName}`,
      };
      if (request.method === 'HEAD') { await handle.close(); return new Response(null, { headers }); }
      // Stream instead of buffering the entire file in memory. The stream closes the handle.
      return new Response(Readable.toWeb(handle.createReadStream()) as ReadableStream<Uint8Array>, { headers });
    } catch (error) {
      await handle.close();
      throw error;
    }
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === 'ENOENT' || code === 'ENOTDIR') return new Response(null, { status: 404, headers: privateHeaders });
    console.error('Ошибка выдачи файла:', error);
    return new Response(null, { status: 500, headers: privateHeaders });
  }
}

export async function HEAD(request: Request, context: Context) { return GET(request, context); }
