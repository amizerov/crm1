'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import ProfileAccountSettings from '@/app/profile/ProfileAccountSettings';
import ProfileForm from '@/app/profile/ProfileForm';
import ProfileWindow from '@/app/profile/ProfileWindow';
import { getAdminProfileDialogData } from '@/app/profile/actions/account';
import { notify } from '@/lib/notifications';
import ConfirmDialog from '@/components/ConfirmDialog';
import { deleteAdminUser, getAdminUserDeletionImpact, updateAdminUserProfile } from './actions';
import type { UserDeletionImpact } from './deletionImpact';

type ProfileData = NonNullable<Awaited<ReturnType<typeof getAdminProfileDialogData>>>;

export default function AdminProfileDialog({ userId, initialData, onClose }: {
  userId: number;
  initialData?: ProfileData;
  onClose?: () => void;
}) {
  const [data, setData] = useState(initialData);
  const [failed, setFailed] = useState(false);
  const [impact, setImpact] = useState<UserDeletionImpact | null>(null);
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

  function prepareDelete() {
    if (deleting) return;
    startDeleting(async () => {
      try {
        const result = await getAdminUserDeletionImpact(userId);
        if ('impact' in result) setImpact(result.impact);
        else if ('error' in result) notify(result.error);
      } catch {
        notify('Не удалось проверить последствия удаления');
      }
    });
  }

  function removeUser() {
    if (!impact || deleting) return;
    startDeleting(async () => {
      try {
        const result = await deleteAdminUser(userId, impact.signature);
        if ('error' in result) {
          notify(result.error);
          return;
        }
        if ('impact' in result) {
          setImpact(result.impact);
          notify('Список затронутых проектов или компаний изменился. Проверьте его и подтвердите удаление снова.');
          return;
        }
        notify('Пользователь удалён', 'success');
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
            onDelete={userId === 1 ? undefined : prepareDelete}
          />
        </ProfileAccountSettings>
      ) : !failed && <p role="status" className="p-5 text-sm">Загрузка профиля…</p>}
      {impact && (
        <ConfirmDialog
          title="Удалить пользователя?"
          message={`Доступ пользователя «${name || `№${userId}`}» будет закрыт. Связанные задачи и история сохранятся.`}
          pending={deleting}
          onCancel={() => setImpact(null)}
          onConfirm={removeUser}
        >
          <div className="mt-4 space-y-3 break-words text-sm">
            {impact.companies.length > 0 && (
              <section>
                <h4 className="font-semibold">Компании и отделы без действующего владельца</h4>
                <ul className="mt-1 list-disc space-y-1 pl-5">
                  {impact.companies.map(company => (
                    <li key={company.id}>{company.name || 'Компания'} (№{company.id})</li>
                  ))}
                </ul>
              </section>
            )}
            {impact.projects.length > 0 && (
              <section>
                <h4 className="font-semibold">Проекты</h4>
                <ul className="mt-1 list-disc space-y-2 pl-5">
                  {impact.projects.map(project => (
                    <li key={project.id}>
                      {project.name || 'Проект'} (№{project.id}){project.companyName && ` · ${project.companyName}`}
                      <p className="text-gray-600 dark:text-gray-400">
                        {project.otherAccess ? 'Другие пользователи сохранят доступ.' : 'Пользователей с доступом не останется.'}
                        {project.owner ? ' Владелец компании потеряет доступ.' : project.creator ? ' Авторство проекта сохранится.' : ''}
                      </p>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {impact.companies.length === 0 && impact.projects.length === 0 && (
              <p className="text-gray-600 dark:text-gray-400">Рисков для доступа к компаниям и проектам не найдено.</p>
            )}
          </div>
        </ConfirmDialog>
      )}
    </ProfileWindow>
  );
}
