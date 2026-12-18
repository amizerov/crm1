import type { TaskDependency } from '../../taskDependencies';
import type { Task } from './types/public-types';

interface SourceTask {
  id: number;
  taskName: string;
  parentId?: number;
  startDate?: string;
  dedline?: string;
}

function date(value?: string) {
  if (!value) return undefined;
  const parsed = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00` : value);
  return Number.isFinite(parsed.getTime()) ? parsed : undefined;
}

export function buildGanttRows<T extends SourceTask>(
  tasks: T[],
  dependencies: TaskDependency[],
  expanded: ReadonlySet<number>,
  completed: ReadonlySet<number>,
  progressFor: (task: T) => number,
  styleTask: (task: T) => Task['styles'],
) {
  const ids = new Set(tasks.map(task => task.id));
  const children = new Map<number | undefined, T[]>();
  const links = new Map<number, TaskDependency[]>();
  for (const link of dependencies) {
    const siblings = links.get(link.successorId) ?? [];
    siblings.push(link);
    links.set(link.successorId, siblings);
  }
  for (const task of tasks) {
    const parent = task.parentId && ids.has(task.parentId) ? task.parentId : undefined;
    const siblings = children.get(parent) ?? [];
    siblings.push(task);
    children.set(parent, siblings);
  }
  for (const siblings of children.values()) siblings.sort((a, b) =>
    (date(a.startDate)?.getTime() ?? Infinity) - (date(b.startDate)?.getTime() ?? Infinity) || a.id - b.id
  );

  const rows: Task[] = [];
  const seen = new Set<number>();
  const visit = (task: T, level: number, parent?: number): Task | undefined => {
    if (seen.has(task.id)) return;
    seen.add(task.id);
    const order = rows.length;
    const row = {} as Task;
    rows.push(row);
    const descendants = (children.get(task.id) ?? []).flatMap(child => visit(child, level + 1, task.id) ?? []);
    const dated = descendants.filter(child => !child.noDates);
    const ownStart = date(task.startDate);
    const ownEnd = date(task.dedline);
    const summary = descendants.length > 0;
    const range = dated.length > 0
      ? {
          start: new Date(Math.min(...dated.map(item => item.start.getTime()))),
          end: new Date(Math.max(...dated.map(item => item.end.getTime()))),
        }
      : ownStart && ownEnd && ownStart <= ownEnd ? { start: ownStart, end: ownEnd } : undefined;
    const predecessors = links.get(task.id) ?? [];
    const noDates = !range;
    const doneCount = descendants.filter(child => completed.has(Number(child.id))).length;

    Object.assign(row, {
      id: String(task.id),
      name: summary ? `${task.taskName} · ${doneCount} из ${descendants.length}` : task.taskName,
      type: summary ? 'project' : 'task',
      start: range?.start ?? new Date(0),
      end: range?.end ?? new Date(0),
      noDates,
      deadline: summary ? ownEnd : undefined,
      hierarchyLevel: level,
      displayOrder: order,
      project: parent === undefined ? undefined : String(parent),
      hideChildren: summary ? !expanded.has(task.id) : undefined,
      isDisabled: summary || noDates,
      progress: summary ? (doneCount / descendants.length) * 100 : progressFor(task),
      styles: styleTask(task),
      dependencies: predecessors.map(link => String(link.predecessorId)),
      dependencyKinds: Object.fromEntries(predecessors.map(link => [String(link.predecessorId), link.dependencyType])),
    } satisfies Task);
    return row;
  };
  (children.get(undefined) ?? []).forEach(task => visit(task, 0));
  tasks.forEach(task => visit(task, 0));
  return rows;
}
