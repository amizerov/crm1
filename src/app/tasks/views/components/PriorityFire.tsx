import Image from 'next/image';

export default function PriorityFire({ className }: { className: string }) {
  return (
    <span aria-hidden="true" className={`inline-grid shrink-0 place-items-center ${className}`}>
      <Image src="/priority-fire.webp" alt="" width={96} height={96} unoptimized
        className="size-full object-contain motion-reduce:hidden" />
      <span className="hidden text-[1.25em] leading-none motion-reduce:block">🔥</span>
    </span>
  );
}
