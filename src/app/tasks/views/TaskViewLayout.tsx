'use client';

import { useState, useEffect, useMemo, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { getTasks, getAllTasks } from '../actions/getTasks';
import { getProjectsByCompanyForFilter } from '../actions/getProjects';
import { getTaskStatuses } from '../actions/getTaskStatuses';
import LeftPanel from './components/LeftPanel';
import Header from './components/Header';
import TaskDetails from './components/TaskDetails';
import TaskList from './list/TaskList';
import KanbanBoard from './desk/KanbanBoard';
import TaskGanttDiagram from './gantt/TaskGanttDiagram';
import InboxView from './inbox/InboxView';
import ProjectView from './project/ProjectView';
import Discussion from './project/components/Discussion';
import type { TaskViewMode } from '../types';
import { StatusTask } from '@/app/projects/actions/statusActions';
import { filterTasksByEmployees } from '@/lib/taskFilters';
import { notify } from '@/lib/notifications';
import { hiddenKanbanStatuses } from '../hiddenKanbanStatuses';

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
  initialTasks: Task[];
  userCompanies: UserCompany[];
  statuses: StatusTask[];
  currentUserId: number;
  tasksHistory: any[];
  unreadCount: number;
  tasksStatsMap: Map<number, { daysFromCreation: number; currentStatus: string }>;
}

export default function TaskViewLayout({ 
  helpContent,
  currentUserName,
  currentEmployeeIds,
  initialTasks, 
  userCompanies, 
  statuses,
  currentUserId,
  tasksHistory,
  unreadCount,
  tasksStatsMap
}: TaskViewLayoutProps) {
  const router = useRouter();
  // Общее состояние для всех видов
  const [tasks, setTasks] = useState<Task[]>(initialTasks);
  const [allTasks, setAllTasks] = useState<Task[]>(initialTasks);
  const [currentStatuses, setCurrentStatuses] = useState<StatusTask[]>(statuses);
  
  // Инициализация с первой компанией, если она есть
  const initialCompanyId = userCompanies.length > 0 ? userCompanies[0].id : 0;
  
  const [selectedCompanyId, setSelectedCompanyId] = useState<number>(initialCompanyId);
  const [selectedProjectId, setSelectedProjectId] = useState<number>(0);

  const [projects, setProjects] = useState<{ id: number; projectName: string }[]>([]);
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);
  const [isPending, startTransition] = useTransition();
  const [isInitialLoading, setIsInitialLoading] = useState<boolean>(true);
  
  // Состояние UI
  const [currentView, setCurrentView] = useState<TaskViewMode>('desk'); // ✅ Канбан по умолчанию
  const [showHiddenColumns, setShowHiddenColumns] = useState(false);
  const [expandedKanban, setExpandedKanban] = useState<{ companyId: number; tasks: Task[] } | null>(null);
  const [onlyMyTasks, setOnlyMyTasks] = useState(false);
  const [isLeftPanelVisible, setIsLeftPanelVisible] = useState<boolean>(true);

  const visibleStatuses = useMemo(() => currentStatuses.filter(
    ({ status }) => !hiddenKanbanStatuses.some(hiddenStatus => hiddenStatus === status)
  ), [currentStatuses]);
  const hasHiddenColumns = visibleStatuses.length !== currentStatuses.length;
  const loadExpandedKanban = currentView === 'desk' && showHiddenColumns && hasHiddenColumns && !isInitialLoading;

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
          setShowHiddenColumns(false);
          setExpandedKanban(null);
          notify('Не удалось загрузить задачи для скрытых колонок');
        }
      });

    return () => { cancelled = true; };
  }, [loadExpandedKanban, selectedCompanyId, allTasks]);

  const expandedTasks = loadExpandedKanban && expandedKanban?.companyId === selectedCompanyId
    ? expandedKanban.tasks
    : undefined;
  const kanbanTasks = useMemo(() => {
    const projectTasks = expandedTasks
      ? expandedTasks.filter(task => !selectedProjectId || task.projectId === selectedProjectId)
      : tasks;
    return onlyMyTasks
      ? filterTasksByEmployees(projectTasks, currentEmployeeIds).map(task => ({ ...task, level: 0 }))
      : projectTasks;
  }, [expandedTasks, selectedProjectId, tasks, onlyMyTasks, currentEmployeeIds]);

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
      if (companyIdToLoad !== 0) {
        await loadDataForCompany(companyIdToLoad, savedProjectId);
      } else {
        // Если "Все компании" - загружаем все задачи
        const newTasks = await getTasks();
        setAllTasks(newTasks);
        setTasks(newTasks);
        const defaultStatuses = await getTaskStatuses();
        setCurrentStatuses(defaultStatuses);
      }
      
      setIsInitialLoading(false);
    };

    initializeFromStorage();
  }, [userCompanies]);

  const loadDataForCompany = async (companyId: number, savedProjectId?: string | null) => {
    const newTasks = await getTasks(undefined, companyId === 0 ? undefined : companyId);
    setAllTasks(newTasks);
    
    if (companyId !== 0) {
      const companyProjects = await getProjectsByCompanyForFilter(companyId);
      setProjects(companyProjects);
      
      let projectIdToLoad = 0;
      
      // Восстанавливаем проект из localStorage
      if (savedProjectId) {
        const projectId = parseInt(savedProjectId);
        if (projectId === 0 || companyProjects.some(p => p.id === projectId)) {
          projectIdToLoad = projectId;
        }
      }
      
      // Если проект не восстановлен и есть проекты - выбираем первый
      if (projectIdToLoad === 0 && companyProjects.length > 0) {
        projectIdToLoad = companyProjects[0].id;
      }
      
      // Устанавливаем выбранный проект
      setSelectedProjectId(projectIdToLoad);
      
      // Загружаем данные для проекта
      await loadDataForProject(projectIdToLoad, newTasks);
      return;
    } else {
      setProjects([]);
    }
    
    // По умолчанию - все задачи и статусы
    setTasks(newTasks);
    const defaultStatuses = await getTaskStatuses();
    setCurrentStatuses(defaultStatuses);
  };

  const loadDataForProject = async (projectId: number, tasksData?: Task[]) => {
    const dataToFilter = tasksData || allTasks;
    
    // Загружаем статусы для проекта
    const projectStatuses = await getTaskStatuses(projectId === 0 ? undefined : projectId);
    setCurrentStatuses(projectStatuses);
    
    // Фильтруем задачи
    if (projectId === 0) {
      setTasks(dataToFilter);
    } else {
      const filtered = dataToFilter.filter(task => task.projectId === projectId);
      setTasks(filtered);
    }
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
    setSelectedCompanyId(companyId);
    setSelectedProjectId(0);
    localStorage.setItem('selectedCompanyId', companyId.toString());
    localStorage.removeItem('selectedProjectId');
    // Автоматически закрываем панель деталей задачи при смене компании
    setSelectedTask(null);
    
    startTransition(async () => {
      await loadDataForCompany(companyId);
    });
  };

  const handleProjectChange = async (projectId: number) => {
    setSelectedProjectId(projectId);
    localStorage.setItem('selectedProjectId', projectId.toString());
    // Автоматически закрываем панель деталей задачи при смене проекта
    setSelectedTask(null);
    
    startTransition(async () => {
      await loadDataForProject(projectId);
    });
  };

  const handleRefreshTasks = async () => {
    startTransition(async () => {
      const newTasks = await getTasks(undefined, selectedCompanyId === 0 ? undefined : selectedCompanyId);
      setAllTasks(newTasks);
      await loadDataForProject(selectedProjectId, newTasks);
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
    if (!task) throw new Error('Задача не найдена или больше недоступна');
    const companyId = task.companyId || 0;
    const projectId = task.projectId || 0;
    const [companyProjects, projectStatuses] = await Promise.all([
      companyId ? getProjectsByCompanyForFilter(companyId) : Promise.resolve([]),
      getTaskStatuses(projectId || undefined),
    ]);
    const companyTasks = companyId ? availableTasks.filter(item => item.companyId === companyId) : availableTasks;
    setAllTasks(companyTasks);
    setTasks(projectId ? companyTasks.filter(item => item.projectId === projectId) : companyTasks);
    setProjects(companyProjects);
    setCurrentStatuses(projectStatuses);
    setSelectedCompanyId(companyId);
    setSelectedProjectId(projectId);
    setOnlyMyTasks(false);
    localStorage.setItem('selectedCompanyId', String(companyId));
    localStorage.setItem('selectedProjectId', String(projectId));
    localStorage.setItem(`onlyMyTasks:${currentUserId}`, 'false');
    handleViewChange('desk');
    setSelectedTask(task);
  };

  const handleClosePanel = () => {
    setSelectedTask(null);
  };

  const handleTaskDeleted = (taskId: number) => {
    setTasks(prev => prev.filter(task => task.id !== taskId));
    setAllTasks(prev => prev.filter(task => task.id !== taskId));
    setExpandedKanban(prev => prev && { ...prev, tasks: prev.tasks.filter(task => task.id !== taskId) });
    if (selectedTask?.id === taskId) {
      setSelectedTask(null);
    }
  };

  const handleDescriptionSaved = (taskId: number, description: string) => {
    const updateDescription = (task: Task) => task.id === taskId ? { ...task, description } : task;
    setSelectedTask(current => current && updateDescription(current));
    setTasks(current => current.map(updateDescription));
    setAllTasks(current => current.map(updateDescription));
    setExpandedKanban(current => current && { ...current, tasks: current.tasks.map(updateDescription) });
  };

  // Рендерим основной контент в зависимости от вида
  const renderMainContent = () => {
    if (isInitialLoading) {
      return (
        <div className="absolute inset-0 bg-white dark:bg-gray-900 flex items-center justify-center z-50">
          <div className="flex flex-col items-center gap-4">
            <div className="animate-spin rounded-full h-16 w-16 border-b-2 border-blue-500"></div>
            <p className="text-gray-600 dark:text-gray-400 text-sm">Загрузка задач...</p>
          </div>
        </div>
      );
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
        return <KanbanBoard {...commonProps} tasks={kanbanTasks} statuses={expandedTasks ? currentStatuses : visibleStatuses} />;
      case 'gantt':
        return <TaskGanttDiagram {...commonProps} />;
      case 'inbox':
        return <InboxView tasks={tasks} currentUserId={currentUserId} tasksHistory={tasksHistory} tasksStatsMap={tasksStatsMap} onOpenTask={handleOpenInboxTask} />;
      case 'project':
        return <ProjectView projectId={selectedProjectId} />;
      case 'discussion':
        return selectedProjectId > 0 ? (
          <div className="flex min-h-0 flex-1 flex-col p-4">
            <Discussion key={selectedProjectId} projectId={selectedProjectId} currentUserId={currentUserId} />
          </div>
        ) : (
          <div className="flex flex-1 items-center justify-center text-sm text-gray-500 dark:text-gray-400">
            {isPending ? 'Загрузка проекта…' : 'Выберите проект, чтобы открыть обсуждение'}
          </div>
        );
      default:
        return <KanbanBoard {...commonProps} statuses={visibleStatuses} />;
    }
  };

  return (
    <div className="fixed inset-0 z-[9999] flex flex-col overflow-hidden bg-gray-50 dark:bg-gray-900">
      {/* Header - НЕ перерисовывается при смене вида */}
      <Header 
        helpContent={helpContent}
        isLeftPanelVisible={isLeftPanelVisible}
        onToggleLeftPanel={toggleLeftPanel}
        currentView={currentView}
        onViewChange={handleViewChange}
        showHiddenColumns={showHiddenColumns}
        isLoadingHiddenColumns={loadExpandedKanban && !expandedTasks}
        onToggleHiddenColumns={hasHiddenColumns && !isInitialLoading ? () => {
          setShowHiddenColumns(!showHiddenColumns);
          if (showHiddenColumns) setExpandedKanban(null);
        } : undefined}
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
            isPending={isPending}
            onViewChange={handleViewChange}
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
      {selectedTask && (
        <TaskDetails 
          task={selectedTask}
          currentUserId={currentUserId}
          onClose={handleClosePanel}
          onTaskUpdated={handleRefreshTasks}
          onDescriptionSaved={handleDescriptionSaved}
          onTaskDeleted={handleTaskDeleted}
        />
      )}
    </div>
  );
}
