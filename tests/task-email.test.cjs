const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

function load(file, dependencies) {
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  const exports = {};
  new Function('require', 'exports', code)(name => dependencies[name], exports);
  return exports;
}

test('HTML task mail includes task details, reply instructions, and an escaped task link', () => {
  const { renderTaskEmail } = load('src/app/tasks/taskEmailTemplate.ts');
  const html = renderTaskEmail({
    taskId: 2254, taskName: 'Entrant migration', subject: 'New comment', message: 'Fallback',
    taskUrl: 'https://crm.example.invalid/tasks/edit/2254?from=email&tab=actions',
    details: { projectName: 'Project', creatorName: 'Creator', executorName: 'Executor', commentAuthorName: 'Comment author', comment: 'First paragraph\n\nSecond line\nThird line' },
  });
  assert.match(html, /Задача \(2254\): Entrant migration/);
  assert.match(html, /Постановщик/);
  assert.match(html, /Исполнитель/);
  assert.match(html, /Creator/);
  assert.match(html, /Executor/);
  assert.match(html, /Second line<br>Third line/);
  assert.match(html, /На это письмо отвечать не нужно/);
  assert.match(html, /href="https:\/\/crm\.example\.invalid\/tasks\/edit\/2254\?from=email&amp;tab=actions"/);
  assert.doesNotMatch(html, /Автор проекта/);
});

test('HTML task mail treats task names, people, and comments as text and rejects unsafe link protocols', () => {
  const { renderTaskEmail } = load('src/app/tasks/taskEmailTemplate.ts');
  const injection = '<img src=x onerror="alert(1)"><script>bad()</script>&';
  const html = renderTaskEmail({
    taskId: 7, taskName: injection, subject: injection, message: injection, taskUrl: 'javascript:alert(1)',
    details: { projectName: injection, creatorName: injection, executorName: injection, commentAuthorName: injection, senderName: injection, comment: injection },
  });
  assert.doesNotMatch(html, /<img\b|<script\b|href="javascript:/i);
  assert.match(html, /&lt;img src=x onerror=&quot;alert\(1\)&quot;&gt;/);
  assert.match(html, /&lt;script&gt;bad\(\)&lt;\/script&gt;&amp;/);
});

test('only an actual status change emails eligible recipients once per address', async () => {
  const jobs = [];
  const sent = [];
  const { notifyTaskStatusChange } = load('src/app/tasks/taskEmail.ts', {
    './taskAccess': load('src/app/tasks/taskAccess.ts'),
    './taskEmailTemplate': load('src/app/tasks/taskEmailTemplate.ts'),
    '@/lib/taskLinks': load('src/lib/taskLinks.ts'),
    'next/server': { after: job => jobs.push(job) },
    '@/db/connect': { query: async (sql, params) => {
      if (sql.includes('OBJECT_ID')) return [{ tableId: 1 }];
      if (sql.includes('TaskEmailRecipient')) {
        assert.deepEqual(params, { taskId: 7, actorId: 3 });
        assert.match(sql, /u\.isVerified = 1/);
        assert.match(sql, /Project_Employee/);
        return [
          { taskName: 'Test task', email: 'colleague@example.invalid' },
          { taskName: 'Test task', email: 'colleague@example.invalid' },
        ];
      }
      assert.deepEqual(params, { oldStatusId: 1, newStatusId: 2 });
      return [{ oldStatus: 'Planned', newStatus: 'In progress' }];
    } },
    '@/lib/email': { sendEmail: async (...mail) => { sent.push(mail); return { success: true }; } },
  });
  notifyTaskStatusChange(7, 3, undefined);
  notifyTaskStatusChange(7, 3, { oldStatusId: 1, newStatusId: 1 });
  assert.equal(jobs.length, 0);
  notifyTaskStatusChange(7, 3, { oldStatusId: 1, newStatusId: 2 });
  assert.equal(jobs.length, 1);
  await jobs[0]();
  assert.equal(sent.length, 1);
  assert.equal(sent[0][0], 'colleague@example.invalid');
  assert.match(sent[0][3], /Planned.*In progress/);
});

test('asking a question records the authenticated author before emailing the saved recipients', async () => {
  const events = [];
  let allowed = false;
  const recipients = [{ email: 'colleague@example.invalid' }];
  const { askTaskQuestion } = load('src/app/tasks/actions/taskEmailSettings.ts', {
    '@/lib/requireApprovedUser': { requireApprovedUser: async () => 3 },
    '../taskEmail': {
      taskEmailConfigured: async () => true,
      getTaskEmailRecipients: async (taskId, actorId) => {
        assert.equal(taskId, 7);
        assert.equal(actorId, 3);
        return allowed ? recipients : [];
      },
      deliverTaskEmail: async (selected, taskId, subject, text) => {
        assert.equal(selected, recipients);
        events.push(['email', taskId, text]);
        return { sent: 1, failed: 0 };
      },
    },
    './taskActions': { addTaskAction: async (taskId, text, actorId) => {
      events.push(['save', taskId, text, actorId]);
    } },
  });
  assert.ok((await askTaskQuestion(7, 'Question?')).error);
  assert.deepEqual(events, []);
  allowed = true;
  assert.deepEqual(await askTaskQuestion(7, ' Question? '), { saved: true, sent: 1, failed: 0 });
  assert.deepEqual(events, [['save', 7, 'Вопрос: Question?', 3], ['email', 7, 'Question?']]);
});
