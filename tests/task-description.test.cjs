const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

const taskRoot = 'src/app/tasks/';

function load(file, dependencies = {}) {
  const { outputText } = ts.transpileModule(fs.readFileSync(taskRoot + file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  });
  const exports = {};
  new Function('require', 'exports', outputText)(name => dependencies[name] || require(name), exports);
  return exports;
}

function find(element, predicate) {
  if (!element || typeof element !== 'object') return undefined;
  if (predicate(element)) return element;
  for (const child of [element.props?.children].flat(Infinity)) {
    const match = find(child, predicate);
    if (match) return match;
  }
}

test('saving from the read-mode description updates the sidebar after the database confirms it', async () => {
  const savedChanges = [];
  const notifications = [];
  const history = [];
  let allowed = true;
  const description = '<p>Updated description</p>';
  const { updateTaskDescription } = load('actions/updateTaskDescription.ts', {
    '@/lib/requireApprovedUser': { requireApprovedUser: async () => 5 },
    '@/db/connect': { query: async (statement, params) => {
      assert.match(statement, /UPDATE t[\s\S]*OUTPUT DELETED.description[\s\S]*Project_Employee/);
      assert.deepEqual(params, { taskId: 7, actorId: 5, description });
      return allowed ? [{ oldDescription: '<p>Before</p>', description }] : [];
    } },
    'next/cache': { revalidatePath: () => {} },
    './taskHistory': { logTaskHistory: (...args) => history.push(args) },
    '../taskAccess': load('taskAccess.ts'),
  });

  const TiptapEditor = () => null;
  const TaskDescription = () => null;
  const { default: TaskDetailsTab } = load('views/components/TaskDetailsTab.tsx', {
    react: { useState: initial => [initial, () => {}] },
    '@/lib/colorContrast': {},
    './TaskDescription': { default: TaskDescription },
    './SubtaskProgress': { default: () => null },
    './DeadlineDate': { default: () => null },
    './PriorityFire': { default: () => null },
    './TaskDatePicker': { default: () => null },
    '../taskDates': load('views/taskDates.ts'),
    '../project/components/TiptapEditor': { default: TiptapEditor },
  });
  const sidebar = TaskDetailsTab({
    task: { id: 7, taskName: 'Test task', description: '<p>Before</p>' },
    isEditing: false,
    onDescriptionUpdate: saved => savedChanges.push(saved),
  });
  const descriptionProps = find(sidebar, element => element.type === TaskDescription).props;

  function save() {
    const states = [true, true, description, false, false];
    const { default: Description } = load('views/components/TaskDescription.tsx', {
      react: { useState: () => [states.shift(), () => {}] },
      '@/components/ConfirmationProvider': { useConfirmation: () => () => {} },
      '@/lib/notifications': { notify: (...args) => notifications.push(args) },
      '../project/components/TiptapEditor': { default: TiptapEditor },
      '../../actions/updateTaskDescription': { updateTaskDescription },
    });
    const editor = Description(descriptionProps);
    return find(editor, element => element.type === 'button' && element.props.children === 'Сохранить').props.onClick();
  }

  await save();
  assert.deepEqual(savedChanges, [description]);
  assert.equal(history[0][1].newValue, description);
  assert.equal(notifications[0][1], 'success');

  allowed = false;
  await save();
  assert.deepEqual(savedChanges, [description]);
  assert.equal(history.length, 1);
  assert.equal(notifications.length, 2);
  assert.equal(notifications[1].length, 1);
});
