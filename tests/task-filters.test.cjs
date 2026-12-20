const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

const code = ts.transpileModule(fs.readFileSync('src/lib/taskFilters.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2017 },
}).outputText;
const filters = {};
new Function('exports', code)(filters);
const { filterKanbanTasks } = filters;

const tasks = [
  { id: 2254, parentId: null, executorId: 10 },
  { id: 2255, executorId: 20 },
  { id: 3290, parentId: 2254, executorId: 10 },
  { id: 3291, parentId: 3290, executorId: 10 },
  { id: 3300, parentId: 2255, executorId: 10 },
  { id: 3301, parentId: 2254, executorId: 20 },
];
const ids = result => result.map(task => task.id);

test('my tasks keeps a subtask on its parent board and never promotes it to project root', () => {
  assert.deepEqual(ids(filterKanbanTasks(tasks, undefined, [10])), [2254]);
  assert.deepEqual(ids(filterKanbanTasks(tasks, 2254, [10])), [3290]);
  assert.deepEqual(ids(filterKanbanTasks(tasks, 3290, [10])), [3291]);
  assert.deepEqual(ids(filterKanbanTasks(tasks, 2255, [10])), [3300]);
});

test('toggling my tasks changes assignees but preserves the board hierarchy', () => {
  assert.deepEqual(ids(filterKanbanTasks(tasks, undefined)), [2254, 2255]);
  assert.deepEqual(ids(filterKanbanTasks(tasks, 2254)), [3290, 3301]);
  assert.deepEqual(ids(filterKanbanTasks(tasks, undefined, [20])), [2255]);
  assert.deepEqual(ids(filterKanbanTasks(tasks, 2254, [20])), [3301]);
  assert.deepEqual(ids(filterKanbanTasks(tasks, undefined)), [2254, 2255]);
});

test('employee identities are matched only within the selected board and do not duplicate cards', () => {
  assert.deepEqual(ids(filterKanbanTasks(tasks, 2254, [10, 10, 20])), [3290, 3301]);
  assert.deepEqual(filterKanbanTasks(tasks, undefined, []), []);
  assert.deepEqual(filterKanbanTasks(tasks, 999, [10]), []);
  assert.equal(tasks[2].parentId, 2254);
});
