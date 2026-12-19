'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import ProfileDialog from '@/app/profile/ProfileDialog';
import { notify } from '@/lib/notifications';
import { getProfileAvatar } from '@/app/profile/actions/account';
import { useRouter } from 'next/navigation';
import { logoutAction } from '@/app/(auth)/actions/login';

export default function SidebarProfile({ name, roleLabel }: { name: string; roleLabel: string }) {
  const [open, setOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [avatar, setAvatar] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const router = useRouter();
  const initials = name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();

  useEffect(() => {
    let active = true;
    getProfileAvatar().then(url => { if (active) setAvatar(url); }).catch(() => {});
    const updateAvatar = (event: Event) => {
      active = false; // A late initial request must not overwrite an uploaded or removed avatar.
      setAvatar((event as CustomEvent<string | null>).detail);
    };
    window.addEventListener('profile-avatar-updated', updateAvatar);
    return () => { active = false; window.removeEventListener('profile-avatar-updated', updateAvatar); };
  }, []);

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

    startTransition(async () => {
      try {
        const result = await logoutAction();
        if (!result.success) {
          notify('Не удалось выйти. Попробуйте ещё раз.');
          return;
        }
        router.replace('/login');
        router.refresh();
      } catch {
        notify('Не удалось выйти. Попробуйте ещё раз.');
      }
    });
  };

  return (
    <div ref={containerRef} className="relative shrink-0 p-3">
      {open && (
        <div id="sidebar-profile-menu" className="absolute bottom-full left-3 right-3 z-50 mb-1 rounded-xl border border-gray-200 bg-white p-2 shadow-xl dark:border-gray-600 dark:bg-gray-800">
          <button type="button" onClick={() => { setOpen(false); setProfileOpen(true); }} className="block w-full cursor-pointer rounded-lg px-3 py-2 text-left text-sm text-gray-800 hover:bg-gray-100 dark:text-gray-100 dark:hover:bg-gray-700">
            Профиль
          </button>
          <div className="my-1 border-t border-gray-200 dark:border-gray-700" />
          <button type="button" onClick={logout} disabled={pending} className="w-full cursor-pointer rounded-lg px-3 py-2 text-left text-sm text-red-600 hover:bg-red-50 disabled:opacity-50 dark:text-red-400 dark:hover:bg-gray-700">
            {pending ? 'Выход…' : 'Выйти'}
          </button>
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
        <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-blue-600 text-xs font-semibold text-white">{avatar ? <img src={avatar} alt="" onError={() => setAvatar(null)} className="h-full w-full object-cover" /> : initials}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium" title={name}>{name}</span>
          <span className="block text-xs text-gray-500 dark:text-gray-400">{roleLabel}</span>
        </span>
        <span aria-hidden="true" className="text-gray-500">···</span>
      </button>
      {profileOpen && <ProfileDialog onClose={() => { setProfileOpen(false); buttonRef.current?.focus(); }} />}
    </div>
  );
}
