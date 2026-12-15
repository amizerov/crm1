'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { dismissNotification, getNotifications, getServerNotifications, subscribeNotifications } from '@/lib/notifications';

export default function NotificationViewport() {
  const notifications = useSyncExternalStore(subscribeNotifications, getNotifications, getServerNotifications);
  const [target, setTarget] = useState<HTMLElement | null>(null);
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Keep notifications clickable above native modal dialogs in the top layer.
    const updateTarget = () => {
      const dialogs = document.querySelectorAll<HTMLDialogElement>('dialog[open]');
      setTarget(dialogs[dialogs.length - 1] || document.body);
    };
    updateTarget();
    const observer = new MutationObserver(updateTarget);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['open'] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const host = hostRef.current;
    // A dialog can be removed before its MutationObserver moves the portal.
    if (!host?.isConnected || notifications.length === 0) return;
    if (!host.matches(':popover-open')) host.showPopover?.();
    return () => {
      if (host.isConnected && host.matches(':popover-open')) host.hidePopover?.();
    };
  }, [target, notifications.length]);

  if (!target || !notifications.length) return null;
  return createPortal(
    <div ref={hostRef} popover="manual" aria-label="Уведомления" className="fixed m-0 flex max-h-[calc(100dvh-32px)] flex-col gap-3 overflow-y-auto border-0 bg-transparent p-0 text-white [pointer-events:none] backdrop:bg-transparent" style={{ inset: '16px 16px auto auto', width: 'min(380px, calc(100dvw - 32px))', zIndex: 2147483647 }}>
      {notifications.map(item => (
        <div key={item.id} role={item.type === 'error' ? 'alert' : 'status'} className={`pointer-events-auto flex shrink-0 items-start gap-3 rounded-xl px-4 py-3 shadow-xl ${item.type === 'error' ? 'bg-red-700' : 'bg-green-700'}`}>
          <span aria-hidden="true" className="text-lg">{item.type === 'error' ? '!' : '✓'}</span>
          <div className="min-w-0 flex-1 break-words text-sm">
            <p className="m-0 font-semibold">{item.type === 'error' ? 'Ошибка' : 'Успешно'}</p>
            <p className="m-0 mt-1">{item.message}</p>
          </div>
          <button type="button" aria-label="Закрыть уведомление" onClick={() => dismissNotification(item.id)} className="-mr-1 -mt-1 flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded text-xl hover:bg-white/20">×</button>
        </div>
      ))}
    </div>, target,
  );
}
