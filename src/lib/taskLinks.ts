export function parseTaskId(value: string | string[] | undefined): number | undefined {
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return undefined;
  const id = Number(value);
  return Number.isInteger(id) && id > 0 && id <= 2_147_483_647 ? id : undefined;
}

export function taskBoardPath(taskId: number): string {
  return `/tasks/views?task=${taskId}`;
}
