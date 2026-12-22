export type ProjectMessageEvent = { projectId: number; at: string } & (
  { type: 'messages-changed' } |
  { type: 'typing'; userId: number; name: string; typing: boolean; discussionId?: number }
);

type ProjectMessageSubscriber = (event: ProjectMessageEvent) => void;

const globalProjectMessageEvents = globalThis as typeof globalThis & {
  projectMessageStreamSubscribers?: Map<number, Set<ProjectMessageSubscriber>>;
};

const subscribers =
  globalProjectMessageEvents.projectMessageStreamSubscribers ??
  new Map<number, Set<ProjectMessageSubscriber>>();

globalProjectMessageEvents.projectMessageStreamSubscribers = subscribers;

export function subscribeProjectMessages(
  projectId: number,
  subscriber: ProjectMessageSubscriber
) {
  const projectSubscribers = subscribers.get(projectId) ?? new Set<ProjectMessageSubscriber>();
  projectSubscribers.add(subscriber);
  subscribers.set(projectId, projectSubscribers);

  return () => {
    if (!projectSubscribers.delete(subscriber)) return;
    if (projectSubscribers.size === 0) {
      subscribers.delete(projectId);
    }
  };
}

export function notifyProjectMessagesChanged(projectId: number) {
  publish({ projectId, type: 'messages-changed', at: new Date().toISOString() });
}

export function notifyProjectTyping(projectId: number, userId: number, name: string, typing: boolean, discussionId?: number) {
  publish({ projectId, type: 'typing', userId, name, typing, discussionId, at: new Date().toISOString() });
}

function publish(event: ProjectMessageEvent) {
  const projectSubscribers = subscribers.get(event.projectId);

  if (!projectSubscribers) {
    return;
  }

  for (const subscriber of [...projectSubscribers]) {
    subscriber(event);
  }
}
