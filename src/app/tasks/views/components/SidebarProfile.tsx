'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { logoutAction } from '@/app/(auth)/actions/login';

export default function SidebarProfile({ name }: { name: string }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const [pending, startTransition] = useTransition();
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const router = useRouter();
  const initials = name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();

  useEffect(() => {
    if (!open) return;
    const handlePointer = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', handlePointer);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('pointerdown', handlePointer);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const logout = () => {
    setError('');
    startTransition(async () => {
      try {
        const result = await logoutAction();
        if (!result.success) {
          setError('Не удалось выйти. Попробуйте ещё раз.');
          return;
        }
        router.replace('/login');
        router.refresh();
      } catch {
        setError('Не удалось выйти. Попробуйте ещё раз.');
      }
    });
  };

  return (
    <div ref={containerRef} className="relative shrink-0 p-3">
      {open && (
        <div id="sidebar-profile-menu" className="absolute bottom-full left-3 right-3 z-50 mb-1 rounded-xl border border-gray-200 bg-white p-2 shadow-xl dark:border-gray-600 dark:bg-gray-800">
          <Link href="/profile" onClick={() => setOpen(false)} className="block rounded-lg px-3 py-2 text-sm text-gray-800 hover:bg-gray-100 dark:text-gray-100 dark:hover:bg-gray-700">
            Профиль
          </Link>
          <div className="my-1 border-t border-gray-200 dark:border-gray-700" />
          <button type="button" onClick={logout} disabled={pending} className="w-full cursor-pointer rounded-lg px-3 py-2 text-left text-sm text-red-600 hover:bg-red-50 disabled:opacity-50 dark:text-red-400 dark:hover:bg-gray-700">
            {pending ? 'Выход…' : 'Выйти'}
          </button>
          {error && <p role="alert" className="px-3 text-xs text-red-600 dark:text-red-400">{error}</p>}
        </div>
      )}
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls="sidebar-profile-menu"
        onClick={() => setOpen(value => !value)}
        className="flex w-full cursor-pointer items-center gap-3 rounded-xl p-2 text-left text-gray-900 transition-colors hover:bg-gray-100 dark:text-gray-100 dark:hover:bg-gray-700"
      >
        <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-600 text-xs font-semibold text-white">{initials}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium" title={name}>{name}</span>
          <span className="block text-xs text-gray-500 dark:text-gray-400">Учётная запись</span>
        </span>
        <span aria-hidden="true" className="text-gray-500">···</span>
      </button>
    </div>
  );
}
