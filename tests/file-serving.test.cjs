const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Readable } = require('node:stream');
const ts = require('typescript');

function load(file, dependencies = {}) {
  const compiled = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  }).outputText;
  const exports = {};
  new Function('require', 'exports', compiled)(name => dependencies[name] || require(name), exports);
  return exports;
}

function fixture(options = {}) {
  const calls = [];
  let available = options.available !== false;
  let reads = 0;
  let closes = 0;
  const dependencies = {
    '@/app/tasks/views/project/documentPath': load('src/app/tasks/views/project/documentPath.ts'),
    '@/lib/session': { getSession: async () => ({ isLoggedIn: options.signedIn !== false, userId: 7 }) },
    '@/db/connect': { query: async (sql, params) => {
      calls.push({ sql, params });
      if (sql.includes('FROM Project p')) return options.denied ? [] : [{ id: 3 }];
      if (sql.startsWith('SELECT fileContent') || sql.startsWith('SELECT d.fileContent')) {
        return [{ fileContent: options.content }];
      }
      if (options.content) return [{ id: 5, projectId: 3, originalName: 'file.pdf', contentSize: options.content.length }];
      return options.noRecord ? [] : [{ filePath: options.filePath || '/media/p3/t22/Регионы.xml', originalName: options.name || 'Регионы.xml', projectId: 3 }];
    } },
    'fs/promises': {
      realpath: async file => {
        reads++;
        if (!available) throw Object.assign(new Error('Missing'), { code: 'ENOENT' });
        if (options.symlinkOutside && file.endsWith('.xml')) return path.resolve(process.cwd(), '.env');
        return file;
      },
      open: async () => ({
        stat: async () => ({ size: 5, isFile: () => !options.directory }),
        close: async () => { closes++; },
        createReadStream: () => Readable.from([Buffer.from('hello')]),
      }),
    },
  };
  const route = load('src/app/api/files/[source]/[id]/route.ts', dependencies);
  return {
    calls, get reads() { return reads; }, get closes() { return closes; },
    available: value => { available = value; },
    request: (source = 'task', id = '12', download = false, method = 'GET') => route[method](
      new Request(`https://crm.test/api/files/${source}/${id}${download ? '?download=1' : ''}`, { method }),
      { params: Promise.resolve({ source, id }) },
    ),
  };
}

test('streams Cyrillic XML as plain text with private headers and UTF-8 filename', async () => {
  const f = fixture();
  const response = await f.request();
  assert.equal(response.status, 200);
  assert.equal(await response.text(), 'hello');
  assert.match(response.headers.get('Content-Type'), /^text\/plain/);
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.match(response.headers.get('Content-Disposition'), /^inline;/);
  assert.ok(response.headers.get('Content-Disposition').includes(encodeURIComponent('Регионы.xml')));
  assert.deepEqual(f.calls[1].params, { projectId: 3, userId: 7 });
  assert.match(f.calls[1].sql, /Project_Employee/);
  assert.match(f.calls[1].sql, /ownerId = @userId/);
});

test('download uses attachment; project source uses ProjectDocuments', async () => {
  const f = fixture();
  const response = await f.request('project', '5', true);
  assert.match(f.calls[0].sql, /ProjectDocuments/);
  assert.match(response.headers.get('Content-Disposition'), /^attachment;/);
  assert.equal(await response.text(), 'hello');
});

test('new file is available on next request without process restart', async () => {
  const f = fixture({ available: false });
  assert.equal((await f.request()).status, 404);
  f.available(true);
  const response = await f.request();
  assert.equal(response.status, 200);
  assert.equal(await response.text(), 'hello');
});

test('anonymous or unapproved session does not query metadata or touch disk', async () => {
  const f = fixture({ signedIn: false });
  assert.equal((await f.request()).status, 401);
  assert.equal(f.calls.length, 0);
  assert.equal(f.reads, 0);
});

test('missing document and inaccessible project do not read disk', async () => {
  for (const options of [{ noRecord: true }, { denied: true }]) {
    const f = fixture(options);
    assert.equal((await f.request()).status, 404);
    assert.equal(f.reads, 0);
  }
});

test('invalid IDs and sources are rejected before querying documents', async () => {
  for (const [source, id] of [['other', '1'], ['task', '-1'], ['task', '1 OR 1=1'], ['task', '0'], ['task', '9007199254740993']]) {
    const f = fixture();
    assert.equal((await f.request(source, id)).status, 400);
    assert.equal(f.calls.length, 0);
  }
});

test('traversal paths and symlinks outside media cannot be served', async () => {
  for (const options of [{ filePath: '/media/../../../.env' }, { filePath: '/media/..\\.env' }, { filePath: '/screenshots/test.png' }, { symlinkOutside: true }]) {
    const f = fixture(options);
    assert.equal((await f.request()).status, 404);
  }
});

test('active and unknown types are always attachments', async () => {
  for (const name of ['page.html', 'image.svg', 'program.exe']) {
    const response = await fixture({ name }).request();
    assert.match(response.headers.get('Content-Disposition'), /^attachment;/);
    assert.equal(response.headers.get('Content-Type'), 'application/octet-stream');
    await response.text();
  }
});

test('HEAD returns file headers without starting a stream and closes the handle', async () => {
  const f = fixture();
  const response = await f.request('task', '1', false, 'HEAD');
  assert.equal(response.status, 200);
  assert.equal(await response.text(), '');
  assert.equal(response.headers.get('Content-Length'), '5');
  assert.equal(f.closes, 1);
});

test('database attachments use the protected download route and never read disk', async () => {
  const token = '44444444-4444-4444-8444-444444444444';
  const content = Buffer.from([0, 1, 128, 255]);
  const file = fixture({ content });
  const response = await file.request('project', token, true);
  assert.equal(response.status, 200);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), content);
  assert.equal(response.headers.get('Content-Length'), '4');
  assert.match(response.headers.get('Content-Disposition'), /^attachment;/);
  assert.deepEqual(file.calls[0].params, { filePath: `/api/files/project/${token}` });
  assert.deepEqual(file.calls[2].params, { id: 5, projectId: 3 });
  assert.equal(file.reads, 0);

  const head = fixture({ content });
  assert.equal((await head.request('project', '5', false, 'HEAD')).headers.get('Content-Length'), '4');
  assert.equal(head.calls.length, 2);
  assert.equal(head.reads, 0);

  const denied = fixture({ content, denied: true });
  assert.equal((await denied.request('project', token)).status, 404);
  assert.equal(denied.calls.length, 2);
  assert.equal(denied.reads, 0);
});

test('task files are served from SQL on a server with no local copy', async () => {
  const content = Buffer.from([255, 0, 3]);
  const file = fixture({ content, available: false });
  const response = await file.request('task', '1036', true);
  assert.equal(response.status, 200);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), content);
  assert.match(file.calls[2].sql, /FROM TaskDocuments d/);
  assert.equal(file.reads, 0);

  const oldFile = fixture({ filePath: '/uploads/tasks/old.pdf', name: 'old.pdf' });
  assert.equal(await (await oldFile.request()).text(), 'hello');
});
