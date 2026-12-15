'use client';

import { useState, useTransition } from 'react';
import ConfirmDialog from '@/components/ConfirmDialog';
import { notify } from '@/lib/notifications';
import { setUserAccess } from './actions';

type Props = {
  userId: number;
  name: string;
  active: boolean;
  canActivate: boolean;
};

export default function UserAccessButton({ userId, name, active, canActivate }: Props) {
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();
  const label = active ? 'Закрыть' : 'Активировать';

  const changeAccess = () => {
    setConfirming(false);
    startTransition(async () => {
      try {
        const result = await setUserAccess(userId, !active);
        if (result.error) {
          notify(result.error, 'error');
          return;
        }
        notify(active ? 'Доступ пользователя закрыт' : 'Пользователь активирован', 'success');
      } catch {
        notify('Не удалось изменить доступ пользователя', 'error');
      }
    });
  };

  return (
    <>
      <button
        type="button"
        aria-label={active ? `Закрыть доступ пользователю ${name}` : `Активировать пользователя ${name}`}
        disabled={pending || (!active && !canActivate)}
        onClick={() => active ? setConfirming(true) : changeAccess()}
        className={'rounded-md border px-3 py-1.5 font-medium enabled:cursor-pointer disabled:opacity-50 ' +
          (active
            ? 'border-red-300 text-red-700 enabled:hover:bg-red-50 dark:border-red-800 dark:text-red-300 dark:enabled:hover:bg-red-950'
            : 'border-green-700 bg-green-700 text-white enabled:hover:bg-green-800')}
      >
        {pending ? 'Сохранение…' : label}
      </button>
      {confirming && (
        <ConfirmDialog
          title="Закрыть доступ пользователю?"
          message={'Доступ к системе для пользователя «' + name + '» будет закрыт.'}
          confirmLabel="Закрыть"
          onCancel={() => setConfirming(false)}
          onConfirm={changeAccess}
        />
      )}
    </>
  );
}
