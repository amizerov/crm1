'use client';

import { useState, useTransition } from 'react';
import ProfileWindow from '@/app/profile/ProfileWindow';
import { notify } from '@/lib/notifications';
import { createAdminUser } from './actions';

const fieldClass = 'mt-1 w-full rounded-md border border-gray-300 bg-white px-3 py-2 dark:border-gray-600 dark:bg-gray-900';

export default function CreateUserDialog({ onClose, onCreated }: {
  onClose: () => void;
  onCreated: () => void;
}) {
  const [verified, setVerified] = useState(false);
  const [active, setActive] = useState(false);
  const [pending, startTransition] = useTransition();

  function submit(formData: FormData) {
    if (pending) return;
    startTransition(async () => {
      try {
        const result = await createAdminUser(formData);
        if (result.error) {
          notify(result.error);
          return;
        }
        onCreated();
        notify('Пользователь создан', 'success');
      } catch {
        notify('Не удалось создать пользователя');
      }
    });
  }

  return (
    <ProfileWindow title="Добавить пользователя" height={600} onClose={() => { if (!pending) onClose(); }}>
      <form onSubmit={event => {
        event.preventDefault();
        submit(new FormData(event.currentTarget));
      }} className="p-4 text-sm">
        <fieldset disabled={pending} className="grid gap-3 sm:grid-cols-2">
          <label>
            Логин
            <input name="login" autoComplete="off" required maxLength={50} pattern="\S+" className={fieldClass} />
          </label>
          <label>
            Никнейм
            <input name="nicName" required maxLength={50} className={fieldClass} />
          </label>
          <label className="sm:col-span-2">
            Полное имя
            <input name="fullName" maxLength={50} className={fieldClass} />
          </label>
          <label className="sm:col-span-2">
            Электронная почта
            <input name="email" type="email" autoComplete="off" required maxLength={50} className={fieldClass} />
          </label>
          <label className="sm:col-span-2">
            Пароль
            <input name="password" type="password" autoComplete="new-password" required minLength={8} maxLength={72} className={fieldClass} />
          </label>
          <div className="space-y-2 sm:col-span-2">
            <label className="flex items-center gap-2">
              <input type="checkbox" name="verified" checked={verified} onChange={event => {
                setVerified(event.target.checked);
                if (!event.target.checked) setActive(false);
              }} />
              Подтвердить почту вручную
            </label>
            <label className="flex items-center gap-2 has-[:disabled]:opacity-60">
              <input type="checkbox" name="active" checked={active} disabled={!verified}
                onChange={event => setActive(event.target.checked)} />
              Активировать пользователя
            </label>
          </div>
        </fieldset>
        <div className="mt-6 flex justify-end gap-3">
          <button type="button" onClick={onClose} disabled={pending}
            className="rounded-md bg-gray-200 px-4 py-2 hover:bg-gray-300 disabled:opacity-50 dark:bg-gray-700 dark:hover:bg-gray-600">
            Отмена
          </button>
          <button type="submit" disabled={pending} className="rounded-md bg-blue-600 px-4 py-2 text-white hover:bg-blue-700 disabled:opacity-50">
            {pending ? 'Создаём…' : 'Создать'}
          </button>
        </div>
      </form>
    </ProfileWindow>
  );
}
