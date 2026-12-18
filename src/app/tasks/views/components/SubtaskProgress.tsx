export interface SubtaskCounts {
  completed: number;
  total: number;
}

interface SubtaskProgressProps {
  counts?: SubtaskCounts;
  size?: 'compact' | 'large';
  onOpen?: () => void;
  className?: string;
}

export default function SubtaskProgress({ counts, size = 'compact', onOpen, className = '' }: SubtaskProgressProps) {
  const percent = counts?.total ? (counts.completed / counts.total) * 100 : 0;
  const dimensions = size === 'large'
    ? 'min-h-9 gap-2 rounded-md px-3 text-sm shadow-xs'
    : 'min-h-4 gap-1 rounded px-1.5 text-[10px] leading-3';
  const frame = `relative inline-flex shrink-0 items-center justify-center overflow-hidden border border-slate-300 bg-slate-50 font-medium whitespace-nowrap text-slate-800 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 ${dimensions} ${className}`;
  const content = (
    <>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 bg-emerald-200 transition-[width,background-color] group-hover/subtasks:bg-emerald-300 dark:bg-emerald-800 dark:group-hover/subtasks:bg-emerald-700"
        style={{ width: `${percent}%` }}
      />
      <span className="relative">Подзадачи</span>
      {counts && <span className="relative tabular-nums">{counts.completed} из {counts.total}</span>}
    </>
  );

  if (!onOpen) return <span className={frame}>{content}</span>;

  return (
    <button
      type="button"
      className={`group/subtasks cursor-pointer transition-colors hover:border-slate-400 hover:bg-slate-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-500 dark:hover:border-slate-500 dark:hover:bg-slate-700 ${frame}`}
      onMouseDown={event => event.stopPropagation()}
      onClick={event => {
        event.stopPropagation();
        onOpen();
      }}
    >
      {content}
    </button>
  );
}
