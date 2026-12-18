'use server'
import { requireApprovedUser } from '@/lib/requireApprovedUser';
import { taskAccessCondition } from '../taskAccess';
import { getCurrentUser } from '@/app/(auth)/actions/login';

import { query } from '@/db/connect'
import { redirect } from 'next/navigation'
import { notifyTaskStatusChange } from '../taskEmail'
import { projectExecutorCondition, unavailableExecutorMessage } from '../projectExecutors'
import { checkTaskDependencyTransition, dependencyError, taskMutationTransaction } from '../taskDependencySql'

export interface UpdateTaskData {
  id: number
  parentId?: number
  taskName: string
  description?: string
  startDate?: string
  dedline?: string
  statusId: number
  priorityId?: number
  executorId?: number | null
  companyId?: number | null
  projectId?: number | null
}

export async function updateTask(taskData: UpdateTaskData) {
  const actorId = await requireApprovedUser();
  let updated = false;
  try {
    // Сначала проверяем, является ли задача корневой и изменилась ли компания
    const currentTask = await query(`
      SELECT parentId, companyId, projectId, executorId FROM Task WHERE id = @id
    `, { id: taskData.id });

    if (currentTask.length === 0) {
      throw new Error('Задача не найдена');
    }

    const isRootTask = !currentTask[0].parentId;
    const companyChanged = taskData.companyId !== undefined && 
                          taskData.companyId !== currentTask[0].companyId;
    const projectId = taskData.projectId === undefined ? currentTask[0].projectId : taskData.projectId;
    const executorId = taskData.executorId === undefined ? currentTask[0].executorId : taskData.executorId;

    // Обновляем основную задачу
    const [change] = await query(taskMutationTransaction(`
      ${checkTaskDependencyTransition('@id', '@statusId', '@projectId', true)}
      UPDATE Task 
      SET parentId = @parentId,
          taskName = @taskName,
          description = @description,
          startDate = @startDate,
          dedline = @dedline,
          statusId = @statusId,
          priorityId = @priorityId,
          executorId = @executorId,
          companyId = @companyId,
          projectId = @projectId
      OUTPUT DELETED.statusId AS oldStatusId, INSERTED.statusId AS newStatusId
      WHERE id = @id
        AND ((projectId = @projectId AND executorId = @executorId) OR ${projectExecutorCondition('@projectId')})
    `), {
      id: taskData.id,
      actorId,
      parentId: taskData.parentId ?? currentTask[0].parentId,
      taskName: taskData.taskName,
      description: taskData.description || null,
      startDate: taskData.startDate || null,
      dedline: taskData.dedline || null,
      statusId: taskData.statusId,
      priorityId: taskData.priorityId || null,
      executorId,
      companyId: taskData.companyId === undefined ? currentTask[0].companyId : taskData.companyId,
      projectId
    })
    if (change?.dependencyBlock) return { error: change.dependencyBlock };
    if (change) {
      updated = true;
      notifyTaskStatusChange(taskData.id, actorId, change)

      // Если это корневая задача и компания изменилась, обновляем все подзадачи
      if (isRootTask && companyChanged) {
        await updateSubtasksCompany(taskData.id, taskData.companyId || null);
      }
    }

  } catch (error) {
    const blocked = dependencyError(error);
    if (blocked) return { error: blocked };
    console.error('Error updating task:', error)
    throw new Error('Failed to update task')
  }

  if (!updated) throw new Error(unavailableExecutorMessage)
  redirect('/tasks')
}

// Рекурсивная функция для обновления компании всех подзадач
async function updateSubtasksCompany(parentId: number, companyId: number | null) {
  try {
    // Получаем все подзадачи
    const subtasks = await query(`
      SELECT id FROM Task WHERE parentId = @parentId
    `, { parentId });

    // Обновляем компанию для всех подзадач
    if (subtasks.length > 0) {
      await query(`
        UPDATE Task SET companyId = @companyId WHERE parentId = @parentId
      `, { parentId, companyId });

      // Рекурсивно обновляем подзадачи подзадач
      for (const subtask of subtasks) {
        await updateSubtasksCompany(subtask.id, companyId);
      }
    }
  } catch (error) {
    console.error('Error updating subtasks company:', error);
    throw error;
  }
}

export async function getTaskById(id: number) {
  await requireApprovedUser();
  try {
    const user = await getCurrentUser();
    if (!user) return null;
    const results = await query(`
      SELECT 
        t.id,
        t.parentId,
        t.taskName,
        t.description,
        t.startDate,
        t.dedline,
        t.statusId,
        t.priorityId,
        t.executorId,
        e.Name AS executorName,
        t.userId,
        t.companyId,
        t.projectId,
        st.status as statusName,
        p.priority as priorityName,
        u.nicName as userName
      FROM Task t
      LEFT JOIN StatusTask st ON t.statusId = st.id
      LEFT JOIN Priority p ON t.priorityId = p.id
      LEFT JOIN Employee e ON t.executorId = e.id
      LEFT JOIN [Users] u ON t.executorId = u.id
      WHERE t.id = @id AND ${taskAccessCondition('@actorId')}
    `, {
      id, actorId: user.id
    })

    return results[0] || null
  } catch (error) {
    console.error('Error getting task by id:', error)
    throw new Error('Failed to get task')
  }
}
