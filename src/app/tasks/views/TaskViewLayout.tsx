'use client';

import { getProjectCapabilities } from '@/app/projects/actions/permissions';
import { useState, useEffect, useMemo, useCallback, useRef, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { getTasks, getAllTasks } from '../actions/getTasks';
import { getProjectsByCompanyForFilter } from '../actions/getProjects';
import { getTaskStatuses } from '../actions/getTaskStatuses';
import LeftPanel from './components/LeftPanel';
import Header from './components/Header';
import NoProjectAccess from './components/NoProjectAccess';
import TaskDetails from './components/TaskDetails';
import TaskList from './list/TaskList';
import KanbanBoard from './desk/KanbanBoard';
import TaskGanttDiagram from './gantt/TaskGanttDiagram';
import InboxView from './inbox/InboxView';
import ProjectView from './project/ProjectView';
import Discussion from './project/components/Discussion';
import type { TaskViewMode } from '../types';
import { createProjectStatus, type StatusTask } from '@/app/projects/actions/statusActions';
import { filterTasksByEmployees } from '@/lib/taskFilters';
import { notify } from '@/lib/notifications';
import { hiddenKanbanStatuses } from '../hiddenKanbanStatuses';
import { useKanbanColumns } from './desk/useKanbanColumns';
import ColumnOptionsMenu, { BoardOptionsMenu } from './desk/components/ColumnOptionsMenu';
import { useTaskPolling, type TaskSnapshot } from '../useTaskPolling';
import type { SubtaskCounts } from './components/SubtaskProgress';
import { getCalendarDay } from './taskDates';
import { getTaskDependencies } from '../actions/taskDependencies';
import type { TaskDependency } from '../taskDependencies';

const completedStatusNames = new Set(['completed', 'done', 'готово', 'выполнено']);

interface Task {
  id: number;
  parentId?: number;
  taskName: string;
  description?: string;
  statusId: number;
  priorityId?: number;
  startDate?: string;
  dedline?: string;
  executorId?: number;
  userId?: number;
  companyId?: number;
  projectId?: number;
  dtc: string;
  dtu?: string;
  statusName: string;
  priorityName?: string;
  executorName?: string;
  level?: number;
  hasChildren?: boolean;
  orderInStatus?: number;
}

interface UserCompany {
  id: number;
  companyName: string;
  isOwner: boolean;
}

interface TaskViewLayoutProps {
  helpContent: string;
  currentUserName: string;
  currentEmployeeIds: number[];
  userCompanies: UserCompany[];
  currentUserId: number;
  tasksHistory: any[];
  unreadCount: number;
  tasksStatsMap: Map<number, { daysFromCreation: number; currentStatus: string }>;
}

export default function TaskViewLayout({ 
  helpContent,
  currentUserName,
  currentEmployeeIds,
  userCompanies, 
  currentUserId,
  tasksHistory,
  unreadCount,
  tasksStatsMap
}: TaskViewLayoutProps) {
  const router = useRouter();
  const [today, setToday] = useState(() => getCalendarDay(new Date()));

  useEffect(() => {
    const updateToday = () => setToday(getCalendarDay(new Date()));
    const interval = window.setInterval(updateToday, 60_000);
    document.addEventListener('visibilitychange', updateToday);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', updateToday);
    };
  }, []);
  // Общее состояние для всех видов
  const [allTasks, setAllTasks] = useState<Task[]>([]);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [currentStatuses, setCurrentStatuses] = useState<StatusTask[]>([]);
  const [projectLinks, setProjectLinks] = useState<{ projectId: number; links: TaskDependency[] }>();
  
  // Инициализация с первой компанией, если она есть
  const initialCompanyId = userCompanies.length > 0 ? userCompanies[0].id : 0;
  
  const [selectedCompanyId, setSelectedCompanyId] = useState<number>(initialCompanyId);
  const [selectedProjectId, setSelectedProjectId] = useState<number>(0);
  const activeProject = useRef(selectedProjectId);

  useEffect(() => {
    activeProject.current = selectedProjectId;
  }, [selectedProjectId]);

  const [projects, setProjects] = useState<{ id: number; projectName: string }[]>([]);
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);
  const [kanbanParentId, setKanbanParentId] = useState<number>();
  const [isPending, startTransition] = useTransition();
  const [isInitialLoading, setIsInitialLoading] = useState<boolean>(true);
  
  // Состояние UI
  const [currentView, setCurrentView] = useState<TaskViewMode>('desk'); // ✅ Канбан по умолчанию
  const [expandedKanban, setExpandedKanban] = useState<{ companyId: number; tasks: Task[] } | null>(null);
  const [onlyMyTasks, setOnlyMyTasks] = useState(false);
  const [isLeftPanelVisible, setIsLeftPanelVisible] = useState<boolean>(true);

  const hasInitiallyHiddenStatuses = currentStatuses.some(({ status }) =>
    hiddenKanbanStatuses.some(hiddenStatus => hiddenStatus === status)
  );
  const projectAvailable = !isInitialLoading && projects.some(project => project.id === selectedProjectId);
  const selectedCompany = userCompanies.find(company => company.id === selectedCompanyId);
  const loadExpandedKanban = projectAvailable && hasInitiallyHiddenStatuses;
  const tasks = useMemo(() => allTasks.filter(task => task.projectId === selectedProjectId), [allTasks, selectedProjectId]);

  const applyTaskSnapshot = useCallback(({ tasks, expandedTasks, dependencies }: TaskSnapshot) => {
    setAllTasks(current => JSON.stringify(current) === JSON.stringify(tasks) ? current : tasks);
    if (expandedTasks) {
      setExpandedKanban(current =>
        current?.companyId === selectedCompanyId && JSON.stringify(current.tasks) === JSON.stringify(expandedTasks)
          ? current
          : { companyId: selectedCompanyId, tasks: expandedTasks }
      );
    }
    if (dependencies) {
      setProjectLinks(current =>
        current?.projectId === selectedProjectId && JSON.stringify(current.links) === JSON.stringify(dependencies)
          ? current
          : { projectId: selectedProjectId, links: dependencies }
      );
    }
    setSelectedTask(current => {
      if (!current) return null;
      const updated = (expandedTasks ?? tasks).find(task => task.id === current.id && task.projectId === selectedProjectId);
      return updated && JSON.stringify(updated) === JSON.stringify(current) ? current : updated ?? null;
    });
  }, [selectedCompanyId, selectedProjectId]);

  useTaskPolling(selectedCompanyId, projectAvailable && !isPending, loadExpandedKanban, applyTaskSnapshot, refreshVersion, selectedProjectId);

  useEffect(() => {
    if (!selectedProjectId) return;
    let active = true;
    getTaskDependencies(selectedProjectId).then(links => {
      if (active) setProjectLinks({ projectId: selectedProjectId, links });
    }).catch(error => console.error('Ошибка загрузки связей задач:', error));
    return () => { active = false; };
  }, [selectedProjectId]);

  const dependencies = projectLinks?.projectId === selectedProjectId ? projectLinks.links : [];

  const refreshDependencies = async () => {
    setRefreshVersion(version => version + 1);
    setProjectLinks({ projectId: selectedProjectId, links: await getTaskDependencies(selectedProjectId) });
  };

  useEffect(() => {
    if (!loadExpandedKanban) return;

    let cancelled = false;
    getTasks(undefined, selectedCompanyId || undefined, true)
      .then(loadedTasks => {
        if (!cancelled) {
          setExpandedKanban({ companyId: selectedCompanyId, tasks: loadedTasks });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setExpandedKanban(null);
          notify('Не удалось загрузить задачи для скрытых колонок');
        }
      });

    return () => { cancelled = true; };
  }, [loadExpandedKanban, selectedCompanyId]);

  const expandedTasks = loadExpandedKanban && expandedKanban?.companyId === selectedCompanyId
    ? expandedKanban.tasks
    : undefined;
  const [projectManagement, setProjectManagement] = useState<{id:number;allowed:boolean}>();
  useEffect(() => {
    let active = true;
    if (selectedProjectId > 0) getProjectCapabilities(selectedProjectId)
      .then(p => { if (active) setProjectManagement({id:selectedProjectId,allowed:p.canManage}); })
      .catch(() => { if (active) setProjectManagement(undefined); });
    return () => { active = false; };
  }, [selectedProjectId]);
  const canManageProject = projectManagement?.id === selectedProjectId && projectManagement.allowed;
  const kanbanColumns = useKanbanColumns(currentUserId, selectedProjectId, currentStatuses, Boolean(expandedTasks));
  const addColumn = async (name: string) => {
    if (!projectAvailable || !canManageProject || kanbanColumns.locked) return false;

    try {
      const result = await createProjectStatus({ projectId: selectedProjectId, status: name });
      if (!result.success || !result.statuses) {
        notify(result.error || 'Не удалось добавить колонку');
        return false;
      }

      if (activeProject.current === selectedProjectId) {
        setCurrentStatuses(result.statuses);
        if (!kanbanColumns.showHidden && hiddenKanbanStatuses.some(hidden => hidden === name)) {
          kanbanColumns.toggleShowHidden();
        }
      }
      notify('Колонка добавлена', 'success');
      return true;
    } catch {
      notify('Не удалось добавить колонку');
      return false;
    }
  };
  const boardOptions = (
    <BoardOptionsMenu canManage={Boolean(canManageProject)} key={selectedProjectId} showHidden={kanbanColumns.showHidden} hasHidden={kanbanColumns.hasHidden}
      onToggle={kanbanColumns.toggleShowHidden}
      locked={kanbanColumns.locked}
      onToggleLock={kanbanColumns.toggleLock}
      onAddColumn={addColumn}
      isLoading={kanbanColumns.showHidden && loadExpandedKanban && !expandedTasks} />
  );
  const projectTasks = useMemo(() => expandedTasks
    ? expandedTasks.filter(task => task.projectId === selectedProjectId)
    : tasks, [expandedTasks, selectedProjectId, tasks]);
  const taskPath = useMemo(() => {
    const tasksById = new Map(projectTasks.map(task => [task.id, task]));
    const path: Task[] = [];
    const visited = new Set<number>();
    let taskId = kanbanParentId;
    while (taskId && !visited.has(taskId)) {
      const task = tasksById.get(taskId);
      if (!task) return [];
      path.unshift(task);
      visited.add(taskId);
      taskId = task.parentId;
    }
    return taskId ? [] : path;
  }, [projectTasks, kanbanParentId]);
  const boardParentId = taskPath.at(-1)?.id;
  const completedStatuses = useMemo(() => new Set(currentStatuses.filter(status =>
      [status.status, status.statusEng].some(name => completedStatusNames.has(name?.trim().toLowerCase()))
    ).map(status => status.id)), [currentStatuses]);
  const subtaskCounts = useMemo(() => {
    const counts = new Map<number, SubtaskCounts>();
    for (const task of projectTasks) {
      if (!task.parentId) continue;
      const count = counts.get(task.parentId) ?? { completed: 0, total: 0 };
      count.total++;
      if (completedStatuses.has(task.statusId)) count.completed++;
      counts.set(task.parentId, count);
    }
    return counts;
  }, [completedStatuses, projectTasks]);
  const kanbanTasks = useMemo(() => {
    const scoped = boardParentId || !onlyMyTasks
      ? projectTasks.filter(task => (task.parentId || undefined) === boardParentId)
      : projectTasks;
    return onlyMyTasks
      ? filterTasksByEmployees(scoped, currentEmployeeIds)
      : scoped;
  }, [boardParentId, projectTasks, onlyMyTasks, currentEmployeeIds]);

  const openSubtaskBoard = (parentId?: number) => {
    setKanbanParentId(parentId);
    setSelectedTask(null);
  };

  // Инициализация из localStorage (только один раз)
  useEffect(() => {
    const initializeFromStorage = async () => {
      // Восстанавливаем UI состояние
      const savedView = localStorage.getItem('taskView') as TaskViewMode;
      const savedLeftPanelVisible = localStorage.getItem('leftPanelVisible');
      setOnlyMyTasks(localStorage.getItem(`onlyMyTasks:${currentUserId}`) === 'true');
      
      if (savedView && ['list', 'desk', 'gantt', 'inbox', 'project', 'discussion'].includes(savedView)) {
        setCurrentView(savedView);
      }
      if (savedLeftPanelVisible !== null) {
        setIsLeftPanelVisible(savedLeftPanelVisible === 'true');
      }

      // Восстанавливаем фильтры или используем первую компанию
      const savedCompanyId = localStorage.getItem('selectedCompanyId');
      const savedProjectId = localStorage.getItem('selectedProjectId');
      
      // По умолчанию используем первую компанию
      let companyIdToLoad = initialCompanyId;
      
      if (savedCompanyId) {
        const companyId = parseInt(savedCompanyId);
        // Используем сохранённую компанию только если она существует
        // (игнорируем 0 = "Все компании", так как при первой загрузке нужна конкретная компания)
        if (companyId > 0 && userCompanies.some(c => c.id === companyId)) {
          companyIdToLoad = companyId;
        }
      }
      
      // Устанавливаем компанию в state если она изменилась
      if (companyIdToLoad !== selectedCompanyId) {
        setSelectedCompanyId(companyIdToLoad);
      }
      
      // Загружаем данные для компании (первой или сохранённой)
      try {
        await loadDataForCompany(companyIdToLoad, savedProjectId);
      } catch {
        notify('Не удалось загрузить задачи');
      } finally {
        setIsInitialLoading(false);
      }
    };

    initializeFromStorage();
  }, [userCompanies]);

  const loadDataForCompany = async (companyId: number, savedProjectId?: string | null) => {
    const companyProjects = companyId ? await getProjectsByCompanyForFilter(companyId) : [];
    setProjects(companyProjects);
    if (companyProjects.length === 0) {
      setSelectedProjectId(0);
      setAllTasks([]);
      setCurrentStatuses([]);
      return;
    }

    const newTasks = await getTasks(undefined, companyId);
    setAllTasks(newTasks);
    const project = companyProjects.find(item => item.id === Number(savedProjectId)) ?? companyProjects[0];
    await loadDataForProject(project.id);
    setSelectedProjectId(project.id);
  };

  const loadDataForProject = async (projectId: number) => {
    setCurrentStatuses(await getTaskStatuses(projectId));
  };

  // Обработчики изменений (БЕЗ перерисовки всего компонента)
  const handleViewChange = (view: TaskViewMode) => {
    if (view === 'inbox') router.refresh();
    setCurrentView(view);
    localStorage.setItem('taskView', view);
    // Автоматически закрываем панель деталей задачи при смене вида
    setSelectedTask(null);
  };

  const handleCompanyChange = async (companyId: number) => {
    setKanbanParentId(undefined);
    setSelectedCompanyId(companyId);
    setSelectedProjectId(0);
    setProjects([]);
    localStorage.setItem('selectedCompanyId', companyId.toString());
    localStorage.removeItem('selectedProjectId');
    // Автоматически закрываем панель деталей задачи при смене компании
    setSelectedTask(null);
    
    startTransition(async () => {
      try {
        await loadDataForCompany(companyId);
      } catch {
        notify('Не удалось загрузить задачи компании');
      }
    });
  };

  const handleProjectChange = async (projectId: number) => {
    setKanbanParentId(undefined);
    // Автоматически закрываем панель деталей задачи при смене проекта
    setSelectedTask(null);
    
    startTransition(async () => {
      try {
        await loadDataForProject(projectId);
        setSelectedProjectId(projectId);
        localStorage.setItem('selectedProjectId', projectId.toString());
      } catch {
        notify('Не удалось открыть проект');
      }
    });
  };

  const handleRefreshTasks = async () => {
    if (!projectAvailable) return;
    startTransition(async () => {
      const companyId = selectedCompanyId || undefined;
      const [newTasks, expandedTasks, statuses, dependencies] = await Promise.all([
        getTasks(undefined, companyId),
        loadExpandedKanban ? getTasks(undefined, companyId, true) : undefined,
        getTaskStatuses(selectedProjectId),
        getTaskDependencies(selectedProjectId),
      ]);
      applyTaskSnapshot({ tasks: newTasks, expandedTasks, dependencies });
      setCurrentStatuses(statuses);
    });
  };

  // UI обработчики
  const toggleMyTasks = () => {
    const enabled = !onlyMyTasks;
    setOnlyMyTasks(enabled);
    localStorage.setItem(`onlyMyTasks:${currentUserId}`, String(enabled));
    setSelectedTask(null);
    if (currentView === 'inbox' || currentView === 'project' || currentView === 'discussion') {
      handleViewChange('desk');
    }
  };

  const toggleLeftPanel = () => {
    setIsLeftPanelVisible(prev => {
      const newValue = !prev;
      localStorage.setItem('leftPanelVisible', newValue.toString());
      return newValue;
    });
  };

  const handleTaskClick = (task: Task) => {
    setSelectedTask(task);
  };

  const handleOpenInboxTask = async (taskId: number) => {
    // Load accessible tasks independently of the current company/project filters.
    const availableTasks = Array.from(new Map((await getAllTasks()).map(item => [item.id, item])).values());
    const task = availableTasks.find(item => item.id === taskId);
    if (!task?.projectId) throw new Error('Задача не найдена в доступном проекте');
    const companyId = task.companyId || 0;
    const projectId = task.projectId || 0;
    const [companyProjects, projectStatuses] = await Promise.all([
      companyId ? getProjectsByCompanyForFilter(companyId) : Promise.resolve([]),
      getTaskStatuses(projectId || undefined),
    ]);
    if (!companyProjects.some(project => project.id === projectId)) {
      throw new Error('Проект больше недоступен');
    }
    const companyTasks = companyId ? availableTasks.filter(item => item.companyId === companyId) : availableTasks;
    setAllTasks(companyTasks);
    setProjects(companyProjects);
    setCurrentStatuses(projectStatuses);
    setSelectedCompanyId(companyId);
    setSelectedProjectId(projectId);
    setOnlyMyTasks(false);
    localStorage.setItem('selectedCompanyId', String(companyId));
    localStorage.setItem('selectedProjectId', String(projectId));
    localStorage.setItem(`onlyMyTasks:${currentUserId}`, 'false');
    handleViewChange('desk');
    setKanbanParentId(task.parentId || undefined);
    setSelectedTask(task);
  };

  const handleClosePanel = () => {
    setSelectedTask(null);
  };

  const handleTaskDeleted = (taskId: number) => {
    setRefreshVersion(version => version + 1);
    setAllTasks(prev => prev.filter(task => task.id !== taskId));
    setExpandedKanban(prev => prev && { ...prev, tasks: prev.tasks.filter(task => task.id !== taskId) });
    if (selectedTask?.id === taskId) {
      setSelectedTask(null);
    }
  };

  const handleDescriptionSaved = (taskId: number, description: string) => {
    const updateDescription = (task: Task) => task.id === taskId ? { ...task, description } : task;
    setSelectedTask(current => current && updateDescription(current));
    setRefreshVersion(version => version + 1);
    setAllTasks(current => current.map(updateDescription));
    setExpandedKanban(current => current && { ...current, tasks: current.tasks.map(updateDescription) });
  };

  // Рендерим основной контент в зависимости от вида
  const renderMainContent = () => {
    if (isInitialLoading || (isPending && !projectAvailable)) {
      return (
        <div className="absolute inset-0 bg-white dark:bg-gray-900 flex items-center justify-center z-50">
          <div className="flex flex-col items-center gap-4">
            <div className="animate-spin rounded-full h-16 w-16 border-b-2 border-blue-500"></div>
            <p className="text-gray-600 dark:text-gray-400 text-sm">Загрузка задач...</p>
          </div>
        </div>
      );
    }

    if (!projectAvailable) {
      return <NoProjectAccess companyName={selectedCompany?.companyName} isOwner={selectedCompany?.isOwner} canSwitchCompany={userCompanies.length > 1} />;
    }

    const commonProps = {
      tasks: onlyMyTasks ? filterTasksByEmployees(tasks, currentEmployeeIds) : tasks,
      statuses: currentStatuses,
      onTaskClick: handleTaskClick,
      isPending,
      companyId: selectedCompanyId || undefined,
      projectId: selectedProjectId || undefined,
      onTaskCreated: handleRefreshTasks,
      selectedTaskId: selectedTask?.id,
      onTaskDeleted: handleTaskDeleted,
      currentUserId
    };

    switch (currentView) {
      case 'list':
        return <TaskList {...commonProps} />;
      case 'desk':
        return (
          <>
            {boardParentId && (
              <nav aria-label="Путь к подзадачам" className="flex shrink-0 items-center gap-2 overflow-x-auto border-b border-gray-200 bg-white px-4 py-2 text-sm whitespace-nowrap dark:border-gray-700 dark:bg-gray-800">
                <button
                  type="button"
                  className="shrink-0 cursor-pointer rounded-md border border-slate-300 bg-slate-50 px-2 py-0.5 font-medium text-slate-700 transition-colors hover:bg-slate-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-500 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  onClick={() => openSubtaskBoard()}
                >
                  Доска проекта
                </button>
                {taskPath.map(task => (
                  <div key={task.id} className="flex items-center gap-2">
                    <span aria-hidden="true" className="text-gray-400">›</span>
                    {task.id === boardParentId ? (
                      <span aria-current="page" className="font-medium text-gray-900 dark:text-gray-100">#{task.id} {task.taskName}</span>
                    ) : (
                      <button type="button" className="cursor-pointer text-blue-700 hover:underline dark:text-blue-300" onClick={() => openSubtaskBoard(task.id)}>
                        #{task.id} {task.taskName}
                      </button>
                    )}
                  </div>
                ))}
              </nav>
            )}
            {kanbanColumns.columns.length === 0 && kanbanColumns.hasHidden ? (
              <div className="p-4 text-center text-sm text-slate-600 dark:text-slate-300">
                <div className="mb-2 flex justify-end">{boardOptions}</div>
                <p>{kanbanColumns.showHidden ? 'Загрузка колонок…' : 'Все колонки скрыты'}</p>
                {!kanbanColumns.showHidden && (
                  <button type="button" className="mt-2 cursor-pointer rounded border border-slate-300 bg-slate-100 px-3 py-1 hover:bg-slate-200 dark:border-slate-600 dark:bg-slate-800 dark:hover:bg-slate-700"
                    onClick={kanbanColumns.toggleShowHidden}>Показать скрытые колонки</button>
                )}
              </div>
            ) : <KanbanBoard
              key={boardParentId ?? 'root'}
              {...commonProps}
              parentId={boardParentId}
              tasks={kanbanTasks}
              statuses={kanbanColumns.columns}
              boardOptions={boardOptions}
              renderColumnOptions={!canManageProject || kanbanColumns.locked ? undefined : (id, index) => {
                const column = kanbanColumns.columns[index];
                return (
                  <ColumnOptionsMenu
                    name={column.displayName}
                    hidden={column.hidden}
                    canMoveLeft={index > 0}
                    canMoveRight={index < kanbanColumns.columns.length - 1}
                    onRename={name => kanbanColumns.rename(id, name)}
                    onMove={direction => kanbanColumns.move(id, direction)}
                    onToggleHidden={() => kanbanColumns.toggleHidden(id)}
                  />
                );
              }}
              subtaskCounts={subtaskCounts}
              completedStatuses={completedStatuses}
              today={today}
              dependencies={dependencies}
              onOpenSubtasks={openSubtaskBoard}
            />}
          </>
        );
      case 'gantt':
        return <TaskGanttDiagram {...commonProps} dependencies={dependencies} expandedParentId={boardParentId} completedStatuses={completedStatuses} />;
      case 'inbox':
        return <InboxView tasks={tasks} currentUserId={currentUserId} tasksHistory={tasksHistory} tasksStatsMap={tasksStatsMap} onOpenTask={handleOpenInboxTask} />;
      case 'project':
        return <ProjectView projectId={selectedProjectId} />;
      case 'discussion':
        return (
          <div className="flex min-h-0 flex-1 flex-col p-4">
            <Discussion key={selectedProjectId} projectId={selectedProjectId} currentUserId={currentUserId} />
          </div>
        );
      default:
        return <KanbanBoard {...commonProps} statuses={kanbanColumns.columns} completedStatuses={completedStatuses} today={today} />;
    }
  };

  return (
    <div className="fixed inset-0 z-[9999] flex flex-col overflow-hidden bg-gray-50 dark:bg-gray-900">
      {/* Header - НЕ перерисовывается при смене вида */}
      <Header 
        helpContent={helpContent}
        isLeftPanelVisible={isLeftPanelVisible}
        onToggleLeftPanel={toggleLeftPanel}
        currentView={projectAvailable ? currentView : undefined}
        hasProject={projectAvailable}
        onViewChange={projectAvailable ? handleViewChange : undefined}
      />

      {/* Основной контент */}
      <div className="flex flex-1 min-h-0 relative">
        {/* Left Panel - НЕ перерисовывается при смене вида */}
        {isLeftPanelVisible && (
          <LeftPanel 
            currentUserName={currentUserName}
            userCompanies={userCompanies}
            selectedCompanyId={selectedCompanyId}
            onCompanyChange={handleCompanyChange}
            projects={projects}
            selectedProjectId={selectedProjectId}
            onProjectChange={handleProjectChange}
            isPending={isInitialLoading || isPending}
            projectAvailable={projectAvailable}
            onViewChange={projectAvailable ? handleViewChange : undefined}
            currentView={currentView}
            onlyMyTasks={onlyMyTasks}
            onToggleMyTasks={toggleMyTasks}
            unreadCount={unreadCount}
            onCloseTaskDetails={() => setSelectedTask(null)}
          />
        )}

        {/* Main Content - ТОЛЬКО это перерисовывается */}
        <div className="flex-1 min-w-0 min-h-0 relative overflow-hidden flex flex-col">
          {renderMainContent()}
        </div>
      </div>

      {/* Task Details Panel - НЕ перерисовывается */}
      {projectAvailable && selectedTask && (
        <TaskDetails 
          task={selectedTask}
          currentUserId={currentUserId}
          subtaskCounts={subtaskCounts.get(selectedTask.id)}
          today={today}
          completedStatuses={completedStatuses}
          dependencyPanel={{
            projectId: selectedProjectId,
            tasks: projectTasks,
            dependencies,
            onChanged: refreshDependencies,
            onOpenTask: id => {
              const task = projectTasks.find(item => item.id === id);
              if (!task) return;
              if (currentView === 'desk') setKanbanParentId(task.parentId || undefined);
              setSelectedTask(task);
            },
          }}
          onOpenSubtasks={currentView === 'desk' ? () => openSubtaskBoard(selectedTask.id) : undefined}
          onClose={handleClosePanel}
          onTaskUpdated={handleRefreshTasks}
          onDescriptionSaved={handleDescriptionSaved}
          onTaskDeleted={handleTaskDeleted}
        />
      )}
    </div>
  );
}
