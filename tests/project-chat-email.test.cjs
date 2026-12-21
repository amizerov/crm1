const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

function load(file, dependencies = {}) {
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2017 },
  }).outputText;
  const exports = {};
  new Function('require', 'exports', code)(name => dependencies[name] || (name === '@/lib/projectPermissionSql' ? load('src/lib/projectPermissionSql.ts') : require(name)), exports);
  return exports;
}

function loadMessageContent() {
  return load('src/app/tasks/views/project/messageContent.ts', {
    './documentPath': load('src/app/tasks/views/project/documentPath.ts'),
  });
}

test('clipboard screenshots become image attachments while plain text stays native', async () => {
  const { clipboardImageFiles, isChatImageType } = load('src/app/tasks/views/project/chatImages.ts', {
    '@/lib/fileValidation': load('src/lib/fileValidation.ts'),
  });
  const screenshot = new File([Uint8Array.of(1, 2, 3)], '', { type: 'image/png' });
  const data = {
    files: [screenshot],
    items: [{ kind: 'file', type: 'image/png', getAsFile: () => screenshot }],
  };
  const [image, duplicate] = clipboardImageFiles(data);
  assert.equal(duplicate, undefined);
  assert.equal(image.type, 'image/png');
  assert.match(image.name, /\.png$/);
  assert.deepEqual(new Uint8Array(await image.arrayBuffer()), Uint8Array.of(1, 2, 3));
  assert.equal(clipboardImageFiles({ ...data, files: [] })[0].name, image.name);
  assert.deepEqual(clipboardImageFiles({ files: [], items: [{ kind: 'string', type: 'text/plain' }] }), []);
  assert.equal(isChatImageType('image/svg+xml'), false);
});

test('project uploads save metadata and binary content together after checking project access', async () => {
  const contents = Uint8Array.of(0, 1, 128, 255);
  let allowed = true;
  const { uploadProjectDocument } = load('src/app/tasks/views/project/actions/uploadDocument.ts', {
    '@/lib/requireApprovedUser': { requireApprovedUser: async () => 5 },
    '@/app/(auth)/actions/login': { getCurrentUser: async () => ({ id: 5 }) },
    '@/lib/fileValidation': { validateFileComprehensive: async () => ({ valid: true }), sanitizeFileName: name => name },
    '../projectAccess': load('src/app/tasks/views/project/projectAccess.ts'),
    '../documentPath': load('src/app/tasks/views/project/documentPath.ts'),
    '@/db/connect': { query: async (statement, params) => {
      assert.match(statement, /INSERT INTO ProjectDocuments[\s\S]*fileContent/);
      assert.match(statement, /e\.userId = @userId/);
      assert.equal(params.projectId, 7);
      assert.equal(params.userId, 5);
      assert.equal(params.fileSize, contents.length);
      assert.deepEqual(params.fileContent, Buffer.from(contents));
      return allowed ? [{ id: 42 }] : [];
    } },
  });
  const form = new FormData();
  form.append('file', new File([contents], 'Report.pdf', { type: 'application/pdf' }));

  const uploaded = await uploadProjectDocument(7, form);
  assert.equal(uploaded.success, true);
  assert.equal(uploaded.documentId, 42);
  const { isProjectDocumentUrl } = load('src/app/tasks/views/project/documentPath.ts');
  assert.ok(isProjectDocumentUrl(uploaded.filePath));
  allowed = false;
  assert.equal((await uploadProjectDocument(7, form)).success, false);
});

test('new project messages email permitted participants after saving, without exposing attachment paths', async () => {
  const callbacks = [];
  const sent = [];
  const saved = [];
  const imagePath = '/api/files/project/44444444-4444-4444-8444-444444444444';
  const otherProjectPath = '/api/files/project/55555555-5555-4555-8555-555555555555';
  const imageBytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR1sAAAAASUVORK5CYII=', 'base64');
  let canPost = true;
  const { addProjectMessage } = load('src/app/tasks/views/project/actions/getMessages.ts', {
    '@/lib/requireApprovedUser': { requireApprovedUser: async () => 1 },
    '@/app/(auth)/actions/login': { getCurrentUser: async () => ({ id: 1, nicName: 'Owner' }) },
    '@/lib/projectMessageEvents': { notifyProjectMessagesChanged: () => {} },
    '@/lib/userApproval': load('src/lib/userApproval.ts', { '@/db/connect': {} }),
    '../projectAccess': load('src/app/tasks/views/project/projectAccess.ts'),
    '../messageContent': loadMessageContent(),
    '../documentPath': load('src/app/tasks/views/project/documentPath.ts'),
    '@/lib/fileValidation': load('src/lib/fileValidation.ts'),
    'next/server': { after: callback => callbacks.push(callback) },
    '@/lib/email': { sendEmail: async (...mail) => { sent.push(mail); return { success: true }; } },
    '@/db/connect': { query: async (statement, params) => {
      assert.equal(params.projectId, 7);
      assert.match(statement, /Project_Employee/);
      assert.match(statement, /e\.companyId = p\.companyId/);
      if (statement.includes('INSERT INTO')) {
        assert.equal(params.userId, 1);
        assert.match(statement, /pa\.project_id = p\.id AND pa\.id = @replyTo/);
        saved.push(params);
        return canPost ? [{ id: 8 }] : [];
      }
      if (statement.includes('FROM OPENJSON(@pathsJson)')) {
        assert.deepEqual(JSON.parse(params.pathsJson), [imagePath, otherProjectPath]);
        assert.match(statement, /d\.project_id = @projectId/);
        assert.match(statement, /e\.userId = @userId/);
        assert.equal(params.userId, 1);
        assert.ok(JSON.parse(params.mimeTypesJson).includes('image/png'));
        assert.ok(!JSON.parse(params.mimeTypesJson).includes('image/svg+xml'));
        return [{ originalName: 'image.png', mimeType: 'image/png', fileContent: imageBytes }];
      }
      return [
        { projectName: 'Test project', email: 'owner@example.invalid', id: 1 },
        { projectName: 'Test project', email: 'member@example.invalid', id: 2, isAprooved: true, isVerified: null },
        { projectName: 'Test project', email: 'MEMBER@example.invalid', id: 3, isAprooved: true, isVerified: true },
        { projectName: 'Test project', email: 'blocked@example.invalid', id: 4, isAprooved: false, isVerified: true },
      ];
    } },
  });

  await addProjectMessage(7, 'Hello\n__PROJECT_ATTACHMENT__{"name":"Brief.pdf","path":"/media/internal.pdf"}', 6);
  assert.equal(saved[0].replyTo, 6);
  assert.equal(sent.length, 0);
  assert.equal(callbacks.length, 1);
  await callbacks[0]();
  assert.deepEqual(sent.map(mail => mail[0].toLowerCase()), ['owner@example.invalid', 'member@example.invalid']);
  assert.match(sent[0][3], /Owner[\s\S]*Hello[\s\S]*Brief\.pdf/);
  assert.doesNotMatch(sent[0][3], /\/media\/|__PROJECT_ATTACHMENT__|__PROJECT_REPLY__/);
  assert.equal(sent[0][2], '');

  const { buildMessageDescription } = loadMessageContent();
  await addProjectMessage(7, buildMessageDescription('<text>', [
    { name: 'image.png', path: imagePath },
    { name: 'foreign.png', path: otherProjectPath },
    { name: 'image.png', path: imagePath },
  ]), 6);
  await callbacks[1]();
  const [, subject, html, body, images] = sent[2];
  assert.equal(images.length, 1);
  assert.equal(images[0].filename, 'image.png');
  assert.equal(images[0].contentType, 'image/png');
  assert.deepEqual(images[0].content, imageBytes);
  assert.ok(html.includes('src="cid:' + images[0].cid + '"'));
  assert.match(html, /&lt;text&gt;/);
  assert.doesNotMatch(html + body, /\/api\/files\/project/);
  const transport = require('nodemailer').createTransport({ streamTransport: true, buffer: true });
  const { message } = await transport.sendMail({ subject, html, text: body, attachments: images });
  assert.match(message.toString(), /Content-Type: multipart\/related/);
  assert.match(message.toString(), /Content-Disposition: inline; filename=image\.png/);
  assert.ok(message.toString().includes(`Content-ID: <${images[0].cid}>`));

  canPost = false;
  await assert.rejects(addProjectMessage(7, 'Denied'), /недоступен/);
  assert.equal(callbacks.length, 2);
});

test('message text, attachments and reply references survive a round trip', () => {
  const { buildMessageDescription, parseMessageDescription } = loadMessageContent();
  const attachment = { name: 'Report.pdf', path: '/media/p7/report.pdf' };
  assert.deepEqual(parseMessageDescription(buildMessageDescription('Hello\nNext line', [attachment], 6)), {
    text: 'Hello\nNext line', attachments: [attachment], replyTo: 6,
  });
  assert.deepEqual(parseMessageDescription('Earlier message'), { text: 'Earlier message', attachments: [], replyTo: null });
  const stored = { name: 'Report.pdf', path: '/api/files/project/44444444-4444-4444-8444-444444444444' };
  assert.deepEqual(parseMessageDescription(buildMessageDescription('', [stored])).attachments, [stored]);
});

test('typing events require project access and use the authenticated identity', async () => {
  let allowed = false;
  const events = [];
  const { GET, POST } = load('src/app/api/projects/[id]/messages/stream/route.ts', {
    '@/app/(auth)/actions/login': { getCurrentUser: async () => ({ id: 5, nicName: 'Member' }) },
    '@/app/tasks/views/project/projectAccess': load('src/app/tasks/views/project/projectAccess.ts'),
    '@/lib/projectChatPresence': {},
    '@/db/connect': { query: async (statement, params) => {
      assert.match(statement, /e\.companyId = p\.companyId/);
      assert.deepEqual(params, { projectId: 7, userId: 5 });
      return allowed ? [{ id: 7 }] : [];
    } },
    '@/lib/projectMessageEvents': {
      notifyProjectTyping: (...args) => events.push(args),
    },
  });
  const url = 'http://localhost/api/projects/7/messages/stream';
  const typing = () => new Request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ typing: true, name: 'Spoofed', userId: 1 }),
  });
  assert.equal((await GET(new Request(url))).status, 404);
  assert.equal((await POST(typing())).status, 404);
  assert.deepEqual(events, []);
  allowed = true;
  assert.equal((await POST(typing())).status, 200);
  assert.deepEqual(events, [[7, 5, 'Member', true]]);
});

test('independent chat servers share presence, scoped by project and connection', { timeout: 5000 }, async t => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const rows = new Map();
  const access = load('src/app/tasks/views/project/projectAccess.ts');
  const query = async (statement, { projectId, connectionId, userId }) => {
    if (statement.includes('INSERT INTO dbo.ProjectChatPresence')) {
      assert.match(statement, /DATEADD\(SECOND, 45, @now\)/);
      assert.match(statement, /WHERE projectId = @projectId AND expiresAt > @now/);
      rows.set(connectionId, { projectId, userId });
      return [...new Set([...rows.values()].filter(row => row.projectId === projectId).map(row => row.userId))]
        .sort((a, b) => a - b).map(id => ({ userId: id }));
    }
    if (statement.includes('DELETE FROM dbo.ProjectChatPresence')) {
      rows.delete(connectionId);
      return [];
    }
    return [{ id: projectId }];
  };
  const flush = () => new Promise(resolve => setImmediate(resolve));
  const connections = [];
  const decoder = new TextDecoder();
  async function connect(host, projectId, userId) {
    const { GET } = load('src/app/api/projects/[id]/messages/stream/route.ts', {
      '@/app/(auth)/actions/login': { getCurrentUser: async () => ({ id: userId }) },
      '@/app/tasks/views/project/projectAccess': access,
      '@/db/connect': { query },
      '@/lib/projectChatPresence': load('src/lib/projectChatPresence.ts', {
        '@/db/connect': { query },
        '@/app/tasks/views/project/projectAccess': access,
      }),
      '@/lib/projectMessageEvents': { subscribeProjectMessages: () => () => {} },
    });
    const request = new Request(`http://${host}/api/projects/${projectId}/messages/stream`);
    const response = await GET(request);
    const reader = response.body.getReader();
    connections.push(reader);
    assert.match(decoder.decode((await reader.read()).value), /event: connected/);
    return reader;
  }
  async function online(reader) {
    const { value } = await reader.read();
    const [event, data] = decoder.decode(value).trim().split('\n');
    assert.equal(event, 'event: presence');
    return JSON.parse(data.slice('data: '.length)).onlineUserIds;
  }
  async function tick(reader) {
    await flush();
    t.mock.timers.tick(12000);
    assert.match(decoder.decode((await reader.read()).value), /keep-alive/);
    return online(reader);
  }

  try {
    const first = await connect('localhost', 7, 1);
    assert.deepEqual(await online(first), [1]);
    const second = await connect('crm.example', 7, 2);
    assert.deepEqual(await online(second), [1, 2]);
    assert.deepEqual(await tick(first), [1, 2]);
    const secondTab = await connect('crm.example', 7, 2);
    assert.deepEqual(await online(secondTab), [1, 2]);
    await second.cancel();
    assert.deepEqual(await tick(first), [1, 2]);

    const anotherProject = await connect('crm.example', 8, 3);
    assert.deepEqual(await online(anotherProject), [3]);
    await secondTab.cancel();
    assert.deepEqual(await tick(first), [1]);
  } finally {
    await Promise.all(connections.map(reader => reader.cancel()));
    await flush();
  }
  assert.equal(rows.size, 0);
});

test('project roster returns only approved members and their display names', async () => {
  const { getProjectMembers } = load('src/app/tasks/views/project/actions/getMembers.ts', {
    '@/app/(auth)/actions/login': { getCurrentUser: async () => ({ id: 5 }) },
    '@/lib/userApproval': load('src/lib/userApproval.ts', { '@/db/connect': {} }),
    '../projectAccess': load('src/app/tasks/views/project/projectAccess.ts'),
    '@/db/connect': { query: async (statement, params) => {
      assert.deepEqual(params, { projectId: 7, userId: 5 });
      assert.match(statement, /c\.ownerId = u\.id/);
      assert.match(statement, /e\.userId = @userId/);
      return [
        { id: 1, name: 'Owner' },
        { id: 5, name: 'Participant', isAprooved: true, isVerified: true },
        { id: 9, name: 'Inactive', isAprooved: false, isVerified: true },
      ];
    } },
  });
  assert.deepEqual(await getProjectMembers(7), [{ id: 1, name: 'Owner' }, { id: 5, name: 'Participant' }]);
});

test('project viewers can load the creator avatar even before the creator posts', async () => {
  let canViewProject = true;
  let reads = 0;
  const { GET } = load('src/app/api/projects/[id]/avatars/[userId]/route.ts', {
    '@/lib/session': { getSession: async () => ({ isLoggedIn: true, userId: 5 }) },
    '@/lib/profileAvatar': { avatarPath: id => `user-${id}.webp` },
    '@/app/tasks/views/project/projectAccess': load('src/app/tasks/views/project/projectAccess.ts'),
    '@/db/connect': { query: async (statement, params) => {
      assert.match(statement, /e\.userId = @userId/);
      assert.match(statement, /AND \(\s*p\.userId = @authorId\s+OR EXISTS/);
      assert.deepEqual(params, { projectId: 7, userId: 5, authorId: 3 });
      return canViewProject ? [{ id: 7 }] : [];
    } },
    'node:fs/promises': { readFile: async path => {
      assert.equal(path, 'user-3.webp');
      reads++;
      return Buffer.from([1, 2, 3]);
    } },
  });
  const response = () => GET(new Request('http://localhost/api/projects/7/avatars/3'), {
    params: Promise.resolve({ id: '7', userId: '3' }),
  });

  const image = await response();
  assert.equal(image.headers.get('Content-Type'), 'image/webp');
  assert.deepEqual(new Uint8Array(await image.arrayBuffer()), Uint8Array.of(1, 2, 3));
  canViewProject = false;
  assert.equal((await response()).status, 404);
  assert.equal(reads, 1);
});
