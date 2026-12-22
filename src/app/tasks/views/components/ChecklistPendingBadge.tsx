export default function ChecklistPendingBadge({ count }: { count: number }) {
  if (count === 0) return null;

  return (
    <>
      <span className="sr-only">Незакрытые пункты чеклиста: {count}</span>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-0.5 right-0.5 z-20 inline-flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-red-600 px-0.5 text-[9px] leading-none font-semibold tabular-nums text-white"
      >
        {count}
      </span>
    </>
  );
}
