export type ProjectMessageEvent = { projectId: number; at: string } & (
  { type: 'messages-changed' } |
  { type: 'typing'; userId: number; name: string; typing: boolean } |
  { type: 'presence'; onlineUserIds: number[] }
);

type ProjectMessageSubscriber = (event: ProjectMessageEvent) => void;

const globalProjectMessageEvents = globalThis as typeof globalThis & {
  projectChatSubscribers?: Map<number, Map<ProjectMessageSubscriber, number>>;
};

const subscribers =
  globalProjectMessageEvents.projectChatSubscribers ??
  new Map<number, Map<ProjectMessageSubscriber, number>>();

globalProjectMessageEvents.projectChatSubscribers = subscribers;

export function subscribeProjectMessages(
  projectId: number,
  userId: number,
  subscriber: ProjectMessageSubscriber
) {
  const projectSubscribers = subscribers.get(projectId) ?? new Map<ProjectMessageSubscriber, number>();
  projectSubscribers.set(subscriber, userId);
  subscribers.set(projectId, projectSubscribers);
  publishPresence(projectId, projectSubscribers);

  return () => {
    if (!projectSubscribers.delete(subscriber)) return;
    if (projectSubscribers.size === 0) {
      subscribers.delete(projectId);
    } else {
      publishPresence(projectId, projectSubscribers);
    }
  };
}

function publishPresence(projectId: number, projectSubscribers: Map<ProjectMessageSubscriber, number>) {
  publish({
    projectId,
    type: 'presence',
    onlineUserIds: [...new Set(projectSubscribers.values())],
    at: new Date().toISOString(),
  });
}

export function notifyProjectMessagesChanged(projectId: number) {
  publish({ projectId, type: 'messages-changed', at: new Date().toISOString() });
}

export function notifyProjectTyping(projectId: number, userId: number, name: string, typing: boolean) {
  publish({ projectId, type: 'typing', userId, name, typing, at: new Date().toISOString() });
}

function publish(event: ProjectMessageEvent) {
  const projectSubscribers = subscribers.get(event.projectId);

  if (!projectSubscribers) {
    return;
  }

  for (const subscriber of [...projectSubscribers.keys()]) {
    subscriber(event);
  }
}
