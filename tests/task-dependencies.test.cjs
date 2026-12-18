const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

function load(file, dependencies = {}) {
  const { outputText } = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  new Function('require', 'exports', outputText)(name => dependencies[name], exports);
  return exports;
}

test('collapsing a Gantt group hides only its hierarchy, and preserves undated work and explicit links when expanded', () => {
  const { buildGanttRows } = load('src/app/tasks/views/gantt/ganttRows.ts');
  const { removeHiddenTasks, sortTasks } = load('src/app/tasks/views/gantt/helpers/other-helper.ts');
  const tasks = [
    { id: 1, taskName: 'Summary', dedline: '2026-12-30' },
    { id: 2, parentId: 1, taskName: 'Scheduled child', startDate: '2026-12-18', dedline: '2026-12-22' },
    { id: 3, parentId: 1, taskName: 'Undated sibling' },
    { id: 4, taskName: 'Separate item', startDate: '2026-12-25', dedline: '2026-12-28' },
  ];
  const links = [{ predecessorId: 2, successorId: 4, dependencyType: 'SS' }];
  const build = expanded => buildGanttRows(tasks, links, new Set(expanded), new Set([2]), () => 0, () => undefined);
  const open = build([1]);
  const root = open.find(row => row.id === '1');
  assert.equal(root.type, 'project');
  assert.equal(root.start.getDate(), 18);
  assert.equal(root.end.getDate(), 22);
  assert.equal(root.deadline.getDate(), 30);
  assert.equal(root.progress, 50);
  assert.deepEqual(open.find(row => row.id === '2').dependencies, []);
  assert.equal(open.find(row => row.id === '3').noDates, true);
  assert.deepEqual(open.find(row => row.id === '4').dependencyKinds, { '2': 'SS' });
  assert.deepEqual(removeHiddenTasks(build([])).map(row => row.id).sort(), ['1', '4']);
  assert.deepEqual([...open].reverse().sort(sortTasks).map(row => row.id), open.map(row => row.id));
});

test('dependency checks return an expected block before mutation, with compatibility for the previous schema', () => {
  const taskAccess = load('src/app/tasks/taskAccess.ts');
  const { dependencyError, checkTaskDependencyTransition, taskMutationTransaction } = load(
    'src/app/tasks/taskDependencySql.ts', { './taskAccess': taskAccess },
  );
  const error = Object.assign(new Error('Start #2266 first.'), { number: 51021 });
  assert.equal(dependencyError(error), 'Start #2266 first.');
  assert.equal(dependencyError(Object.assign(new Error('Other SQL error'), { number: 50001 })), undefined);
  const statement = taskMutationTransaction(`${checkTaskDependencyTransition('@id', '@statusId', undefined, true)}
    UPDATE dbo.Task SET statusId = @statusId WHERE id = @id;`);
  assert.match(statement, /BEGIN TRANSACTION[\s\S]*@actorId[\s\S]*@blockMessage = @dependencyBlock OUTPUT/);
  assert.match(statement, /COMMIT TRANSACTION;\s*SELECT @dependencyBlock AS dependencyBlock;\s*RETURN;[\s\S]*UPDATE dbo\.Task/);
  assert.match(statement, /BEGIN CATCH[\s\S]*ROLLBACK TRANSACTION;\s*THROW;/);
});

test('Gantt bars and deadline markers have finite coordinates at timeline boundaries', () => {
  const { buildGanttRows } = load('src/app/tasks/views/gantt/ganttRows.ts');
  const { convertToBarTasks } = load('src/app/tasks/views/gantt/helpers/bar-helper.ts');
  const rows = buildGanttRows([
    { id: 2265, taskName: 'Undated successor' },
    { id: 2266, taskName: 'Dated predecessor', startDate: '2026-12-17', dedline: '2026-12-21' },
  ], [{ predecessorId: 2266, successorId: 2265, dependencyType: 'FS' }],
  new Set(), new Set(), () => 0, () => undefined);
  const dates = [new Date(2026, 11, 17), new Date(2026, 11, 19), new Date(2026, 11, 21)];
  const convert = (tasks, ticks, rtl = false) => convertToBarTasks(
    tasks, ticks, 50, 40, 20, 4, 5, rtl,
    ...Array(10).fill('#999'),
  );
  const bars = convert(rows, dates);
  const predecessor = bars.find(task => task.id === '2266');
  assert.equal(predecessor.x1, 0);
  assert.equal(predecessor.x2, 100);
  assert.equal(predecessor.barChildren.length, 0);
  assert.equal(bars.find(task => task.id === '2265').noDates, true);

  const [outsideScale] = convert([{
    ...predecessor,
    start: new Date(2026, 11, 16),
    end: new Date(2026, 11, 22),
    deadline: new Date(2026, 11, 20),
  }], dates);
  assert.equal(outsideScale.x1, 0);
  assert.equal(outsideScale.x2, 100);
  assert.equal(outsideScale.deadlineX, 75);

  const reversed = convert(rows, [...dates].reverse(), true);
  assert.ok(reversed.every(task => Number.isFinite(task.x1) && Number.isFinite(task.x2)));
  assert.ok(convert(rows, [dates[0]]).every(task => Number.isFinite(task.x1) && Number.isFinite(task.x2)));
});

test('Kanban links use the shared gutter or the nearest clear path through intermediate columns', () => {
  const { dependencyPath } = load('src/app/tasks/views/desk/components/dependencyPath.ts');
  const limits = { top: 20, bottom: 500 };

  assert.equal(
    dependencyPath({ x: 360, y: 238 }, { x: 328, y: 149 }, [344], [], limits),
    'M 360 238 H 344 V 149 H 328'
  );
  assert.equal(
    dependencyPath({ x: 328, y: 149 }, { x: 690, y: 149 }, [344, 675], [[]], limits),
    'M 328 149 H 344 H 675 H 690'
  );
  assert.equal(
    dependencyPath({ x: 328, y: 150 }, { x: 690, y: 160 }, [344, 675],
      [[{ top: 145, bottom: 172 }]], limits),
    'M 328 150 H 344 V 145 H 675 V 160 H 690'
  );
  assert.equal(
    dependencyPath({ x: 0, y: 160 }, { x: 400, y: 180 }, [30, 200, 370],
      [[{ top: 20, bottom: 150 }, { top: 155, bottom: 505 }],
       [{ top: 20, bottom: 175 }, { top: 185, bottom: 505 }]], limits),
    'M 0 160 H 30 V 155 H 200 V 180 H 370 H 400'
  );
});

test('calendar dates accept SQL Date objects and preserve timestamps on unchanged days', () => {
  const { taskDateInput, formatShortTaskDate, taskDateForSave, getCalendarDay, getDeadlineIndicator } = load(
    'src/app/tasks/views/taskDates.ts',
  );
  const original = new Date(2026, 11, 18, 15, 11);
  const selected = '2026-12-19';
  assert.equal(formatShortTaskDate(original), '18.12.26');
  assert.equal(formatShortTaskDate('2026-12-18'), '18.12.26');
  assert.equal(getDeadlineIndicator(original, getCalendarDay(new Date(2026, 11, 17))).percent, 75);
  assert.equal(taskDateInput(original), '2026-12-18');
  assert.equal(taskDateForSave('2026-12-18', '2026-12-18', original), original.toISOString());
  assert.equal(taskDateForSave('', '2026-12-18', original), undefined);
  assert.equal(taskDateForSave(selected, '2026-12-18', original), new Date(2026, 11, 19, 0).toISOString());
  assert.equal(taskDateForSave(selected, '2026-12-18', original, true), new Date(2026, 11, 19, 23, 59, 59).toISOString());
});
