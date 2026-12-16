const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

function load(file, dependencies = {}) {
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2017 },
  }).outputText;
  const exports = {};
  new Function('require', 'exports', code)(name => dependencies[name] || require(name), exports);
  return exports;
}

test('new project messages email permitted participants after saving, without exposing attachment paths', async () => {
  const callbacks = [];
  const sent = [];
  let canPost = true;
  const { addProjectMessage } = load('src/app/tasks/views/project/actions/getMessages.ts', {
    '@/lib/requireApprovedUser': { requireApprovedUser: async () => 1 },
    '@/app/(auth)/actions/login': { getCurrentUser: async () => ({ id: 1, nicName: 'Owner' }) },
    '@/lib/projectMessageEvents': { notifyProjectMessagesChanged: () => {} },
    '@/lib/userApproval': load('src/lib/userApproval.ts', { '@/db/connect': {} }),
    '../projectAccess': load('src/app/tasks/views/project/projectAccess.ts'),
    'next/server': { after: callback => callbacks.push(callback) },
    '@/lib/email': { sendEmail: async (...mail) => { sent.push(mail); return { success: true }; } },
    '@/db/connect': { query: async (statement, params) => {
      assert.equal(params.projectId, 7);
      assert.match(statement, /Project_Employee/);
      assert.match(statement, /e\.companyId = p\.companyId/);
      if (statement.includes('INSERT INTO')) {
        assert.equal(params.userId, 1);
        return canPost ? [{ id: 8 }] : [];
      }
      return [
        { projectName: 'Test project', email: 'owner@example.invalid', id: 1 },
        { projectName: 'Test project', email: 'member@example.invalid', id: 2, isAprooved: true, isVerified: null },
        { projectName: 'Test project', email: 'MEMBER@example.invalid', id: 3, isAprooved: true, isVerified: true },
        { projectName: 'Test project', email: 'blocked@example.invalid', id: 4, isAprooved: false, isVerified: true },
      ];
    } },
  });

  await addProjectMessage(7, 'Hello\n__PROJECT_ATTACHMENT__{"name":"Brief.pdf","path":"/media/internal.pdf"}');
  assert.equal(sent.length, 0);
  assert.equal(callbacks.length, 1);
  await callbacks[0]();
  assert.deepEqual(sent.map(mail => mail[0].toLowerCase()), ['owner@example.invalid', 'member@example.invalid']);
  assert.match(sent[0][3], /Owner[\s\S]*Hello[\s\S]*Brief\.pdf/);
  assert.doesNotMatch(sent[0][3], /\/media\/|__PROJECT_ATTACHMENT__/);

  canPost = false;
  await assert.rejects(addProjectMessage(7, 'Denied'), /недоступен/);
  assert.equal(callbacks.length, 1);
});
