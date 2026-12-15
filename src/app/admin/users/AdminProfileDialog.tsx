'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import ProfileAccountSettings from '@/app/profile/ProfileAccountSettings';
import ProfileForm from '@/app/profile/ProfileForm';
import ProfileWindow from '@/app/profile/ProfileWindow';
import { getAdminProfileDialogData } from '@/app/profile/actions/account';
import { notify } from '@/lib/notifications';
import ConfirmDialog from '@/components/ConfirmDialog';
import { deleteAdminUser, updateAdminUserProfile } from './actions';

type ProfileData = NonNullable<Awaited<ReturnType<typeof getAdminProfileDialogData>>>;

export default function AdminProfileDialog({ userId, initialData, onClose }: {
  userId: number;
  initialData?: ProfileData;
  onClose?: () => void;
}) {
  const [data, setData] = useState(initialData);
  const [failed, setFailed] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, startDeleting] = useTransition();
  const router = useRouter();

  useEffect(() => {
    if (initialData) return;
    let active = true;

    const handleError = () => {
      if (!active) return;
      setFailed(true);
      notify('Не удалось загрузить профиль пользователя');
    };

    getAdminProfileDialogData(userId).then(result => {
      if (!active) return;
      if (result) setData(result);
      else handleError();
    }).catch(handleError);

    return () => { active = false; };
  }, [initialData, userId]);

  const close = onClose ?? (() => router.replace('/admin/users'));
  const user = data?.user;
  const name = user?.fullName?.trim() || user?.nicName?.trim() || user?.login?.trim() || user?.email?.trim();

  function removeUser() {
    startDeleting(async () => {
      try {
        const result = await deleteAdminUser(userId);
        if (result.error) {
          notify(result.error);
          return;
        }
        if (result.avatarError) notify(result.avatarError);
        else notify('Пользователь удалён', 'success');
        close();
      } catch {
        notify('Не удалось удалить пользователя');
      }
    });
  }

  return (
    <ProfileWindow title="Профиль" width={600} onClose={close}>
      {data && user ? (
        <ProfileAccountSettings initialAvatar={data.avatarUrl} managedUserId={userId}>
          <ProfileForm
            user={user}
            embedded
            saveProfile={formData => updateAdminUserProfile(userId, formData)}
            onCancel={close}
            onSaved={close}
            onDelete={userId === 1 ? undefined : () => setConfirmDelete(true)}
          />
        </ProfileAccountSettings>
      ) : !failed && <p role="status" className="p-5 text-sm">Загрузка профиля…</p>}
      {confirmDelete && (
        <ConfirmDialog
          title="Удалить пользователя?"
          message={`Учётная запись «${name || `№${userId}`}» будет удалена без возможности восстановления.`}
          pending={deleting}
          onCancel={() => setConfirmDelete(false)}
          onConfirm={removeUser}
        />
      )}
    </ProfileWindow>
  );
}
