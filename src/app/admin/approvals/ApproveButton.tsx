'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { notify } from '@/lib/notifications';
import { approveUser } from './actions';

export default function ApproveButton({ userId }: { userId: number }) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  return <button disabled={pending} className="cursor-pointer rounded bg-green-700 px-3 py-2 text-white disabled:opacity-50" onClick={() => startTransition(async () => {
    try {
      const result = await approveUser(userId);
      if (result.error) notify(result.error, 'error');
      else { notify('Пользователь одобрен', 'success'); router.refresh(); }
    } catch { notify('Не удалось одобрить пользователя', 'error'); }
  })}>{pending ? 'Подтверждение…' : 'Одобрить'}</button>;
}
