export function filterTasksByEmployees<T extends { executorId?: number | null }>(
  tasks: T[],
  employeeIds: number[],
): T[] {
  const ids = new Set(employeeIds);
  return tasks.filter(task => task.executorId != null && ids.has(task.executorId));
}
