export function filterTasksByEmployees<T extends { executorId?: number | null }>(
  tasks: T[],
  employeeIds: number[],
): T[] {
  const ids = new Set(employeeIds);
  return tasks.filter(task => task.executorId != null && ids.has(task.executorId));
}

export function filterKanbanTasks<T extends { parentId?: number | null; executorId?: number | null }>(
  tasks: T[],
  parentId: number | undefined,
  employeeIds?: number[],
): T[] {
  const scoped = tasks.filter(task => (task.parentId || undefined) === parentId);
  return employeeIds === undefined ? scoped : filterTasksByEmployees(scoped, employeeIds);
}
