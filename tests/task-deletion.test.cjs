const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

function load(file, dependencies = {}) {
  const { outputText } = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  });
  const exports = {};
  new Function('require', 'exports', 'console', outputText)(name => {
    if (!(name in dependencies)) throw Error(`Unexpected dependency ${name}`);
    return dependencies[name];
  }, exports, { error() {}, log() {} });
  return exports;
}

const taskAccess = load('src/app/tasks/taskAccess.ts');
const deletion = load('src/app/tasks/taskDependencySql.ts', { './taskAccess': taskAccess });
const blockedMessage = 'Нельзя удалить задачу с подзадачами. Сначала удалите или переместите подзадачи.';

test('deletion checks children under lock after authorization and before deleting links or task', () => {
  const sql = deletion.deleteTaskWithDependencies('@id');
  const authorized = sql.indexOf('WHERE t.id = @id AND');
  const childCheck = sql.indexOf('WHERE parentId = @id');
  const block = sql.indexOf('THROW 51022');
  const links = sql.indexOf('DELETE FROM dbo.TaskDependency');
  const task = sql.indexOf('DELETE FROM dbo.Task WHERE');
  assert.ok(authorized >= 0 && authorized < childCheck && childCheck < block && block < links && links < task);
  assert.match(sql, /FROM dbo\.Task WITH \(UPDLOCK, HOLDLOCK\) WHERE parentId = @id/);
  assert.match(sql, /BEGIN TRANSACTION;[\s\S]*THROW 51022[\s\S]*COMMIT TRANSACTION;/);
  assert.match(sql, /BEGIN CATCH[\s\S]*ROLLBACK TRANSACTION;\s*THROW;/);
  assert.equal((sql.match(/DELETE FROM dbo\.Task\b/g) || []).length, 1);
});

function kanban(queryResult) {
  const inputs = {};
  let requests = 0;
  const request = {
    input(name, type, value) { inputs[name] = value; return this; },
    async query(sql) {
      requests++;
      assert.equal(sql, deletion.deleteTaskWithDependencies('@id'));
      return queryResult();
    },
  };
  const action = load('src/app/tasks/actions/deleteTaskFromKanban.ts', {
    '@/lib/requireApprovedUser': { requireApprovedUser: async () => 17 },
    '@/db/connect': { connectDB: async () => ({ request: () => request }) },
    mssql: { Int: Symbol('Int') },
    '../taskDependencySql': deletion,
  });
  return { action, inputs, requests: () => requests };
}

test('Kanban returns the expected child block without an extra history mutation', async () => {
  const { action, inputs, requests } = kanban(() => {
    throw Object.assign(new Error(blockedMessage), { number: 51022 });
  });
  assert.deepEqual(await action.deleteTaskFromKanban(23), { success: false, error: blockedMessage });
  assert.deepEqual(inputs, { id: 23, actorId: 17 });
  assert.equal(requests(), 1);
});

test('leaf deletion succeeds; inaccessible tasks and unexpected SQL errors do not claim success', async () => {
  const leaf = kanban(() => ({ recordset: [{ deletedCount: 1 }] }));
  assert.deepEqual(await leaf.action.deleteTaskFromKanban(23), { success: true });
  const unavailable = kanban(() => ({ recordset: [{ deletedCount: 0 }] }));
  assert.equal((await unavailable.action.deleteTaskFromKanban(23)).success, false);
  const failure = kanban(() => { throw Object.assign(new Error('Internal database detail'), { number: 547 }); });
  const result = await failure.action.deleteTaskFromKanban(23);
  assert.equal(result.success, false);
  assert.equal(result.error, 'Ошибка при удалении задачи');
  assert.equal(deletion.taskDeletionError(Object.assign(new Error('Other'), { number: 51021 })), undefined);
});

test('unapproved callers never reach deletion or database access', async () => {
  const action = load('src/app/tasks/actions/deleteTaskFromKanban.ts', {
    '@/lib/requireApprovedUser': { requireApprovedUser: async () => { throw Error('Forbidden'); } },
    '@/db/connect': { connectDB: () => assert.fail('Unexpected database access') },
    mssql: { Int: Symbol('Int') },
    '../taskDependencySql': deletion,
  });
  await assert.rejects(action.deleteTaskFromKanban(23), /Forbidden/);
});
