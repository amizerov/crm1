export function projectDiscussionPath(discussionId: number) {
  return `/tasks/views?discussion=${discussionId}`;
}

export function isDiscussionId(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= 2_147_483_647;
}

export const discussionTitleMaxLength = 160;
