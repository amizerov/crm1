'use server'
import { requireApprovedUser } from '@/lib/requireApprovedUser';

import { updateTask } from '@/app/tasks/actions/updateTask'
import { deleteTaskById } from '../../actions/deleteTask'
import { revalidatePath } from 'next/cache'

export async function updateTaskAction(formData: FormData) {
  await requireApprovedUser();
  const rawStartDate = formData.get('startDate') as string
  const rawDedline = formData.get('dedline') as string
  const rawPriorityId = formData.get('priorityId') as string
  const rawExecutorId = formData.get('executorId')
  const rawParentId = formData.get('parentId') as string
  const rawCompanyId = formData.get('companyId')
  const rawProjectId = formData.get('projectId')
  
  const taskData = {
    id: parseInt(formData.get('id') as string),
    parentId: rawParentId ? parseInt(rawParentId) : undefined,
    taskName: formData.get('taskName') as string,
    description: (formData.get('description') as string) || undefined,
    startDate: rawStartDate || undefined,
    dedline: rawDedline || undefined,
    statusId: parseInt(formData.get('statusId') as string),
    priorityId: rawPriorityId ? parseInt(rawPriorityId) : undefined,
    executorId: typeof rawExecutorId === 'string' ? Number(rawExecutorId) || null : undefined,
    companyId: typeof rawCompanyId === 'string' ? Number(rawCompanyId) || null : undefined,
    projectId: typeof rawProjectId === 'string' ? Number(rawProjectId) || null : undefined
  }

  return updateTask(taskData)
}

export async function handleDeleteTask(taskId: number) {
  await requireApprovedUser();
  try {
    await deleteTaskById(taskId)
    revalidatePath('/tasks')
  } catch (error) {
    console.error('Ошибка при удалении задачи:', error)
    throw new Error('Не удалось удалить задачу')
  }
}
