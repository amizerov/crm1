const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

function load(file, dependencies = {}) {
  const { outputText } = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2017 },
  });
  const exports = {};
  new Function('require', 'exports', 'console', outputText)(name => {
    if (!(name in dependencies)) throw new Error(`Unexpected dependency ${name}`);
    return dependencies[name];
  }, exports, { error() {} });
  return exports;
}

function fixture() {
  const state = { allowed: true, rows: [{ previousParentId: 2254 }], fail: false };
  const calls = [];
  const paths = [];
  const access = load('src/app/tasks/taskAccess.ts');
  const transaction = load('src/app/tasks/taskDependencySql.ts', { './taskAccess': access });
  const actions = load('src/app/tasks/actions/moveTaskToRoot.ts', {
    '@/lib/requireApprovedUser': { requireApprovedUser: async () => {
      if (!state.allowed) throw new Error('Access denied');
      return 17;
    } },
    '@/lib/projectPermissionSql': load('src/lib/projectPermissionSql.ts'),
    '../taskDependencySql': transaction,
    'next/cache': { revalidatePath: path => paths.push(path) },
    '@/db/connect': { query: async (sql, params) => {
      calls.push({ sql, params });
      if (state.fail) throw new Error('Transaction rolled back');
      return state.rows;
    } },
  });
  return { ...actions, state, calls, paths };
}

test('moving a subtask uses the authenticated identity and only clears the parent and appends root order', async () => {
  const { moveTaskToRoot, calls, paths } = fixture();
  assert.deepEqual(await moveTaskToRoot(3290, 2254), { success: true });
  assert.equal(calls.length, 1);
  const { sql, params } = calls[0];
  assert.deepEqual(params, { taskId: 3290, expectedParentId: 2254, actorId: 17 });
  assert.match(sql, /SET parentId = NULL/);
  assert.match(sql, /root\.projectId = t\.projectId AND root\.companyId = t\.companyId/);
  assert.match(sql, /root\.statusId = t\.statusId AND root\.parentId IS NULL/);
  assert.match(sql, /COALESCE\(\(SELECT MAX\(root\.orderInStatus\)[\s\S]*-1\) \+ 1/);
  assert.match(sql, /WHERE t\.id = @taskId AND t\.parentId = @expectedParentId/);
  assert.match(sql, /p\.id = t\.projectId AND p\.companyId = t\.companyId/);
  assert.match(sql, /c\.ownerId = @actorId/);
  assert.match(sql, /e\.companyId = p\.companyId AND e\.userId = @actorId/);
  assert.doesNotMatch(sql, /\bDELETE\b|\bSET\s+(?:statusId|projectId|companyId|executorId|taskName|description|dedline|startDate)\b/i);
  assert.deepEqual(paths, ['/tasks/views', '/tasks/edit/3290', '/tasks/edit/2254']);
});

test('moving and its history are committed together, with rollback on error and no dependency rewrites', async () => {
  const { moveTaskToRoot, calls } = fixture();
  await moveTaskToRoot(3290, 2254);
  const { sql } = calls[0];
  assert.match(sql, /BEGIN TRANSACTION;[\s\S]*UPDATE t WITH \(UPDLOCK, HOLDLOCK\)[\s\S]*INSERT INTO dbo\.TaskHistory[\s\S]*COMMIT TRANSACTION;/);
  assert.match(sql, /OUTPUT DELETED\.parentId INTO @changed/);
  assert.match(sql, /N'moved', N'parentId'/);
  assert.match(sql, /FROM @changed/);
  assert.match(sql, /BEGIN CATCH[\s\S]*ROLLBACK TRANSACTION;[\s\S]*THROW;/);
  assert.doesNotMatch(sql, /TaskDependency/);
});

test('unauthenticated or malformed promotion requests never touch the database', async () => {
  const { moveTaskToRoot, state, calls, paths } = fixture();
  for (const [taskId, parentId] of [[0, 2254], [3290, 0], [3290, 3290], [1.5, 2254], [3290, '2254']]) {
    assert.equal((await moveTaskToRoot(taskId, parentId)).success, false);
  }
  state.allowed = false;
  assert.equal((await moveTaskToRoot(3290, 2254)).success, false);
  assert.deepEqual(calls, []);
  assert.deepEqual(paths, []);
});

test('inaccessible tasks, changed parents, and rolled-back transactions do not claim a move', async () => {
  const { moveTaskToRoot, state, paths } = fixture();
  state.rows = [];
  assert.equal((await moveTaskToRoot(3290, 2254)).success, false);
  state.fail = true;
  assert.equal((await moveTaskToRoot(3290, 2254)).success, false);
  assert.deepEqual(paths, []);
});
