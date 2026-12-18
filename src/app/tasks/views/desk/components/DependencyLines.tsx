'use client';

import { useEffect, useId, useState, type RefObject } from 'react';
import type { TaskDependency } from '../../../taskDependencies';
import { dependencyPath } from './dependencyPath';

interface Props {
  boardRef: RefObject<HTMLDivElement | null>;
  links: TaskDependency[];
  selectedTaskId?: number;
  rightPanelWidth: number;
  tasks: readonly { id: number }[];
}

function measurePaths(board: HTMLDivElement, links: TaskDependency[], rightPanelWidth: number) {
  const bounds = board.getBoundingClientRect();
  const right = bounds.right - rightPanelWidth;
  const columns = Array.from(board.querySelectorAll<HTMLElement>('[data-status-id]')).flatMap(column => {
    const viewport = column.querySelector('[data-tasks-container]')?.getBoundingClientRect();
    return viewport ? [{ column, viewport, rect: column.getBoundingClientRect() }] : [];
  }).sort((a, b) => a.rect.left - b.rect.left);
  const cards = new Map(Array.from(board.querySelectorAll<HTMLElement>('[data-kanban-task-id]'))
    .map(card => {
      const owner = card.closest('[data-status-id]');
      return [Number(card.dataset.kanbanTaskId), {
        rect: card.getBoundingClientRect(),
        columnIndex: columns.findIndex(({ column }) => column === owner),
      }] as const;
    }));

  function endpoint(id: number) {
    const card = cards.get(id);
    if (!card || card.columnIndex < 0) return;
    const { rect, columnIndex } = card;
    const { viewport } = columns[columnIndex];
    const y = (rect.top + rect.bottom) / 2;
    if (y < Math.max(viewport.top, bounds.top) || y > Math.min(viewport.bottom, bounds.bottom)
      || rect.left < bounds.left || rect.right > right) return;
    return { rect, columnIndex, y };
  }

  const obstacles = columns.map(({ viewport }, index) => Array.from(cards.values()).flatMap(card => {
    if (card.columnIndex !== index) return [];
    const top = Math.max(card.rect.top, viewport.top, bounds.top);
    const bottom = Math.min(card.rect.bottom, viewport.bottom, bounds.bottom);
    return top < bottom ? [{ top: top - bounds.top - 2, bottom: bottom - bounds.top + 2 }] : [];
  }));
  const limits = {
    top: Math.max(0, ...columns.map(({ viewport }) => viewport.top - bounds.top - 3)),
    bottom: bounds.height - 2,
  };
  const gutterX = (index: number) => (columns[index].rect.right + columns[index + 1].rect.left) / 2;

  return links.flatMap(link => {
    const from = endpoint(link.predecessorId);
    const to = endpoint(link.successorId);
    if (!from || !to) return [];
    const sameColumn = from.columnIndex === to.columnIndex;
    const columnRect = columns[from.columnIndex].rect;
    const rightGutter = Math.max(from.rect.right, to.rect.right) + 2;
    const leftGutter = Math.min(from.rect.left, to.rect.left) - 2;
    const canUseLeft = leftGutter >= bounds.left && leftGutter >= columnRect.left;
    const canUseRight = rightGutter <= right && rightGutter <= columnRect.right;
    if (sameColumn && !canUseLeft && !canUseRight) return [];
    const rightDistance = 2 * rightGutter - from.rect.right - to.rect.right;
    const leftDistance = from.rect.left + to.rect.left - 2 * leftGutter;
    const fromRight = sameColumn
      ? canUseRight && (!canUseLeft || rightDistance <= leftDistance)
      : from.columnIndex < to.columnIndex;
    const toRight = sameColumn ? fromRight : !fromRight;
    const first = Math.min(from.columnIndex, to.columnIndex);
    const last = Math.max(from.columnIndex, to.columnIndex);
    const gutters = sameColumn
      ? [fromRight ? rightGutter : leftGutter]
      : Array.from({ length: last - first }, (_, index) => gutterX(first + index));
    const between = obstacles.slice(first + 1, last);
    if (!sameColumn && !fromRight) {
      gutters.reverse();
      between.reverse();
    }

    const point = (item: typeof from, rightSide: boolean) => ({
      x: (rightSide ? item.rect.right : item.rect.left) - bounds.left,
      y: item.y - bounds.top,
    });
    const path = dependencyPath(point(from, fromRight), point(to, toRight),
      gutters.map(x => x - bounds.left), between, limits);
    return path ? [{ link, path }] : [];
  });
}

export default function DependencyLines({ boardRef, links, selectedTaskId, rightPanelWidth, tasks }: Props) {
  const arrowId = useId();
  const [paths, setPaths] = useState<ReturnType<typeof measurePaths>>([]);
  useEffect(() => {
    const board = boardRef.current;
    if (!board || !selectedTaskId) return;
    const active = links.filter(link => link.predecessorId === selectedTaskId || link.successorId === selectedTaskId);
    let frame = 0;
    const refresh = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => setPaths(measurePaths(board, active, rightPanelWidth)));
    };
    const observer = new ResizeObserver(refresh);
    observer.observe(board);
    board.querySelectorAll('[data-status-id], [data-kanban-task-id]').forEach(element => observer.observe(element));
    board.addEventListener('scroll', refresh, true);
    refresh();
    return () => {
      observer.disconnect();
      board.removeEventListener('scroll', refresh, true);
      window.cancelAnimationFrame(frame);
    };
  }, [boardRef, links, selectedTaskId, rightPanelWidth, tasks]);

  if (!selectedTaskId || !links.length) return null;
  return (
    <svg aria-hidden="true" className="pointer-events-none absolute inset-0 z-10 h-full w-full text-slate-500 dark:text-slate-400">
      <defs>
        <marker id={arrowId} markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto" markerUnits="userSpaceOnUse">
          <path d="M 0 0 L 6 3 L 0 6 Z" fill="currentColor" />
        </marker>
      </defs>
      {paths.map(({ link, path }) => (
        <path key={`${link.predecessorId}-${link.successorId}`} d={path}
          fill="none" stroke="currentColor" strokeWidth="1.25" markerEnd={`url(#${arrowId})`}
          strokeDasharray={link.dependencyType === 'SS' ? '4 3' : undefined} />
      ))}
    </svg>
  );
}
