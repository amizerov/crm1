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
import DiscussionFormDialog, { discussionFieldClass } from './project/components/DiscussionFormDialog';
import { assignProjectDiscussionToTask, getProjectDiscussionLocation, getProjectDiscussions, type ProjectDiscussion } from './project/actions/projectDiscussions';
import { projectDiscussionPath } from './project/discussionLinks';
import type { TaskViewMode } from '../types';
import { createProjectStatus, type StatusTask } from '@/app/projects/actions/statusActions';
import { filterKanbanTasks, filterTasksByEmployees } from '@/lib/taskFilters';
import { notify } from '@/lib/notifications';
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
  initialTaskId?: number;
  initialDiscussionId?: number;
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
  initialTaskId,
  initialDiscussionId,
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
  const [initialPanelTab, setInitialPanelTab] = useState<'details' | 'actions'>('details');
  const [kanbanParentId, setKanbanParentId] = useState<number>();
  const [isPending, startTransition] = useTransition();
  const [isInitialLoading, setIsInitialLoading] = useState<boolean>(true);
  const initializedContext = useRef<string | undefined>(undefined);
  
  // Состояние UI
  const [currentView, setCurrentView] = useState<TaskViewMode>('desk'); // ✅ Канбан по умолчанию
  const [conversation, setConversation] = useState<{
    projectId: number;
    id: number | null;
    draft?: { key: number; replyTo?: number; quote?: string };
    messageId?: number;
  } | null>(null);
  const [discussionData, setDiscussionData] = useState<{ projectId: number; topics: ProjectDiscussion[] } | null>(null);
  const discussionRequest = useRef(0);
  const draftKey = useRef(0);
  const [taskToLink, setTaskToLink] = useState<number | null>(null);
  const [openingTaskDiscussion, setOpeningTaskDiscussion] = useState(false);
  const currentConversation = conversation?.projectId === selectedProjectId ? conversation : null;
  const discussions = discussionData?.projectId === selectedProjectId ? discussionData.topics : [];
  const activeDiscussion = discussions.find(topic => topic.id === currentConversation?.id);

  const refreshDiscussions = useCallback(async () => {
    if (!selectedProjectId) return;
    const request = ++discussionRequest.current;
    try {
      const topics = await getProjectDiscussions(selectedProjectId);
      if (request === discussionRequest.current) setDiscussionData({ projectId: selectedProjectId, topics });
    } catch (error) {
      console.error('Ошибка загрузки обсуждений:', error);
    }
  }, [selectedProjectId]);

  useEffect(() => {
    if (!selectedProjectId) return;
    const initial = window.setTimeout(() => { void refreshDiscussions(); }, 0);
    const timer = window.setInterval(() => { void refreshDiscussions(); }, 20000);
    return () => { window.clearTimeout(initial); window.clearInterval(timer); };
  }, [selectedProjectId, refreshDiscussions]);
  const [onlyMyTasks, setOnlyMyTasks] = useState(false);
  const [isLeftPanelVisible, setIsLeftPanelVisible] = useState<boolean>(true);

  const projectAvailable = !isInitialLoading && projects.some(project => project.id === selectedProjectId);
  const selectedCompany = userCompanies.find(company => company.id === selectedCompanyId);
  const tasks = useMemo(() => allTasks.filter(task => task.projectId === selectedProjectId), [allTasks, selectedProjectId]);

  const applyTaskSnapshot = useCallback(({ tasks, dependencies }: TaskSnapshot) => {
    setAllTasks(current => JSON.stringify(current) === JSON.stringify(tasks) ? current : tasks);
    if (dependencies) {
      setProjectLinks(current =>
        current?.projectId === selectedProjectId && JSON.stringify(current.links) === JSON.stringify(dependencies)
          ? current
          : { projectId: selectedProjectId, links: dependencies }
      );
    }
    setSelectedTask(current => {
      if (!current) return null;
      const updated = tasks.find(task => task.id === current.id && task.projectId === selectedProjectId);
      return updated && JSON.stringify(updated) === JSON.stringify(current) ? current : updated ?? null;
    });
  }, [selectedCompanyId, selectedProjectId]);

  useTaskPolling(selectedCompanyId, projectAvailable && !isPending, false, applyTaskSnapshot, refreshVersion, selectedProjectId);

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

  const [projectManagement, setProjectManagement] = useState<{id:number;allowed:boolean;roleLabel:string}>();
  useEffect(() => {
    let active = true;
    if (selectedProjectId > 0) getProjectCapabilities(selectedProjectId)
      .then(p => { if (active) setProjectManagement({
        id: selectedProjectId,
        allowed: p.canManage,
        roleLabel: !p.hasAccess ? 'Нет доступа к проекту' : p.isOwner ? 'Владелец компании' : p.canManage ? 'Администратор проекта' : 'Участник проекта',
      }); })
      .catch(() => { if (active) setProjectManagement({id:selectedProjectId,allowed:false,roleLabel:'Роль недоступна'}); });
    return () => { active = false; };
  }, [selectedProjectId]);
  const canManageProject = projectManagement?.id === selectedProjectId && projectManagement.allowed;
  const projectRoleLabel = !projectAvailable ? 'Проект не выбран'
    : projectManagement?.id === selectedProjectId ? projectManagement.roleLabel : 'Загрузка роли…';
  const kanbanColumns = useKanbanColumns(currentUserId, selectedProjectId, currentStatuses, selectedTask?.statusId);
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

      }
      notify('Колонка добавлена', 'success');
      return true;
    } catch {
      notify('Не удалось добавить колонку');
      return false;
    }
  };
  const boardOptions = (
    <BoardOptionsMenu canManage={Boolean(canManageProject)} key={selectedProjectId} showHidden={kanbanColumns.showHidden} hasHidden={kanbanColumns.hasHidden} hiddenCount={kanbanColumns.hiddenCount}
      onToggle={kanbanColumns.toggleShowHidden}
      locked={kanbanColumns.locked}
      onToggleLock={kanbanColumns.toggleLock}
      onAddColumn={addColumn}
      isLoading={false} />
  );
  const projectTasks = tasks;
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
  const kanbanTasks = useMemo(() => filterKanbanTasks(
    projectTasks, boardParentId, onlyMyTasks ? currentEmployeeIds : undefined,
  ), [boardParentId, projectTasks, onlyMyTasks, currentEmployeeIds]);

  const openSubtaskBoard = (parentId?: number) => {
    setKanbanParentId(parentId);
    setSelectedTask(null);
  };

  const loadDataForProject = useCallback(async (projectId: number) => {
    setCurrentStatuses(await getTaskStatuses(projectId));
  }, []);

  const loadDataForCompany = useCallback(async (companyId: number, savedProjectId?: string | null, isCurrent: () => boolean = () => true) => {
    const companyProjects = companyId ? await getProjectsByCompanyForFilter(companyId) : [];
    const project = companyProjects.find(item => item.id === Number(savedProjectId)) ?? companyProjects[0];
    const [newTasks, statuses] = project ? await Promise.all([
      getTasks(undefined, companyId),
      getTaskStatuses(project.id),
    ]) : [[], []];
    if (!isCurrent()) return;
    setProjects(companyProjects);
    setAllTasks(newTasks);
    setCurrentStatuses(statuses);
    setSelectedProjectId(project?.id ?? 0);
  }, []);

  const handleOpenInboxTask = useCallback(async (taskId: number, {
    isCurrent = () => true,
    initialTab = 'details',
  }: { isCurrent?: () => boolean; initialTab?: 'details' | 'actions' } = {}) => {
    // Ссылка и входящие открывают задачу независимо от сохранённых фильтров.
    const availableTasks = Array.from(new Map((await getAllTasks()).map(item => [item.id, item])).values());
    const task = availableTasks.find(item => item.id === taskId);
    if (!task?.projectId) throw new Error('Задача не найдена или нет доступа к её проекту');
    const companyId = task.companyId || 0;
    const projectId = task.projectId;
    const [companyProjects, projectStatuses] = await Promise.all([
      companyId ? getProjectsByCompanyForFilter(companyId) : Promise.resolve([]),
      getTaskStatuses(projectId),
    ]);
    if (!companyProjects.some(project => project.id === projectId)) {
      throw new Error('Проект больше недоступен');
    }
    if (!isCurrent()) return;
    setAllTasks(availableTasks.filter(item => item.companyId === companyId));
    setProjects(companyProjects);
    setCurrentStatuses(projectStatuses);
    setSelectedCompanyId(companyId);
    setSelectedProjectId(projectId);
    setOnlyMyTasks(false);
    setCurrentView('desk');
    setKanbanParentId(task.parentId || undefined);
    setInitialPanelTab(initialTab);
    setSelectedTask(task);
    localStorage.setItem('selectedCompanyId', String(companyId));
    localStorage.setItem('selectedProjectId', String(projectId));
    localStorage.setItem(`onlyMyTasks:${currentUserId}`, 'false');
    localStorage.setItem('taskView', 'desk');
  }, [currentUserId]);

  // Задача из ссылки имеет приоритет перед сохранённым видом и фильтрами.
  useEffect(() => {
    const context = JSON.stringify([currentUserId, initialTaskId, initialDiscussionId, userCompanies.map(company => company.id)]);
    // Обновление серверных данных не должно заново открывать уже закрытую задачу.
    if (initializedContext.current === context) return;
    let active = true;
    let loaded = false;
    const initializeFromStorage = async () => {
      const savedLeftPanelVisible = localStorage.getItem('leftPanelVisible');
      if (savedLeftPanelVisible !== null) {
        setIsLeftPanelVisible(savedLeftPanelVisible === 'true');
      }
      setIsInitialLoading(true);
      setSelectedTask(null);
      setKanbanParentId(undefined);
      try {
        if (initialTaskId) {
          try {
            await handleOpenInboxTask(initialTaskId, { isCurrent: () => active, initialTab: 'actions' });
            loaded = true;
            return;
          } catch (error) {
            if (active) notify(error instanceof Error ? error.message : 'Не удалось открыть задачу');
          }
        }
        if (initialDiscussionId && !initialTaskId) {
          try {
            const location = await getProjectDiscussionLocation(initialDiscussionId);
            if (!location) throw new Error('Обсуждение недоступно');
            const { companyId, projectId } = location;
            await loadDataForCompany(companyId, String(projectId), () => active);
            if (!active) return;
            setSelectedCompanyId(companyId);
            setConversation({ projectId, id: initialDiscussionId });
            setCurrentView('discussion');
            loaded = true;
            return;
          } catch {
            if (active) notify('Не удалось открыть обсуждение');
          }
        }
        if (!active) return;
        const savedView = localStorage.getItem('taskView') as TaskViewMode;
        if (savedView && ['list', 'desk', 'gantt', 'inbox', 'project', 'discussion'].includes(savedView)) {
          setCurrentView(savedView);
        }
        setOnlyMyTasks(localStorage.getItem(`onlyMyTasks:${currentUserId}`) === 'true');
        const savedCompanyId = Number(localStorage.getItem('selectedCompanyId'));
        const companyId = userCompanies.some(company => company.id === savedCompanyId) ? savedCompanyId : initialCompanyId;
        setSelectedCompanyId(companyId);
        await loadDataForCompany(companyId, localStorage.getItem('selectedProjectId'), () => active);
        loaded = true;
      } catch {
        if (active) notify('Не удалось загрузить задачи');
      } finally {
        if (active) {
          if (loaded) initializedContext.current = context;
          setIsInitialLoading(false);
        }
      }
    };
    initializeFromStorage();
    return () => { active = false; };
  }, [initialTaskId, initialDiscussionId, currentUserId, initialCompanyId, userCompanies, handleOpenInboxTask, loadDataForCompany]);

  // Обработчики изменений (БЕЗ перерисовки всего компонента)
  const handleViewChange = (view: TaskViewMode) => {
    if (view === 'inbox') router.refresh();
    setCurrentView(view);
    localStorage.setItem('taskView', view);
    // Автоматически закрываем панель деталей задачи при смене вида
    setSelectedTask(null);
    if (view !== 'discussion') {
      setConversation(null);
      if (new URLSearchParams(window.location.search).has('discussion')) window.history.replaceState(null, '', '/tasks/views');
    }
  };

  const openDiscussion = (id: number | null, messageId?: number) => {
    if (activeProject.current !== selectedProjectId) return;
    setConversation({ projectId: selectedProjectId, id, messageId });
    handleViewChange('discussion');
    window.history.replaceState(null, '', id === null ? '/tasks/views' : projectDiscussionPath(id));
  };

  const composeDiscussion = (replyTo?: number, quote?: string) => {
    openDiscussion(null);
    setConversation({ projectId: selectedProjectId, id: null, draft: { key: ++draftKey.current, replyTo, quote } });
  };

  const openTaskDiscussion = async (taskId: number, discussionId?: number) => {
    if (openingTaskDiscussion) return;
    setOpeningTaskDiscussion(true);
    try {
      const id = await assignProjectDiscussionToTask(selectedProjectId, taskId, discussionId);
      if (activeProject.current !== selectedProjectId) return;
      openDiscussion(id);
      void refreshDiscussions();
    } catch (error) {
      if (discussionId !== undefined) throw error;
      notify('Не удалось открыть обсуждение задачи');
    } finally {
      setOpeningTaskDiscussion(false);
    }
  };

  const handleCompanyChange = async (companyId: number) => {
    setConversation(null);
    setTaskToLink(null);
    if (new URLSearchParams(window.location.search).has('discussion')) window.history.replaceState(null, '', '/tasks/views');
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
    setConversation(null);
    setTaskToLink(null);
    if (new URLSearchParams(window.location.search).has('discussion')) window.history.replaceState(null, '', '/tasks/views');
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
      const [newTasks, statuses, dependencies] = await Promise.all([
        getTasks(undefined, companyId),
        getTaskStatuses(selectedProjectId),
        getTaskDependencies(selectedProjectId),
      ]);
      applyTaskSnapshot({ tasks: newTasks, dependencies });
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
    setInitialPanelTab('details');
    setSelectedTask(task);
  };

  const handleClosePanel = () => {
    setSelectedTask(null);
  };

  const handleTaskDeleted = (taskId: number) => {
    setRefreshVersion(version => version + 1);
    setAllTasks(prev => prev.filter(task => task.id !== taskId));
    if (selectedTask?.id === taskId) {
      setSelectedTask(null);
    }
  };

  const handleDescriptionSaved = (taskId: number, description: string) => {
    const updateDescription = (task: Task) => task.id === taskId ? { ...task, description } : task;
    setSelectedTask(current => current && updateDescription(current));
    setRefreshVersion(version => version + 1);
    setAllTasks(current => current.map(updateDescription));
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
                    canMoveLeft={index > 0}
                    canMoveRight={index < kanbanColumns.columns.length - 1}
                    onRename={name => kanbanColumns.rename(id, name)}
                    onMove={direction => kanbanColumns.move(id, direction)}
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
            {currentConversation?.id && activeDiscussion && (
              <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1">
                <h2 className="min-w-0 wrap-anywhere text-sm font-semibold text-gray-900 dark:text-gray-100">{activeDiscussion.title}</h2>
                {activeDiscussion.taskIds.map(id => (
                  <button type="button" key={id}
                    className="text-sm text-blue-700 hover:underline dark:text-blue-300"
                    onClick={() => {
                      void handleOpenInboxTask(id)
                        .then(() => {
                          setConversation(null);
                          window.history.replaceState(null, '', '/tasks/views');
                        })
                        .catch(() => notify('Задача недоступна'));
                    }}>
                    #{id} {projectTasks.find(task => task.id === id)?.taskName ?? 'Открыть задачу'}
                  </button>
                ))}
              </div>
            )}
            <Discussion
              key={`${selectedProjectId}:${currentConversation?.draft ? `draft-${currentConversation.draft.key}` : currentConversation?.id ?? 'general'}`}
              projectId={selectedProjectId}
              currentUserId={currentUserId}
              discussionId={currentConversation?.id ?? null}
              draft={currentConversation?.draft}
              focusedMessageId={currentConversation?.messageId}
              discussions={discussions}
              canManageProject={Boolean(canManageProject)}
              onOpenDiscussion={openDiscussion}
              onContinueDiscussion={composeDiscussion}
              onDiscussionsChanged={refreshDiscussions}
            />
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
            projectRoleLabel={projectRoleLabel}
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
            discussionNavigation={projectAvailable ? {
              projectId: selectedProjectId,
              discussions,
              tasks: projectTasks,
              activeId: currentView === 'discussion' ? currentConversation?.draft ? 'draft' : currentConversation?.id ?? undefined : undefined,
              generalActive: currentView === 'discussion' && !currentConversation?.draft && !currentConversation?.id,
              onOpen: openDiscussion,
              onNew: () => composeDiscussion(),
              onChanged: () => { void refreshDiscussions(); },
            } : undefined}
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
          initialTab={initialPanelTab}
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
              handleTaskClick(task);
            },
          }}
          onOpenSubtasks={currentView === 'desk' ? () => openSubtaskBoard(selectedTask.id) : undefined}
          onOpenDiscussion={() => { void openTaskDiscussion(selectedTask.id); }}
          discussionPending={openingTaskDiscussion}
          onLinkDiscussion={discussions.length > 0 && !discussions.some(topic => topic.taskIds.includes(selectedTask.id))
            ? () => setTaskToLink(selectedTask.id) : undefined}
          onClose={handleClosePanel}
          onTaskUpdated={handleRefreshTasks}
          onDescriptionSaved={handleDescriptionSaved}
          onTaskDeleted={handleTaskDeleted}
          onMovedToRoot={taskId => {
            setKanbanParentId(undefined);
            setAllTasks(previous => previous.map(task => task.id === taskId ? { ...task, parentId: undefined } : task));
            setSelectedTask(previous => previous?.id === taskId ? { ...previous, parentId: undefined } : previous);
          }}
        />
      )}
      {taskToLink !== null && (
        <DiscussionFormDialog title="Привязать задачу к обсуждению" submitLabel="Привязать"
          onCancel={() => setTaskToLink(null)}
          onSubmit={async data => {
            await openTaskDiscussion(taskToLink, Number(data.get('discussionId')));
            notify('Задача привязана', 'success');
          }}>
          <label className="grid gap-1 text-sm">Обсуждение
            <select name="discussionId" defaultValue="" required className={discussionFieldClass}>
              <option value="" disabled>Выберите обсуждение</option>
              {discussions.map(topic => <option key={topic.id} value={topic.id}>{topic.title}</option>)}
            </select>
          </label>
        </DiscussionFormDialog>
      )}
    </div>
  );
}
