'use client';

import { useState } from 'react';
import Link from 'next/link';
import UserAccessButton from './UserAccessButton';
import AdminProfileDialog from './AdminProfileDialog';
import CreateUserDialog from './CreateUserDialog';
import VerifyUserEmailButton from './VerifyUserEmailButton';

export type UserRow = {
  id: number;
  name: string;
  nickname: string | null;
  login: string | null;
  email: string | null;
  emailStatus: 'legacy' | 'verified' | 'unverified';
  active: boolean;
  approved: boolean;
  registeredAt: string | null;
  registeredAtTimestamp: number | null;
  companyIds: number[];
  projectIds: number[];
};

type Company = { id: number; name: string };
type Project = { id: number; name: string; companyId: number | null; companyName: string | null };

const columns = {
  id: { label: 'ID', value: user => user.id },
  name: { label: 'Пользователь', value: user => user.name },
  nickname: { label: 'Никнейм', value: user => user.nickname },
  email: { label: 'Электронная почта', value: user => user.email },
  active: { label: 'Доступ', value: user => Number(user.active) },
  registeredAt: { label: 'Дата регистрации', value: user => user.registeredAtTimestamp },
  actions: { label: 'Действия', value: user => user.id === 1 ? 0 : user.approved ? 2 : 1 },
} satisfies Record<string, { label: string; value: (user: UserRow) => string | number | null }>;

type Column = keyof typeof columns;
type Direction = 'ascending' | 'descending';
const columnKeys = Object.keys(columns) as Column[];
const collator = new Intl.Collator('ru', { sensitivity: 'base', numeric: true });

const emailLabels = {
  legacy: 'Нет данных',
  verified: 'Подтверждена',
  unverified: 'Ожидает подтверждения',
};

const controlBaseClass = 'rounded-md border border-gray-300 bg-white dark:border-gray-600 dark:bg-gray-800';
const controlClass = controlBaseClass + ' px-3 py-2';
const pageButtonClass = controlClass + ' enabled:cursor-pointer enabled:hover:bg-gray-100 disabled:opacity-50 dark:enabled:hover:bg-gray-700';
const pageSizes = [10, 25, 50];

export default function UserTable({ users, companies, projects }: { users: UserRow[]; companies: Company[]; projects: Project[] }) {
  const [selectedUserId, setSelectedUserId] = useState<number | null>(null);
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState('');
  const [accessFilter, setAccessFilter] = useState('all');
  const [companyId, setCompanyId] = useState(0);
  const [projectId, setProjectId] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(pageSizes[0]);
  const [sort, setSort] = useState<{ column: Column; direction: Direction }>({
    column: 'registeredAt',
    direction: 'descending',
  });
  const term = search.trim().toLowerCase();
  const projectOptions = companyId ? projects.filter(project => project.companyId === companyId) : projects;
  const matchingUsers = users.filter(user =>
    (accessFilter === 'all' || user.active === (accessFilter === 'open')) &&
    (!companyId || user.companyIds.includes(companyId)) &&
    (!projectId || user.projectIds.includes(projectId)) &&
    [String(user.id), user.name, user.nickname, user.login, user.email]
      .some(value => value?.toLowerCase().includes(term))
  );
  const total = matchingUsers.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const currentPage = Math.min(page, totalPages);
  const start = (currentPage - 1) * pageSize;
  const value = columns[sort.column].value;
  matchingUsers.sort((first, second) => {
    const a = value(first);
    const b = value(second);
    if (a == null || a === '') return b == null || b === '' ? 0 : 1;
    if (b == null || b === '') return -1;
    const comparison = typeof a === 'number' && typeof b === 'number'
      ? a - b
      : collator.compare(String(a), String(b));
    return sort.direction === 'ascending' ? comparison : -comparison;
  });
  const visibleUsers = matchingUsers.slice(start, start + pageSize);

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="shrink-0 text-xl font-semibold sm:text-2xl">Пользователи</h1>
        <input
          type="search"
          aria-label="Поиск пользователей"
          className={controlClass + ' w-full min-w-0 text-sm sm:w-64 lg:w-96'}
          value={search}
          onChange={event => {
            setSearch(event.target.value);
            setPage(1);
          }}
          placeholder="Имя, никнейм, логин, почта или ID"
        />
        <select aria-label="Фильтр по компании" value={companyId}
          className={controlClass + ' w-full min-w-0 max-w-56 cursor-pointer text-sm'}
          onChange={event => {
            const nextCompany = Number(event.target.value);
            setCompanyId(nextCompany);
            if (nextCompany && !projects.some(project => project.id === projectId && project.companyId === nextCompany)) {
              setProjectId(0);
            }
            setPage(1);
          }}>
          <option value={0}>Все компании</option>
          {companies.map(company => <option key={company.id} value={company.id}>{company.name}</option>)}
        </select>
        <select aria-label="Фильтр по проекту" value={projectId}
          className={controlClass + ' w-full min-w-0 max-w-56 cursor-pointer text-sm'}
          onChange={event => {
            setProjectId(Number(event.target.value));
            setPage(1);
          }}>
          <option value={0}>Все проекты</option>
          {projectOptions.map(project => (
            <option key={project.id} value={project.id}>
              {project.name}{!companyId && project.companyName ? ` · ${project.companyName}` : ''}
            </option>
          ))}
        </select>
        <button type="button" onClick={() => setCreating(true)}
          className="ml-auto rounded-md bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700">
          Создать
        </button>
      </div>
      <div className="overflow-hidden rounded-lg border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-left text-sm">
            <thead className="bg-gray-100 dark:bg-gray-900">
              <tr>
                {columnKeys.map(column => {
                  const direction = sort.column === column ? sort.direction : undefined;
                  const nextDirection = direction === 'ascending' ? 'descending' : 'ascending';
                  const nextLabel = nextDirection === 'ascending' ? 'по возрастанию' : 'по убыванию';

                  return (
                    <th key={column} scope="col" className="p-3" aria-sort={direction}>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          aria-label={`${columns[column].label}: сортировать ${nextLabel}`}
                          title={`Сортировать ${nextLabel}`}
                          onClick={() => {
                            setSort({ column, direction: nextDirection });
                            setPage(1);
                          }}
                          className="group flex cursor-pointer items-center gap-1 rounded text-left font-semibold"
                        >
                          {columns[column].label}
                          <span
                            aria-hidden="true"
                            className={'grid size-6 shrink-0 place-items-center rounded group-hover:bg-gray-200 dark:group-hover:bg-gray-700 ' +
                              (direction ? 'text-blue-700 dark:text-blue-300' : 'text-gray-500 dark:text-gray-400')}
                          >
                            {direction === 'ascending' ? '↑' : direction === 'descending' ? '↓' : '↕'}
                          </span>
                        </button>
                        {column === 'active' && (
                          <select
                            aria-label="Фильтр по доступу"
                            value={accessFilter}
                            onChange={event => {
                              setAccessFilter(event.target.value);
                              setPage(1);
                            }}
                            className={controlBaseClass + ' h-7 cursor-pointer px-1 text-xs font-normal'}
                          >
                            <option value="all">Все</option>
                            <option value="open">Открыт</option>
                            <option value="closed">Закрыт</option>
                          </select>
                        )}
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {visibleUsers.length === 0 && (
                <tr>
                  <td colSpan={columnKeys.length} className="border-t border-gray-200 px-3 py-8 text-center text-gray-600 dark:border-gray-700 dark:text-gray-400">
                    Пользователи не найдены.
                  </td>
                </tr>
              )}
              {visibleUsers.map(user => (
                <tr
                  key={user.id}
                  className="group cursor-pointer border-t border-gray-200 hover:bg-gray-50 focus-within:bg-gray-50 dark:border-gray-700 dark:hover:bg-gray-700/40 dark:focus-within:bg-gray-700/40"
                  onClick={event => {
                    if (!(event.target instanceof Element) || !event.currentTarget.contains(event.target) ||
                      event.target.closest('a, button') || window.getSelection()?.toString()) return;
                    event.currentTarget.querySelector('a')?.focus();
                    setSelectedUserId(user.id);
                  }}
                >
                  <td className="p-3 tabular-nums">{user.id}</td>
                  <th scope="row" className="p-3 font-medium [overflow-wrap:anywhere]">
                    <Link
                      href={`/admin/users/${user.id}`}
                      prefetch={false}
                      onNavigate={event => {
                        event.preventDefault();
                        setSelectedUserId(user.id);
                      }}
                      className="rounded-sm no-underline group-hover:underline focus-visible:underline"
                    >
                      {user.name}
                    </Link>
                    {user.login && user.login !== user.name && <div className="text-xs text-gray-600 dark:text-gray-400">{user.login}</div>}
                  </th>
                  <td className="p-3 [overflow-wrap:anywhere]">{user.nickname || '—'}</td>
                  <td className="p-3 [overflow-wrap:anywhere]">
                    {user.email || '—'}
                    <div className="text-xs text-gray-600 dark:text-gray-400">{emailLabels[user.emailStatus]}</div>
                    {user.email && user.emailStatus !== 'verified' && (
                      <VerifyUserEmailButton key={user.email} userId={user.id} email={user.email} />
                    )}
                  </td>
                  <td className="p-3">
                    <span className={'rounded-full px-2 py-1 text-xs font-medium ' +
                      (user.active
                        ? 'bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300'
                        : 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300')}>
                      {user.active ? 'Открыт' : 'Закрыт'}
                    </span>
                  </td>
                  <td className="whitespace-nowrap p-3 tabular-nums">{user.registeredAt || '—'}</td>
                  <td className="p-3">
                    {user.id === 1 ? 'Администратор' : (
                      <UserAccessButton userId={user.id} name={user.name} active={user.approved}
                        canActivate={user.emailStatus !== 'unverified'} />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 bg-gray-50 p-3 text-sm dark:border-gray-700 dark:bg-gray-900">
          <span role="status" className="tabular-nums text-gray-700 dark:text-gray-300">
            {total ? `Показано ${start + 1}–${start + visibleUsers.length} из ${total}` : 'Показано 0'}
          </span>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2">
              Строк на странице
              <select className={controlClass} value={pageSize} onChange={event => {
                setPageSize(Number(event.target.value));
                setPage(1);
              }}>
                {pageSizes.map(size => <option key={size} value={size}>{size}</option>)}
              </select>
            </label>
            {total > 0 && (
              <nav aria-label="Страницы таблицы пользователей" className="flex items-center gap-2">
                <button type="button" className={pageButtonClass} disabled={currentPage === 1}
                  onClick={() => setPage(currentPage - 1)}>Назад</button>
                <span className="whitespace-nowrap tabular-nums">Стр. {currentPage} из {totalPages}</span>
                <button type="button" className={pageButtonClass} disabled={currentPage === totalPages}
                  onClick={() => setPage(currentPage + 1)}>Далее</button>
              </nav>
            )}
          </div>
        </div>
      </div>
      {selectedUserId !== null && (
        <AdminProfileDialog
          key={selectedUserId}
          userId={selectedUserId}
          onClose={() => setSelectedUserId(current => current === selectedUserId ? null : current)}
        />
      )}
      {creating && (
        <CreateUserDialog onClose={() => setCreating(false)} onCreated={() => {
          setCreating(false);
          setSearch('');
          setAccessFilter('all');
          setCompanyId(0);
          setProjectId(0);
          setPage(1);
          setSort({ column: 'registeredAt', direction: 'descending' });
        }} />
      )}
    </section>
  );
}
