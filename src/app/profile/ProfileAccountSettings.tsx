'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import Image from 'next/image';
import { getProfileAvatar, uploadProfileAvatar, removeProfileAvatar, uploadAdminProfileAvatar, removeAdminProfileAvatar } from './actions/account';
import PasswordDialog from './PasswordDialog';
import { notify } from '@/lib/notifications';

export default function ProfileAccountSettings({ initialAvatar, managedUserId, children }: {
  initialAvatar?: string | null;
  managedUserId?: number;
  children?: ReactNode;
}) {
  const [avatar, setAvatar] = useState(initialAvatar || null);
  const [uploading, setUploading] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (initialAvatar !== undefined || managedUserId !== undefined) return;
    let active = true;
    getProfileAvatar().then(url => { if (active) setAvatar(url); }).catch(() => {});
    return () => { active = false; };
  }, [initialAvatar, managedUserId]);

  const updateAvatar = (url: string | null) => {
    setAvatar(url);
    if (managedUserId === undefined || managedUserId === 1) {
      window.dispatchEvent(new CustomEvent('profile-avatar-updated', { detail: url }));
    }
  };

  const upload = async (file: File) => {
    if (file.size > 2 * 1024 * 1024) {
      notify('Выберите изображение размером до 2 МБ');
      return;
    }
    const data = new FormData();
    data.set('avatar', file);
    setUploading(true);
    try {
      const result = managedUserId === undefined
        ? await uploadProfileAvatar(data)
        : await uploadAdminProfileAvatar(managedUserId, data);
      if (result.success === true) {
        updateAvatar(result.avatarUrl || null);
        notify('Аватар обновлён', 'success');
      } else notify(result.error || 'Не удалось сохранить аватар');
    } catch { notify('Не удалось загрузить аватар'); }
    finally { setUploading(false); }
  };

  return (
    <div className="text-gray-900 dark:text-gray-100">
      <div className="px-4 pt-4 pb-1">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative shrink-0">
          <button type="button" disabled={uploading} onClick={() => fileRef.current?.click()} aria-label="Изменить аватар" title="Изменить аватар" className="flex h-14 w-14 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-full bg-blue-100 text-2xl text-blue-700 ring-1 ring-gray-200 hover:ring-blue-500 disabled:cursor-wait disabled:opacity-50 dark:bg-gray-700 dark:text-gray-200 dark:ring-gray-600">
            {avatar ? <Image src={avatar} alt="Аватар пользователя" width={56} height={56} unoptimized className="h-full w-full object-cover" /> : <span aria-hidden="true">👤</span>}
          </button>
          {avatar && <button type="button" aria-label="Удалить аватар" title="Удалить аватар" disabled={uploading} className="absolute -right-0.5 -top-0.5 flex h-3.5 w-3.5 cursor-pointer items-center justify-center rounded-full bg-gray-700 text-[10px] leading-none text-white shadow hover:bg-gray-600 disabled:cursor-wait disabled:opacity-50" onClick={async () => {
            setUploading(true);
            try {
              const result = managedUserId === undefined
                ? await removeProfileAvatar()
                : await removeAdminProfileAvatar(managedUserId);
              if (result.success) {
                updateAvatar(null);
                notify('Аватар удалён', 'success');
              } else notify(result.error || 'Не удалось удалить аватар');
            } catch { notify('Не удалось удалить аватар'); }
            finally { setUploading(false); }
          }}>×</button>}
          </div>
          <div className="min-w-0 flex-1">
            <button type="button" disabled={uploading} onClick={() => fileRef.current?.click()} className="cursor-pointer text-sm font-medium text-blue-700 hover:underline disabled:cursor-wait dark:text-blue-400">{uploading ? 'Загрузка…' : 'Изменить фото'}</button>
            <p className="m-0 mt-1 text-[11px] text-gray-500 dark:text-gray-400">JPG, PNG или WebP, до 2 МБ</p>
          </div>
          <button type="button" onClick={() => setPasswordOpen(true)} className="cursor-pointer rounded-md border border-gray-300 px-3 py-2 text-xs hover:bg-gray-100 dark:border-gray-600 dark:hover:bg-gray-700">Сменить пароль</button>
          <input ref={fileRef} aria-label="Выбрать аватар" type="file" accept="image/jpeg,image/png,image/webp" disabled={uploading} className="hidden" onChange={event => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (file) void upload(file);
          }} />
        </div>
      </div>
      {children}
      {passwordOpen && <PasswordDialog managedUserId={managedUserId} onClose={() => setPasswordOpen(false)} />}
    </div>
  );
}
