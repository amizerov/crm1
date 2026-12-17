'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { notify } from '@/lib/notifications';
import { addTask } from '../actions/addTask';
import { getProjectExecutors } from '../actions/getProjectExecutors';
import { getTaskStatuses } from '../actions/getTaskStatuses';

interface Employee {
  id: number;
  Name: string;
  displayName?: string;
}

interface Status {
  id: number;
  status: string;
}

interface Priority {
  id: number;
  priority: string;
}

interface Task {
  id: number;
  name: string;
  projectId: number;
}

interface UserCompany {
  id: number;
  companyName: string;
  isOwner: boolean;
  projects: { id: number; projectName: string }[];
}

interface AddTaskFormProps {
  priorities: Priority[];
  parentTasks: Task[];
  userCompanies: UserCompany[];
  preselectedParentId?: number;
}

export default function AddTaskForm({
  priorities,
  parentTasks,
  userCompanies,
  preselectedParentId
}: AddTaskFormProps) {
  const router = useRouter();
  const preselectedParent = parentTasks.find(task => task.id === preselectedParentId);
  const initialCompany = userCompanies.find(company => company.projects.some(project => project.id === preselectedParent?.projectId))
    ?? userCompanies[0];
  const [selectedCompanyId, setSelectedCompanyId] = useState(initialCompany.id);
  const [projectId, setProjectId] = useState(preselectedParent?.projectId ?? initialCompany.projects[0].id);
  const [parentId, setParentId] = useState(preselectedParent?.id ?? 0);
  const [projectOptions, setProjectOptions] = useState<{ projectId: number; statuses: Status[]; employees: Employee[] }>();
  const [isPending, startTransition] = useTransition();
  const companyProjects = userCompanies.find(company => company.id === selectedCompanyId)?.projects ?? [];
  const options = projectOptions?.projectId === projectId ? projectOptions : undefined;

  useEffect(() => {
    let active = true;
    Promise.all([getTaskStatuses(projectId), getProjectExecutors(projectId)])
      .then(([statuses, employees]) => {
        if (active) setProjectOptions({ projectId, statuses, employees });
      })
      .catch(() => {
        if (active) notify('Не удалось загрузить параметры проекта');
      });
    return () => { active = false; };
  }, [projectId]);

  const selectProject = (id: number) => {
    setProjectId(id);
    setParentId(0);
  };

  const handleCompanyChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const company = userCompanies.find(item => item.id === Number(e.target.value));
    if (!company) return;
    setSelectedCompanyId(company.id);
    selectProject(company.projects[0].id);
  };

  const handleSubmit = (formData: FormData) => {
    startTransition(async () => {
      try {
        await addTask(formData);
        notify('Задача создана', 'success');
        router.push('/tasks/views');
      } catch {
        notify('Не удалось создать задачу. Проверьте проект, статус и исполнителя.');
      }
    });
  };

  return (
    <div style={{ maxWidth: 800, margin: '0 auto', padding: 20 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 24 }}>
        <h1 style={{ margin: 0, fontSize: 28, fontWeight: 'bold' }}>
          Создание новой задачи
        </h1>
        {Boolean(parentId) && (
          <span style={{ 
            padding: '4px 12px', 
            backgroundColor: '#e3f2fd', 
            color: '#1976d2', 
            borderRadius: 16, 
            fontSize: 14 
          }}>
            Подзадача
          </span>
        )}
      </div>

      <form action={handleSubmit}>
        <div style={{ marginBottom: 16 }}>
          <label style={{ display: 'block', marginBottom: 5, fontWeight: 'bold' }}>
            Название задачи *
          </label>
          <input 
            name="taskName"
            required 
            placeholder="Введите название задачи"
            style={{ width: '100%', padding: 10, border: '1px solid #ccc', borderRadius: 4 }}
          />
        </div>

        <div style={{ display: 'flex', gap: 16, marginBottom: 16 }}>
          <div style={{ flex: 1 }}>
            <label style={{ display: 'block', marginBottom: 5, fontWeight: 'bold' }}>
              Исполнитель
            </label>
            <select key={projectId} name="executorId" disabled={!options} className="w-full rounded border border-gray-300 p-2 dark:border-gray-600 dark:bg-gray-800">
              <option value="">Не назначен</option>
              {options?.employees.map(employee => (
                <option key={employee.id} value={employee.id}>{employee.displayName || employee.Name}</option>
              ))}
            </select>
          </div>

          <div style={{ flex: 1 }}>
            <label style={{ display: 'block', marginBottom: 5, fontWeight: 'bold' }}>
              Родительская задача
            </label>
            <select 
              name="parentId" 
              value={parentId || ''}
              onChange={event => setParentId(Number(event.target.value))}
              style={{ width: '100%', padding: 10, border: '1px solid #ccc', borderRadius: 4 }}
            >
              <option value="">Корневая задача</option>
              {parentTasks.filter(task => task.projectId === projectId).map((task) => (
                <option key={task.id} value={task.id}>
                  {task.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div style={{ marginBottom: 16 }}>
          <label style={{ display: 'block', marginBottom: 5, fontWeight: 'bold' }}>
            Компания
          </label>
          <select 
            name="companyId" 
            value={selectedCompanyId}
            onChange={handleCompanyChange}
            style={{ width: '100%', padding: 10, border: '1px solid #ccc', borderRadius: 4 }}
          >
            {userCompanies.map((company) => (
              <option key={company.id} value={company.id}>
                {company.companyName}
                {company.isOwner && ' 👑'}
              </option>
            ))}
          </select>
        </div>

        <label className="mb-4 block font-bold">
          Проект *
          <select name="projectId" required value={projectId} onChange={event => selectProject(Number(event.target.value))} className="mt-1 block w-full rounded border border-gray-300 p-2 font-normal dark:border-gray-600 dark:bg-gray-800">
            {companyProjects.map(project => <option key={project.id} value={project.id}>{project.projectName}</option>)}
          </select>
        </label>

        <div style={{ marginBottom: 16 }}>
          <label style={{ display: 'block', marginBottom: 5, fontWeight: 'bold' }}>
            Описание
          </label>
          <textarea 
            name="description" 
            placeholder="Введите описание задачи"
            style={{ width: '100%', padding: 10, border: '1px solid #ccc', borderRadius: 4, minHeight: 80 }}
          />
        </div>

        <div style={{ display: 'flex', gap: 16, marginBottom: 16 }}>
          <div style={{ flex: 1 }}>
            <label style={{ display: 'block', marginBottom: 5, fontWeight: 'bold' }}>
              Статус *
            </label>
            <select 
              name="statusId" 
              key={projectId}
              disabled={!options}
              required 
              style={{ width: '100%', padding: 10, border: '1px solid #ccc', borderRadius: 4 }}
            >
              <option value="">Выберите статус</option>
              {options?.statuses.map((status) => (
                <option key={status.id} value={status.id}>
                  {status.status}
                </option>
              ))}
            </select>
          </div>

          <div style={{ flex: 1 }}>
            <label style={{ display: 'block', marginBottom: 5, fontWeight: 'bold' }}>
              Приоритет
            </label>
            <select 
              name="priorityId" 
              style={{ width: '100%', padding: 10, border: '1px solid #ccc', borderRadius: 4 }}
            >
              <option value="">Не выбран</option>
              {priorities.map((priority) => (
                <option key={priority.id} value={priority.id}>
                  {priority.priority}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 16, marginBottom: 20 }}>
          <div style={{ flex: 1 }}>
            <label style={{ display: 'block', marginBottom: 5, fontWeight: 'bold' }}>
              Начало работы
            </label>
            <input 
              name="startDate" 
              type="date"
              style={{ width: '100%', padding: 10, border: '1px solid #ccc', borderRadius: 4 }}
            />
          </div>

          <div style={{ flex: 1 }}>
            <label style={{ display: 'block', marginBottom: 5, fontWeight: 'bold' }}>
              Дедлайн
            </label>
            <input 
              name="dedline" 
              type="date"
              style={{ width: '100%', padding: 10, border: '1px solid #ccc', borderRadius: 4 }}
            />
          </div>
        </div>

        <div style={{ display: 'flex', gap: 10 }}>
          <button 
            type="submit" 
            disabled={isPending || !options?.statuses.length}
            className="btn-success"
            style={{ 
              padding: '12px 24px', 
              color: 'white', 
              border: 'none', 
              borderRadius: 4, 
              cursor: isPending ? 'not-allowed' : 'pointer', 
              flex: 1,
              opacity: isPending ? 0.7 : 1
            }}
          >
            {isPending ? 'Создание...' : 'Создать задачу'}
          </button>
          <Link href="/tasks/views" className="btn-secondary rounded bg-gray-500 px-6 py-3 text-white">Отмена</Link>
        </div>
      </form>
    </div>
  );
}
