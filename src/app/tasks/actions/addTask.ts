'use server'
import { requireApprovedUser } from '@/lib/requireApprovedUser';

import { query } from '@/db/connect'
import { getCurrentUser } from '@/app/(auth)/actions/login'
import { projectExecutorCondition, unavailableExecutorMessage } from '../projectExecutors'
import { projectAccessCondition } from '../views/project/projectAccess'

export interface AddTaskData {
  parentId?: number
  taskName: string
  description?: string
  startDate?: string
  dedline?: string
  statusId: number
  priorityId?: number
  executorId?: number
  userId?: number
  companyId?: number | null
  projectId?: number | null
}

export async function addTask(formData: FormData) {
  await requireApprovedUser();
  // Получаем текущего пользователя
  const currentUser = await getCurrentUser()
  if (!currentUser) {
    throw new Error('Пользователь не авторизован')
  }

  const rawStartDate = formData.get('startDate') as string
  const rawDedline = formData.get('dedline') as string
  const rawPriorityId = formData.get('priorityId') as string
  const rawExecutorId = formData.get('executorId') as string
  const rawParentId = formData.get('parentId') as string
  const rawCompanyId = formData.get('companyId') as string
  const rawProjectId = formData.get('projectId') as string
  
  const projectId = Number(rawProjectId);
  const companyId = Number(rawCompanyId);
  if (!Number.isInteger(projectId) || projectId < 1) {
    throw new Error('Выберите проект, чтобы создать задачу');
  }
  if (!Number.isInteger(companyId) || companyId < 1) {
    throw new Error('Выберите компанию проекта');
  }
  
  const taskData: AddTaskData = {
    parentId: rawParentId ? parseInt(rawParentId) : undefined,
    taskName: formData.get('taskName') as string,
    description: (formData.get('description') as string) || undefined,
    startDate: rawStartDate || undefined,
    dedline: rawDedline || undefined,
    statusId: parseInt(formData.get('statusId') as string),
    priorityId: rawPriorityId ? parseInt(rawPriorityId) : undefined,
    executorId: rawExecutorId ? parseInt(rawExecutorId) : undefined,
    userId: currentUser.id,
    companyId: companyId,
    projectId: projectId
  }

  console.log('Task data being inserted:', taskData)

  let insertedTask;
  try {
    // Получаем максимальное значение orderInStatus для данного статуса
    const maxOrderResult = await query(`
      SELECT COALESCE(MAX(orderInStatus), 0) as maxOrder
      FROM Task 
      WHERE statusId = @statusId
    `, { statusId: taskData.statusId });

    const maxOrder = maxOrderResult[0]?.maxOrder || 0;
    const newOrder = maxOrder + 1;

    [insertedTask] = await query(`
      INSERT INTO Task (parentId, taskName, description, startDate, dedline, statusId, priorityId, executorId, userId, companyId, projectId, orderInStatus)
      OUTPUT INSERTED.id
      SELECT @parentId, @taskName, @description, @startDate, @dedline, @statusId, @priorityId, @executorId, @userId, p.companyId, p.id, @orderInStatus
      FROM Project p
      JOIN StatusTask s ON s.id = @statusId AND s.projectId = p.id
      WHERE p.id = @projectId AND p.companyId = @companyId AND ${projectAccessCondition('@userId')}
        AND (@parentId IS NULL OR EXISTS (
          SELECT 1 FROM Task parent WHERE parent.id = @parentId AND parent.projectId = p.id AND parent.companyId = p.companyId
        ))
        AND ${projectExecutorCondition('@projectId')}
    `, {
      parentId: taskData.parentId || null,
      taskName: taskData.taskName,
      description: taskData.description || null,
      startDate: taskData.startDate || null,
      dedline: taskData.dedline || null,
      statusId: taskData.statusId,
      priorityId: taskData.priorityId || null,
      executorId: taskData.executorId || null,
      userId: taskData.userId,
      companyId: taskData.companyId,
      projectId: taskData.projectId || null,
      orderInStatus: newOrder
    }); // userId теперь получается автоматически из сессии

    // Логирование истории происходит автоматически в query()
  } catch (error) {
    console.error('Error adding task:', error)
    console.error('Task data that failed:', taskData)
    throw new Error('Failed to add task')
  }
  if (!insertedTask) throw new Error(`Проверьте доступ к проекту, статус и родительскую задачу. ${unavailableExecutorMessage}`)
}
