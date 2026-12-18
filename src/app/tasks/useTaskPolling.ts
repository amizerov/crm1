'use client';

import { useEffect } from 'react';
import type { getTasks } from './actions/getTasks';
import type { TaskDependency } from './taskDependencies';

type Tasks = Awaited<ReturnType<typeof getTasks>>;

export interface TaskSnapshot {
  tasks: Tasks;
  expandedTasks?: Tasks;
  dependencies?: TaskDependency[];
}

export function useTaskPolling(
  companyId: number,
  enabled: boolean,
  includeHidden: boolean,
  onSnapshot: (snapshot: TaskSnapshot) => void,
  refreshVersion = 0,
  projectId = 0,
) {
  useEffect(() => {
    if (!enabled) return;

    const controller = new AbortController();
    const search = new URLSearchParams({ companyId: String(companyId) });
    if (includeHidden) search.set('includeHidden', 'true');
    if (projectId) search.set('projectId', String(projectId));
    let pending = false;

    const refresh = async () => {
      if (pending || document.visibilityState !== 'visible') return;
      pending = true;
      try {
        const response = await fetch(`/api/tasks?${search}`, { signal: controller.signal, cache: 'no-store' });
        if (!response.ok) return;
        const snapshot: TaskSnapshot = await response.json();
        if (!controller.signal.aborted) onSnapshot(snapshot);
      } catch {
        // Keep the last successful snapshot during a connection failure.
      } finally {
        pending = false;
      }
    };

    const timer = window.setInterval(refresh, 10_000);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('online', refresh);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('online', refresh);
    };
  }, [companyId, enabled, includeHidden, onSnapshot, refreshVersion, projectId]);
}
