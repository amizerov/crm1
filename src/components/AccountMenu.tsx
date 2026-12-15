'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState, useTransition } from 'react';
import { logoutAction } from '@/app/(auth)/actions/login';
import { notify } from '@/lib/notifications';

export default function AccountMenu({ name, initialAvatar }: { name: string; initialAvatar: string | null }) {
  const [avatar, setAvatar] = useState(initialAvatar);
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const router = useRouter();
  const initials = name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();

  useEffect(() => {
    function updateAvatar(event: Event) {
      setAvatar((event as CustomEvent<string | null>).detail);
    }

    window.addEventListener('profile-avatar-updated', updateAvatar);
    return () => window.removeEventListener('profile-avatar-updated', updateAvatar);
  }, []);

  useEffect(() => {
    if (!open) return;

    function closeOutside(event: PointerEvent) {
      if (event.target instanceof Node && !containerRef.current?.contains(event.target)) setOpen(false);
    }

    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [open]);

  function logout() {
    startTransition(async () => {
      try {
        const result = await logoutAction();
        if (!result.success) {
          notify(result.error || 'Не удалось выйти из аккаунта');
          return;
        }
        setOpen(false);
        router.replace('/login');
        router.refresh();
      } catch {
        notify('Не удалось выйти из аккаунта');
      }
    });
  }

  return (
    <div
      ref={containerRef}
      className="relative shrink-0"
      onBlur={event => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={event => {
        if (open && event.key === 'Escape') {
          event.stopPropagation();
          setOpen(false);
          triggerRef.current?.focus();
        }
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        aria-label={name + ', меню профиля'}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen(value => !value)}
        className="flex h-10 cursor-pointer items-center gap-2 rounded-full p-1 pr-2 text-gray-600 hover:bg-gray-200 aria-expanded:bg-gray-200 dark:text-gray-300 dark:hover:bg-gray-700 dark:aria-expanded:bg-gray-700"
      >
        <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center overflow-hidden rounded-full bg-blue-700 text-xs font-semibold text-white">
          {avatar
            ? <Image src={avatar} alt="" width={32} height={32} unoptimized onError={() => setAvatar(null)} className="size-full object-cover" />
            : initials}
        </span>
        <span title={name} className="max-w-[clamp(4rem,24vw,16rem)] truncate text-sm font-medium text-gray-800 dark:text-gray-100">
          {name}
        </span>
        <span aria-hidden="true" className={'size-1.5 shrink-0 border-r border-b transition-transform ' + (open ? '-rotate-[135deg]' : 'rotate-45')} />
      </button>
      {open && (
        <div id={panelId} className="absolute right-0 top-full z-50 mt-2 w-40 rounded-xl border border-gray-200 bg-white p-1.5 shadow-lg dark:border-gray-700 dark:bg-gray-800">
          <Link
            href="/profile"
            onNavigate={() => setOpen(false)}
            className="block rounded-lg px-3 py-2 text-sm font-medium text-gray-800 no-underline hover:bg-gray-100 dark:text-gray-100 dark:hover:bg-gray-700"
          >
            Профиль
          </Link>
          <button
            type="button"
            onClick={logout}
            disabled={pending}
            className="block w-full cursor-pointer rounded-lg px-3 py-2 text-left text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50 dark:text-red-300 dark:hover:bg-gray-700"
          >
            {pending ? 'Выход…' : 'Выход'}
          </button>
        </div>
      )}
    </div>
  );
}
