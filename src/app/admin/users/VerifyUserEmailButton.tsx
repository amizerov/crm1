'use client';

import { useTransition } from 'react';
import { useConfirmation } from '@/components/ConfirmationProvider';
import { notify } from '@/lib/notifications';
import { verifyAdminUserEmail } from './actions';

export default function VerifyUserEmailButton({ userId, email }: { userId: number; email: string }) {
  const requestConfirmation = useConfirmation();
  const [pending, startTransition] = useTransition();

  async function verify() {
    if (!await requestConfirmation({
      title: 'Подтвердить почту?',
      message: `Адрес ${email} будет отмечен как подтверждённый вручную.`,
      confirmLabel: 'Подтвердить',
      variant: 'neutral',
    })) return;

    startTransition(async () => {
      try {
        const result = await verifyAdminUserEmail(userId, email);
        if (result.error) notify(result.error);
        else notify('Почта подтверждена', 'success');
      } catch {
        notify('Не удалось подтвердить почту');
      }
    });
  }

  return (
    <button type="button" onClick={verify} disabled={pending}
      className="mt-1 rounded text-xs font-medium text-blue-700 hover:underline disabled:opacity-50 dark:text-blue-300">
      {pending ? 'Подтверждаем…' : 'Подтвердить почту'}
    </button>
  );
}
