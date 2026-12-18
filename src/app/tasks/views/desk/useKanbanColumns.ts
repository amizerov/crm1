'use client';

import { useEffect, useMemo, useState } from 'react';
import { hiddenKanbanStatuses } from '../../hiddenKanbanStatuses';
import type { StatusTask } from '@/app/projects/actions/statusActions';

interface Preferences {
  order: number[];
  names: Record<number, string>;
  hidden: Record<number, boolean>;
  showHidden: boolean;
  locked: boolean;
}

const initial: Preferences = { order: [], names: {}, hidden: {}, showHidden: false, locked: true };

function readPreferences(key: string): Preferences {
  try {
    const saved: Partial<Preferences> | null = JSON.parse(localStorage.getItem(key) ?? 'null');
    return {
      order: Array.isArray(saved?.order) ? saved.order.filter(Number.isInteger) : [],
      names: saved?.names ?? {},
      hidden: saved?.hidden ?? {},
      showHidden: saved?.showHidden === true,
      locked: saved?.locked !== false,
    };
  } catch {
    return initial;
  }
}

export function useKanbanColumns(userId: number, projectId: number, statuses: StatusTask[], expandedLoaded: boolean) {
  const key = `kanbanColumns:${userId}:${projectId}`;
  const [stored, setStored] = useState<{ key: string; preferences: Preferences }>();
  const preferences = stored?.key === key ? stored.preferences : initial;

  useEffect(() => {
    setStored({ key, preferences: readPreferences(key) });
  }, [key]);

  const ordered = useMemo(() => {
    const byId = new Map(statuses.map(status => [status.id, status]));
    const ids = [...new Set([...preferences.order, ...byId.keys()])];
    return ids.flatMap(id => {
      const status = byId.get(id);
      if (!status) return [];
      const initiallyHidden = hiddenKanbanStatuses.some(name => name === status.status);
      const name = preferences.names[id];
      const hidden = preferences.hidden[id];
      return [{
        ...status,
        initiallyHidden,
        displayName: typeof name === 'string' && name.trim() ? name : status.status,
        hidden: typeof hidden === 'boolean' ? hidden : initiallyHidden,
      }];
    });
  }, [statuses, preferences]);

  const columns = useMemo(() => ordered.filter(column =>
    (!column.hidden || preferences.showHidden) && (!column.initiallyHidden || expandedLoaded)
  ), [ordered, preferences.showHidden, expandedLoaded]);

  function save(next: Preferences) {
    setStored({ key, preferences: next });
    try { localStorage.setItem(key, JSON.stringify(next)); }
    catch { /* Settings still apply to the open board when browser storage is unavailable. */ }
  }

  return {
    columns,
    showHidden: preferences.showHidden,
    hasHidden: ordered.some(column => column.hidden),
    locked: preferences.locked,
    toggleLock: () => save({ ...preferences, locked: !preferences.locked }),
    toggleShowHidden: () => save({ ...preferences, showHidden: !preferences.showHidden }),
    rename: (id: number, displayName: string) => {
      if (preferences.locked) return;
      const name = displayName.trim();
      if (name) save({ ...preferences, names: { ...preferences.names, [id]: name } });
    },
    toggleHidden: (id: number) => {
      if (preferences.locked) return;
      const column = ordered.find(item => item.id === id);
      if (column) save({ ...preferences, hidden: { ...preferences.hidden, [id]: !column.hidden } });
    },
    move: (id: number, direction: -1 | 1) => {
      if (preferences.locked) return;
      const index = columns.findIndex(column => column.id === id);
      const neighbor = index < 0 ? undefined : columns[index + direction];
      if (!neighbor) return;
      const order = ordered.map(column => column.id === id ? neighbor.id : column.id === neighbor.id ? id : column.id);
      save({ ...preferences, order });
    },
  };
}
