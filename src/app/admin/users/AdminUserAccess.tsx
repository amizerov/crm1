'use client';

import { useEffect, useState, useTransition } from 'react';
import ConfirmDialog from '@/components/ConfirmDialog';
import { notify } from '@/lib/notifications';
import { getAdminUserAccess, setAdminUserMembership } from './accessActions';

type Access = Extract<Awaited<ReturnType<typeof getAdminUserAccess>>, { access: unknown }>['access'];

export default function AdminUserAccess({ userId }: { userId: number }) {
  const [access, setAccess] = useState<Access>();
  const [selectedCompanyId, setSelectedCompanyId] = useState<number>();
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();
  const [companyToRevoke, setCompanyToRevoke] = useState<Access['companies'][number]>();

  useEffect(() => {
    let active = true;
    const handleError = (message: string) => {
      if (!active) return;
      setFailed(true);
      notify(message);
    };
    getAdminUserAccess(userId).then(result => {
      if (!active) return;
      if ('error' in result) handleError(result.error);
      else setAccess(result.access);
    }).catch(() => handleError('Не удалось загрузить доступы'));
    return () => { active = false; };
  }, [userId]);

  function changeAccess(company: Access['companies'][number], kind: 'company' | 'project', id: number, allowed: boolean) {
    if (pending) return;
    startTransition(async () => {
      try {
        const result = await setAdminUserMembership(userId, kind, id, allowed);
        if ('error' in result && result.error) {
          notify(result.error);
          return;
        }

        setAccess(current => current && ({
          companies: current.companies.map(item => item.id === company.id
            ? { ...item, allowed: kind === 'company' ? allowed : item.allowed, employee: result.employee ?? item.employee }
            : item),
          projects: current.projects.map(project => (
            (kind === 'project' && project.id === id) || (kind === 'company' && !allowed && project.companyId === id)
              ? { ...project, allowed }
              : project
          )),
        }));
        notify(allowed ? 'Доступ открыт' : 'Доступ закрыт', 'success');
      } catch {
        notify('Не удалось изменить доступ');
      }
    });
  }

  if (!access) return failed ? null : <p role="status" className="p-4 text-sm">Загрузка доступов…</p>;
  if (access.companies.length === 0) return <p className="p-4 text-sm">Компаний пока нет.</p>;

  const selectedCompany = access.companies.find(company => company.id === selectedCompanyId)
    ?? access.companies.find(company => company.allowed)
    ?? access.companies[0];
  const projects = access.projects.filter(project => project.companyId === selectedCompany.id);

  return (
    <div className="grid h-full min-h-0 grid-cols-2 gap-3 p-4 text-sm" aria-busy={pending}>
      <section className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-md border border-gray-200 dark:border-gray-700">
        <h2 className="shrink-0 border-b border-gray-200 bg-gray-100 px-3 py-2 font-semibold dark:border-gray-700 dark:bg-gray-900">Компании</h2>
        <ul className="min-h-0 flex-1 divide-y divide-gray-200 overflow-y-auto overscroll-contain dark:divide-gray-700">
          {access.companies.map(company => (
            <li
              key={company.id}
              data-selected={company.id === selectedCompany.id}
              className="flex items-start hover:bg-gray-100 data-[selected=true]:bg-gray-200 dark:hover:bg-gray-800 dark:data-[selected=true]:bg-gray-700"
            >
              {!company.owner && (
                <input
                  type="checkbox"
                  className="ml-3 mt-3 shrink-0"
                  aria-label={`Доступ к компании «${company.name}»`}
                  checked={company.allowed}
                  disabled={pending}
                  onChange={event => {
                    setSelectedCompanyId(company.id);
                    if (event.target.checked) changeAccess(company, 'company', company.id, true);
                    else setCompanyToRevoke(company);
                  }}
                />
              )}
              <button
                type="button"
                aria-pressed={company.id === selectedCompany.id}
                onClick={() => setSelectedCompanyId(company.id)}
                className={`min-w-0 flex-1 break-words py-2 pr-3 text-left ${company.owner ? 'pl-3' : 'pl-2'}`}
              >
                <span className="block font-semibold">{company.name}</span>
                {(company.ownerName || company.owner) && (
                  <span className="block text-xs text-gray-600 dark:text-gray-300">
                    {company.ownerName}
                    {company.owner && (company.ownerName ? ' · доступ по владению' : 'Доступ по владению')}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      </section>
      <section className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-md border border-gray-200 dark:border-gray-700">
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-2 border-b border-gray-200 bg-gray-100 px-3 py-2 dark:border-gray-700 dark:bg-gray-900">
          <h2 className="font-semibold">Проекты</h2>
          <span role="status" className="text-xs text-gray-600 dark:text-gray-400">{pending && 'Сохранение…'}</span>
        </div>
        <div key={selectedCompany.id} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {selectedCompany.employee && <p className="px-3 pt-2 text-xs text-gray-600 dark:text-gray-400">Пользователь является сотрудником компании</p>}
          {selectedCompany.owner && (
            <p className="px-3 pt-2 text-xs text-gray-600 dark:text-gray-400">
              Пользователь получает доступ к компании и её проектам как владелец. Чтобы отозвать доступ, сначала смените владельца.
            </p>
          )}
          {!selectedCompany.allowed && projects.length > 0 && (
            <p className="px-3 pt-2 text-xs text-gray-600 dark:text-gray-400">Чтобы выбрать проекты, откройте доступ к компании.</p>
          )}
          {projects.length === 0 ? (
            <p className="px-3 py-2 text-sm text-gray-600 dark:text-gray-400">Нет проектов</p>
          ) : (
            <fieldset
              disabled={pending || !selectedCompany.allowed || selectedCompany.owner}
              aria-label={`Проекты компании «${selectedCompany.name}»`}
              className="divide-y divide-gray-200 dark:divide-gray-700"
            >
              {projects.map(project => (
                <label key={project.id} className="flex items-start gap-2 px-3 py-2">
                  <input
                    type="checkbox"
                    className="mt-1 shrink-0"
                    checked={project.allowed}
                    onChange={event => changeAccess(selectedCompany, 'project', project.id, event.target.checked)}
                  />
                  <span className="min-w-0 break-words">{project.name}</span>
                </label>
              ))}
            </fieldset>
          )}
        </div>
      </section>
      {companyToRevoke && (
        <ConfirmDialog
          title="Закрыть доступ к компании?"
          message={`Пользователь потеряет доступ к компании «${companyToRevoke.name}» и её проектам. Карточка сотрудника и назначения в задачах сохранятся.`}
          confirmLabel="Закрыть доступ"
          onCancel={() => setCompanyToRevoke(undefined)}
          onConfirm={() => {
            setCompanyToRevoke(undefined);
            changeAccess(companyToRevoke, 'company', companyToRevoke.id, false);
          }}
        />
      )}
    </div>
  );
}
