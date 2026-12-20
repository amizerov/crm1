const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

function load(file, dependencies = {}) {
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2017 },
  }).outputText;
  const exports = {};
  new Function('require', 'exports', code)(name => dependencies[name], exports);
  return exports;
}

const projectSql = load('src/lib/projectPermissionSql.ts');
const taskAccess = load('src/app/tasks/taskAccess.ts');
const member = (id, email) => ({ id, email, name: `Member ${id}`, taskName: 'Test task', projectId: 9, projectName: 'Test project', authorName: 'Authenticated author', creatorName: 'Task creator', executorName: 'Task executor' });

function fixture() {
  const events = [];
  const state = {
    rows: [member(2, 'first@example.invalid'), member(3, 'second@example.invalid'), member(4, 'FIRST@example.invalid')],
    afterSave: null,
    denied: false,
    saveFails: false,
    deliveryFails: false,
    rejectDelivery: false,
    comment: { description: 'Stored comment', authorName: 'Original author' },
    attachments: [{ id: null, filename: null, content: null }],
  };
  const query = async (sql, params) => {
    events.push(['query', params]);
    if (sql.includes('FROM TaskActions ta')) {
      assert.deepEqual(params, { taskId: 7, actionId: 12, actorId: 5 });
      assert.match(sql, /ta\.id = @actionId AND ta\.taskId = @taskId/);
      assert.match(sql, /t\.id = ta\.taskId/);
      assert.match(sql, /c\.ownerId = @actorId/);
      assert.match(sql, /e\.userId = @actorId/);
      assert.match(sql, /p\.id = t\.projectId AND p\.companyId = t\.companyId/);
      if (sql.includes('dbo.TaskDocuments')) {
        assert.match(sql, /d\.taskActionId = ta\.id AND d\.taskId = ta\.taskId/);
        return state.attachments;
      }
      return state.comment ? [state.comment] : [];
    }
    assert.deepEqual(params, { taskId: 7, actorId: 5 });
    assert.match(sql, /WHERE t\.id = @taskId/);
    assert.match(sql, /author\.id = @actorId/);
    assert.match(sql, /creator\.id = t\.userId/);
    assert.match(sql, /executor\.id = t\.executorId/);
    assert.match(sql, /executorUser\.id = executor\.userId/);
    assert.match(sql, /c\.ownerId = u\.id/);
    assert.match(sql, /pe\.projectId=p\.id AND e\.companyId = p\.companyId AND e\.userId = u\.id/);
    assert.match(sql, /c\.ownerId = @actorId/);
    assert.match(sql, /e\.userId = @actorId/);
    assert.match(sql, /p\.id = t\.projectId AND p\.companyId = t\.companyId/);
    assert.match(sql, /u\.IsDeleted = 0 AND u\.isVerified = 1 AND \(u\.isAprooved = 1 OR u\.id = 1\)/);
    assert.doesNotMatch(sql, /TaskEmailRecipient/);
    return state.rows;
  };
  const emails = load('src/app/tasks/taskEmail.ts', {
    './taskAccess': taskAccess,
    './taskEmailTemplate': load('src/app/tasks/taskEmailTemplate.ts'),
    '@/lib/taskLinks': load('src/lib/taskLinks.ts'),
    'next/server': {},
    '@/db/connect': { query },
    '@/lib/email': { sendEmail: async (to, subject, html, body, attachments) => {
      events.push(['email', to, subject, body, attachments]);
      assert.match(html, /<!doctype html>/);
      assert.match(html, /Постановщик/);
      assert.match(html, /Исполнитель/);
      assert.match(html, /На это письмо отвечать не нужно/);
      if (state.rejectDelivery) throw new Error('SMTP unavailable');
      return state.deliveryFails ? { error: 'SMTP refused' } : { success: true };
    } },
  });
  const actions = load('src/app/tasks/actions/taskCommentEmail.ts', {
    '@/lib/requireApprovedUser': { requireApprovedUser: async () => {
      if (state.denied) throw new Error('No session');
      return 5;
    } },
    '@/db/connect': { query },
    '@/lib/projectPermissionSql': projectSql,
    '../taskEmail': emails,
    './taskActions': { addTaskAction: async (...args) => {
      events.push(['save', ...args]);
      if (state.saveFails) throw new Error('Save failed');
      if (state.afterSave) state.rows = state.afterSave;
      return 12;
    } },
  });
  return { actions, state, events };
}

test('comment recipient lookup is task-scoped and lists only deliverable project participants', async () => {
  const { actions, state } = fixture();
  state.rows.push(member(8, 'bad-address'), { ...member(null, null) });
  assert.deepEqual(await actions.getTaskCommentRecipients(7), { recipients: [
    { id: 2, name: 'Member 2', email: 'first@example.invalid' },
    { id: 3, name: 'Member 3', email: 'second@example.invalid' },
    { id: 4, name: 'Member 4', email: 'FIRST@example.invalid' },
  ] });
});

test('new and saved comment emails carry the stored files to each selected address', async () => {
  const { actions, state, events } = fixture();
  const files = [
    { filename: 'Отчёт.docx', content: Buffer.from([0x50, 0x4b, 0x00, 0xff]) },
    { filename: 'notes.txt', content: Buffer.from('second file') },
  ];
  state.attachments = files.map((file, index) => ({ id: index + 1, ...file }));
  const upload = new FormData();
  for (const file of files) upload.append('files', new File([file.content], file.filename));

  assert.deepEqual(await actions.sendTaskComment(7, 'Comment with files', [2, 3], upload), { saved: true, sent: 2, failed: 0 });
  assert.deepEqual(await actions.sendSavedTaskComment(7, 12, [3]), { saved: true, sent: 1, failed: 0 });
  assert.deepEqual(events.filter(event => event[0] === 'save'), [['save', 7, 'Comment with files', 5, upload]]);
  const sent = events.filter(event => event[0] === 'email');
  assert.deepEqual(sent.map(mail => mail[1]), ['first@example.invalid', 'second@example.invalid', 'second@example.invalid']);
  for (const mail of sent) assert.deepEqual(mail[4], files);
});

test('an unreadable attachment prevents delivery while the new comment remains saved', async t => {
  t.mock.method(console, 'error', () => {});
  const { actions, state, events } = fixture();
  state.attachments = [{ id: 1, filename: 'notes.txt', content: null }];
  const upload = new FormData();
  upload.append('files', new File(['notes'], 'notes.txt'));

  assert.deepEqual(await actions.sendTaskComment(7, 'Comment with files', [2], upload), { saved: true, sent: 0, failed: 1 });
  assert.ok((await actions.sendSavedTaskComment(7, 12, [2])).error);
  assert.equal(events.filter(event => event[0] === 'save').length, 1);
  assert.equal(events.filter(event => event[0] === 'email').length, 0);
});

test('single, multiple, and all selected recipients receive only the saved comment, once per email', async () => {
  for (const [ids, expected] of [
    [[2], ['first@example.invalid']],
    [[2, 3], ['first@example.invalid', 'second@example.invalid']],
    [[2, 3, 4, 2], ['first@example.invalid', 'second@example.invalid']],
  ]) {
    const { actions, events } = fixture();
    assert.deepEqual(await actions.sendTaskComment(7, '  Test comment  ', ids), { saved: true, sent: expected.length, failed: 0 });
    assert.deepEqual(events.filter(event => event[0] === 'save'), [['save', 7, 'Test comment', 5]]);
    const sent = events.filter(event => event[0] === 'email');
    assert.deepEqual(sent.map(event => event[1].toLowerCase()).sort(), expected.sort());
    assert.ok(events.findIndex(event => event[0] === 'save') < events.findIndex(event => event[0] === 'email'));
    for (const mail of sent) {
      assert.match(mail[2], /Задача №7: Новый комментарий/);
      assert.match(mail[3], /^Задача \(7\): Test task\n/);
      assert.match(mail[3], /Постановщик: Task creator\nИсполнитель: Task executor/);
      assert.doesNotMatch(mail[3], /Автор проекта/);
      assert.match(mail[3], /Test task[\s\S]*Test project[\s\S]*Authenticated author[\s\S]*Test comment/);
      assert.match(mail[3], /Ответьте в разделе «Действия» по задаче в CRM1\. На это письмо отвечать не нужно\./);
    }
  }
});

test('unauthenticated requests cannot read recipients, save comments, or email', async t => {
  t.mock.method(console, 'error', () => {});
  const { actions, state, events } = fixture();
  state.denied = true;
  assert.ok((await actions.getTaskCommentRecipients(7)).error);
  assert.ok((await actions.sendTaskComment(7, 'Comment', [2])).error);
  assert.ok((await actions.sendSavedTaskComment(7, 12, [2])).error);
  assert.deepEqual(events, []);
});

test('existing comments are sent from stored text with original authorship and reply instructions, without creating a copy', async () => {
  const { actions, events } = fixture();
  assert.deepEqual(await actions.sendSavedTaskComment(7, 12, [2, 3]), { saved: true, sent: 2, failed: 0 });
  assert.equal(events.filter(event => event[0] === 'save').length, 0);
  const sent = events.filter(event => event[0] === 'email');
  assert.equal(sent.length, 2);
  for (const mail of sent) {
    assert.match(mail[3], /^Задача \(7\): Test task\n/);
    assert.match(mail[3], /Постановщик: Task creator\nИсполнитель: Task executor/);
    assert.match(mail[3], /Автор комментария: Original author[\s\S]*Отправил: Authenticated author[\s\S]*Stored comment/);
    assert.match(mail[3], /Ответьте в разделе «Действия» по задаче в CRM1\. На это письмо отвечать не нужно\./);
  }
});

test('existing comments cannot be forwarded without access, valid recipients, or a matching stored comment', async () => {
  for (const configure of [
    state => { state.comment = null; },
    state => { state.rows = []; },
  ]) {
    const { actions, state, events } = fixture();
    configure(state);
    assert.ok((await actions.sendSavedTaskComment(7, 12, [2])).error);
    assert.equal(events.filter(event => event[0] === 'email' || event[0] === 'save').length, 0);
  }
  const { actions, events } = fixture();
  assert.ok((await actions.sendSavedTaskComment(7, 12, [999])).error);
  assert.ok((await actions.sendSavedTaskComment(7, 12, [])).error);
  assert.ok((await actions.sendSavedTaskComment(7, 0, [2])).error);
  assert.equal(events.filter(event => event[0] === 'email' || event[0] === 'save').length, 0);
});

test('invalid input, unselected recipients, and forged participant ids never save or email', async () => {
  const { actions, events } = fixture();
  for (const args of [[0, 'Comment', [2]], [7, '', [2]], [7, 'x'.repeat(10001), [2]], [7, 'Comment', []], [7, 'Comment', ['2']], [7, 'Comment', 'first@example.invalid']]) {
    assert.ok((await actions.sendTaskComment(...args)).error);
  }
  assert.deepEqual(events, []);
  assert.ok((await actions.sendTaskComment(7, 'Comment', [2, 999])).error);
  assert.equal(events.filter(event => event[0] === 'save' || event[0] === 'email').length, 0);
});

test('inaccessible tasks and tasks without a project cannot be used for recipient lookup or sending', async () => {
  for (const rows of [[], [{ ...member(null, null), projectId: null }]]) {
    const { actions, state, events } = fixture();
    state.rows = rows;
    assert.ok((await actions.getTaskCommentRecipients(7)).error);
    assert.ok((await actions.sendTaskComment(7, 'Comment', [2])).error);
    assert.equal(events.filter(event => event[0] === 'save' || event[0] === 'email').length, 0);
  }
});

test('a failed save sends no email', async t => {
  t.mock.method(console, 'error', () => {});
  const { actions, state, events } = fixture();
  state.saveFails = true;
  assert.ok((await actions.sendTaskComment(7, 'Comment', [2])).error);
  assert.equal(events.filter(event => event[0] === 'email').length, 0);
});

test('delivery failures report that the comment was saved, so retrying does not duplicate it', async () => {
  for (const failure of ['deliveryFails', 'rejectDelivery']) {
    const { actions, state, events } = fixture();
    state[failure] = true;
    assert.deepEqual(await actions.sendTaskComment(7, 'Comment', [2, 3]), { saved: true, sent: 0, failed: 2 });
    assert.equal(events.filter(event => event[0] === 'save').length, 1);
  }
});

test('recipients and sender access are rechecked after saving and before sending', async () => {
  for (const [rows, expected] of [
    [[member(2, 'first@example.invalid')], { saved: true, sent: 1, failed: 1 }],
    [[], { saved: true, sent: 0, failed: 2 }],
  ]) {
    const { actions, state, events } = fixture();
    state.afterSave = rows;
    assert.deepEqual(await actions.sendTaskComment(7, 'Comment', [2, 3]), expected);
    assert.ok(events.filter(event => event[0] === 'email').every(event => event[1] === 'first@example.invalid'));
    assert.equal(events.filter(event => event[0] === 'save').length, 1);
  }
});
