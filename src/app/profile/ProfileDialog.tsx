'use client';

import { useEffect, useState } from 'react';
import ProfileForm from './ProfileForm';
import ProfileAccountSettings from './ProfileAccountSettings';
import ProfileWindow from './ProfileWindow';
import { getProfileDialogData } from './actions/account';

export default function ProfileDialog({ onClose }: { onClose: () => void }) {
  const [data, setData] = useState<Awaited<ReturnType<typeof getProfileDialogData>> | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    getProfileDialogData().then(result => { if (active) setData(result); })
      .catch(() => { if (active) setError('Не удалось загрузить профиль. Закройте окно и попробуйте снова.'); });
    return () => { active = false; };
  }, []);

  return (
    <ProfileWindow title="Профиль" width={480} onClose={onClose}>
      {error ? <p role="alert" className="p-5 text-sm text-red-600 dark:text-red-400">{error}</p> : !data ? <p role="status" className="p-5 text-sm">Загрузка профиля…</p> : (
        <ProfileAccountSettings initialAvatar={data.avatarUrl}>
          <ProfileForm user={data.user} embedded onCancel={onClose} onSaved={async () => { setData(await getProfileDialogData()); }} />
        </ProfileAccountSettings>
      )}
    </ProfileWindow>
  );
}
