'use client';

import { useEffect, useId, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import ProfileAccountSettings from '@/app/profile/ProfileAccountSettings';
import ProfileForm from '@/app/profile/ProfileForm';
import ProfileWindow from '@/app/profile/ProfileWindow';
import { getAdminProfileDialogData } from '@/app/profile/actions/account';
import { notify } from '@/lib/notifications';
import ConfirmDialog from '@/components/ConfirmDialog';
import AdminUserAccess from './AdminUserAccess';
import { deleteAdminUser, getAdminUserDeletionImpact, updateAdminUserProfile } from './actions';
import type { UserDeletionImpact } from './deletionImpact';

type ProfileData = NonNullable<Awaited<ReturnType<typeof getAdminProfileDialogData>>>;
const tabs = [['profile', 'Профиль'], ['access', 'Доступы']] as const;
type ProfileTab = typeof tabs[number][0];

export default function AdminProfileDialog({ userId, initialData, onClose }: {
  userId: number;
  initialData?: ProfileData;
  onClose?: () => void;
}) {
  const [data, setData] = useState(initialData);
  const [failed, setFailed] = useState(false);
  const [tab, setTab] = useState<ProfileTab>('profile');
  const [accessOpened, setAccessOpened] = useState(false);
  const [impact, setImpact] = useState<UserDeletionImpact | null>(null);
  const [deleting, startDeleting] = useTransition();
  const router = useRouter();
  const tabsId = useId();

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

  function selectTab(id: ProfileTab) {
    setTab(id);
    if (id === 'access') setAccessOpened(true);
  }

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
    <ProfileWindow title="Профиль" width={600} height={490} fixedHeight onClose={close}>
      {data && user ? (
        <div className="flex h-full min-h-0 flex-col">
          <div
            className="flex shrink-0 items-end gap-0.5 border-b border-gray-300 bg-gray-100 px-4 pt-2 dark:border-gray-600 dark:bg-gray-900"
            role="tablist"
            aria-label="Разделы профиля"
            onKeyDown={event => {
              const next = {
                Home: 'profile',
                End: 'access',
                ArrowLeft: tab === 'profile' ? 'access' : 'profile',
                ArrowRight: tab === 'profile' ? 'access' : 'profile',
              } as const;
              if (!Object.hasOwn(next, event.key)) return;
              const id = next[event.key as keyof typeof next];
              event.preventDefault();
              selectTab(id);
              document.getElementById(`${tabsId}-${id}-tab`)?.focus();
            }}
          >
            {tabs.map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                id={`${tabsId}-${id}-tab`}
                aria-controls={`${tabsId}-${id}-panel`}
                aria-selected={tab === id}
                tabIndex={tab === id ? 0 : -1}
                onClick={() => selectTab(id)}
                className="-mb-px rounded-t-md border border-gray-300 bg-gray-200 px-4 py-1.5 text-sm hover:bg-gray-100 aria-selected:border-b-white aria-selected:bg-white aria-selected:font-semibold dark:border-gray-600 dark:bg-gray-700 dark:hover:bg-gray-800 dark:aria-selected:border-b-gray-800 dark:aria-selected:bg-gray-800"
              >
                {label}
              </button>
            ))}
          </div>
          <div role="tabpanel" id={`${tabsId}-profile-panel`} aria-labelledby={`${tabsId}-profile-tab`} hidden={tab !== 'profile'} className="min-h-0 flex-1 overflow-y-auto">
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
          </div>
          <div role="tabpanel" id={`${tabsId}-access-panel`} aria-labelledby={`${tabsId}-access-tab`} hidden={tab !== 'access'} className="min-h-0 flex-1 overflow-auto">
            {accessOpened && <AdminUserAccess key={userId} userId={userId} />}
          </div>
        </div>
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
