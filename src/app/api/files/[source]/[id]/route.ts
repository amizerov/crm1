import { getSession } from '@/lib/session';
import { query } from '@/db/connect';
import { open, realpath } from 'fs/promises';
import path from 'path';
import { Readable } from 'stream';
import { projectDocumentTokenPattern, projectDocumentUrlPrefix } from '@/app/tasks/views/project/documentPath';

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

function fileHeaders(request: Request, originalName: string, size: number | string) {
  const name = path.basename(originalName).replace(/[\r\n\0]/g, '');
  const mimeType = previewType(name);
  const download = new URL(request.url).searchParams.get('download') === '1' || !mimeType;
  const encodedName = encodeURIComponent(name).replace(/['()*]/g, char => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
  return {
    ...privateHeaders,
    'Content-Type': mimeType || 'application/octet-stream',
    'Content-Length': String(size),
    'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="file"; filename*=UTF-8''${encodedName}`,
  };
}

export async function GET(request: Request, context: Context) {
  try {
    const session = await getSession();
    if (!session.isLoggedIn || !session.userId) return new Response(null, { status: 401, headers: privateHeaders });
    const { source, id } = await context.params;
    const byToken = source === 'project' && projectDocumentTokenPattern.test(id);
    const byId = /^[1-9]\d*$/.test(id) && Number(id) <= 2147483647;
    if (!['task', 'project'].includes(source) || (!byId && !byToken)) {
      return new Response(null, { status: 400, headers: privateHeaders });
    }

    const documentQuery = source === 'task'
      ? `SELECT d.id, d.filePath, d.originalName, t.projectId, DATALENGTH(d.fileContent) AS contentSize
         FROM TaskDocuments d INNER JOIN Task t ON t.id = d.taskId WHERE d.id = @id`
      : `SELECT d.id, d.filePath, d.originalName, d.project_id AS projectId, DATALENGTH(d.fileContent) AS contentSize
         FROM ProjectDocuments d WHERE ${byToken ? 'd.filePath = @filePath' : 'd.id = @id'}`;
    const files = await query(documentQuery, byToken ? { filePath: `${projectDocumentUrlPrefix}${id}` } : { id: Number(id) });
    if (!files.length) return new Response(null, { status: 404, headers: privateHeaders });
    const file = files[0];

    // Same project membership rules as the project details page. Check on every request.
    const access = await query(`SELECT p.id FROM Project p WHERE p.id = @projectId AND (
      EXISTS (SELECT 1 FROM Company c WHERE c.id = p.companyId AND c.ownerId = @userId)
      OR EXISTS (SELECT 1 FROM Project_Employee pe INNER JOIN Employee e ON e.id = pe.employeeId
        WHERE pe.projectId = p.id AND e.companyId = p.companyId AND e.userId = @userId)
    )`, { projectId: file.projectId, userId: session.userId });
    if (!access.length) return new Response(null, { status: 404, headers: privateHeaders });

    if (file.contentSize != null) {
      const headers = fileHeaders(request, file.originalName || 'file', file.contentSize);
      if (request.method === 'HEAD') return new Response(null, { headers });
      const contentQuery = source === 'task'
        ? `SELECT d.fileContent FROM TaskDocuments d
           JOIN Task t ON t.id = d.taskId WHERE d.id = @id AND t.projectId = @projectId`
        : 'SELECT fileContent FROM ProjectDocuments WHERE id = @id AND project_id = @projectId';
      const [stored] = await query(contentQuery, {
        id: file.id,
        projectId: file.projectId,
      });
      if (!Buffer.isBuffer(stored?.fileContent)) return new Response(null, { status: 404, headers: privateHeaders });
      return new Response(new Uint8Array(stored.fileContent), { headers });
    }

    if (typeof file.filePath !== 'string' || /[\\\0]/.test(file.filePath)) {
      return new Response(null, { status: 404, headers: privateHeaders });
    }
    const storage = file.filePath.startsWith('/media/') ? 'media'
      : source === 'task' && /^\/uploads\/tasks\/[^/]+$/.test(file.filePath) ? 'uploads/tasks' : null;
    if (!storage) return new Response(null, { status: 404, headers: privateHeaders });
    const root = path.resolve(process.cwd(), 'public', storage);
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
      const headers = fileHeaders(request, file.originalName || resolvedFile, info.size);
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
