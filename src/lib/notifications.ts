'use client';

export type NotificationType = 'success' | 'error';
export type AppNotification = { id: number; message: string; type: NotificationType };
let sequence = 0;
let notifications: AppNotification[] = [];
const empty: AppNotification[] = [];
const listeners = new Set<() => void>();
const timers = new Map<number, ReturnType<typeof setTimeout>>();
const callbacks = new Map<number, () => void>();

export function subscribeNotifications(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export const getNotifications = () => notifications;
export const getServerNotifications = () => empty;

export function dismissNotification(id: number) {
  if (!notifications.some(item => item.id === id)) return;
  clearTimeout(timers.get(id));
  timers.delete(id);
  const callback = callbacks.get(id);
  callbacks.delete(id);
  notifications = notifications.filter(item => item.id !== id);
  listeners.forEach(listener => listener());
  callback?.();
}

export function notify(message: string, type: NotificationType = 'error', onClose?: () => void) {
  const id = ++sequence;
  notifications = [...notifications, { id, message, type }];
  if (onClose) callbacks.set(id, onClose);
  if (type === 'success') timers.set(id, setTimeout(() => dismissNotification(id), 5000));
  listeners.forEach(listener => listener());
  return id;
}
