'use client';

import { useState } from 'react';
import ProfileWindow from './ProfileWindow';
import { changeAdminProfilePassword, changeProfilePassword } from './actions/account';
import { notify } from '@/lib/notifications';

const inputClass = 'mt-1 w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100';

export default function PasswordDialog({ onClose, managedUserId }: { onClose: () => void; managedUserId?: number }) {
  const [saving, setSaving] = useState(false);

  return (
    <ProfileWindow title="Смена пароля" width={380} height={390} onClose={onClose}>
      <form className="space-y-3 p-4" onSubmit={async event => {
        event.preventDefault();
        const form = event.currentTarget;
        const data = new FormData(form);
        setSaving(true);
        try {
          const result = managedUserId === undefined
            ? await changeProfilePassword(data)
            : await changeAdminProfilePassword(managedUserId, data);
          if (result.success) {
            form.reset();
            notify('Пароль изменён', 'success');
            if (managedUserId !== undefined) onClose();
          } else notify(result.error || 'Не удалось изменить пароль');
        } catch { notify('Не удалось изменить пароль'); }
        finally { setSaving(false); }
      }}>
        <label className="block text-xs">
          {managedUserId === undefined ? 'Текущий пароль' : 'Текущий пароль администратора'}
          <input name="currentPassword" type="password" autoComplete="current-password" required className={inputClass} />
        </label>
        <label className="block text-xs">Новый пароль<input name="newPassword" type="password" autoComplete="new-password" minLength={8} required className={inputClass} /></label>
        <label className="block text-xs">Повторите новый пароль<input name="confirmPassword" type="password" autoComplete="new-password" minLength={8} required className={inputClass} /></label>
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="cursor-pointer rounded-md bg-gray-200 px-3 py-2 text-sm text-gray-800 dark:bg-gray-700 dark:text-gray-100">Закрыть</button>
          <button disabled={saving} className="cursor-pointer rounded-md bg-blue-600 px-3 py-2 text-sm text-white hover:bg-blue-700 disabled:cursor-wait disabled:opacity-50">{saving ? 'Сохранение…' : 'Сменить пароль'}</button>
        </div>
      </form>
    </ProfileWindow>
  );
}
