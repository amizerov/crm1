'use server';
import { projectMutationQuery, requireProjectPermission } from '@/lib/projectPermissions';
import { requireApprovedUser } from '@/lib/requireApprovedUser';

import { query } from '@/db/connect';
import { revalidatePath } from 'next/cache';
import { getCurrentUser } from '@/app/(auth)/actions/login';
import { projectAccessCondition } from '@/app/tasks/views/project/projectAccess';

export interface TaskType {
  id: number;
  projectId: number;
  typeName: string;
  typeOrder: number;
  typeColor: string | null;
}

export async function getProjectTaskTypes(projectId: number): Promise<TaskType[]> {
  await requireApprovedUser();
  try {
    const user = await getCurrentUser();
    if (!user) return [];
    const result = await query(
      `SELECT tt.id, tt.projectId, tt.typeName, tt.typeOrder, tt.typeColor
       FROM TaskTypes tt JOIN Project p ON p.id = tt.projectId
       WHERE p.id = @projectId AND ${projectAccessCondition('@userId')}
       ORDER BY tt.typeOrder ASC`,
      { projectId, userId: user.id }
    );
    
    return result.map((row: any) => ({
      id: row.id as number,
      projectId: row.projectId as number,
      typeName: row.typeName as string,
      typeOrder: row.typeOrder as number,
      typeColor: row.typeColor as string | null
    }));
  } catch (error) {
    console.error('Ошибка при получении типов задач:', error);
    return [];
  }
}

export async function createTaskType(data: {
  projectId: number;
  typeName: string;
  typeOrder: number;
  typeColor?: string;
}): Promise<{ success: boolean; taskTypeId?: number; error?: string }> {
  await requireProjectPermission(data.projectId, 'manage');
  try {
    const result = await projectMutationQuery(data.projectId,
      `INSERT INTO TaskTypes (projectId, typeName, typeOrder, typeColor)
       OUTPUT INSERTED.id
       VALUES (@projectId, @typeName, @typeOrder, @typeColor)`,
      {
        projectId: data.projectId,
        typeName: data.typeName,
        typeOrder: data.typeOrder,
        typeColor: data.typeColor || null
      }
    );

    return {
      success: true,
      taskTypeId: result[0]?.id
    };
  } catch (error: any) {
    console.error('Ошибка при создании типа задач:', error);
    return {
      success: false,
      error: error.message || 'Неизвестная ошибка'
    };
  } finally {
    revalidatePath(`/projects/edit/${data.projectId}`);
  }
}

export async function updateTaskType(data: {
  id: number;
  typeName: string;
  typeColor?: string;
}): Promise<{ success: boolean; error?: string }> {
  await requireApprovedUser();
  const [type] = await query('SELECT projectId FROM TaskTypes WHERE id=@id', {id:data.id});
  if (!type) throw new Error('Task type not found');
  await requireProjectPermission(type.projectId, 'manage');
  try {
    await projectMutationQuery(type.projectId,
      `UPDATE TaskTypes
       SET typeName = @typeName, typeColor = @typeColor
       WHERE id = @id AND projectId=@permissionProjectId`,
      {
        id: data.id,
        typeName: data.typeName,
        typeColor: data.typeColor || null
      }
    );

    // Получаем projectId для revalidatePath
    const projectResult = await query(
      `SELECT projectId FROM TaskTypes WHERE id = @id`,
      { id: data.id }
    );
    
    if (projectResult.length > 0) {
      revalidatePath(`/projects/edit/${projectResult[0].projectId}`);
    }

    return { success: true };
  } catch (error: any) {
    console.error('Ошибка при обновлении типа задач:', error);
    return {
      success: false,
      error: error.message || 'Неизвестная ошибка'
    };
  }
}

export async function deleteTaskType(id: number): Promise<{ success: boolean; error?: string }> {
  await requireApprovedUser();
  const [type] = await query('SELECT projectId FROM TaskTypes WHERE id=@id', {id:id});
  if (!type) throw new Error('Task type not found');
  await requireProjectPermission(type.projectId, 'manage');
  try {
    // Получаем projectId перед удалением
    const projectResult = await query(
      `SELECT projectId FROM TaskTypes WHERE id = @id`,
      { id }
    );
    
    await projectMutationQuery(type.projectId, `DELETE FROM TaskTypes WHERE id = @id AND projectId=@permissionProjectId`, { id });
    
    if (projectResult.length > 0) {
      revalidatePath(`/projects/edit/${projectResult[0].projectId}`);
    }
    
    return { success: true };
  } catch (error: any) {
    console.error('Ошибка при удалении типа задач:', error);
    return {
      success: false,
      error: error.message || 'Неизвестная ошибка'
    };
  }
}

export async function reorderTaskTypes(updates: { id: number; typeOrder: number }[]): Promise<{ success: boolean; error?: string }> {
  await requireApprovedUser();
  for (const update of updates) {
    const [type] = await query('SELECT projectId FROM TaskTypes WHERE id=@id', {id:update.id});
    if (!type) throw new Error('Task type not found');
    await requireProjectPermission(type.projectId, 'manage');
  }
  try {
    let projectId: number | null = null;
    
    for (const update of updates) {
      const [type] = await query('SELECT projectId FROM TaskTypes WHERE id=@id', {id:update.id});
      if (!type) throw new Error('Task type not found');
      await projectMutationQuery(type.projectId,
        `UPDATE TaskTypes
         SET typeOrder = @typeOrder
         WHERE id = @id AND projectId=@permissionProjectId`,
        {
          id: update.id,
          typeOrder: update.typeOrder
        }
      );
      
      // Получаем projectId от первого элемента
      if (projectId === null) {
        const projectResult = await query(
          `SELECT projectId FROM TaskTypes WHERE id = @id`,
          { id: update.id }
        );
        if (projectResult.length > 0) {
          projectId = projectResult[0].projectId;
        }
      }
    }

    if (projectId !== null) {
      revalidatePath(`/projects/edit/${projectId}`);
    }

    return { success: true };
  } catch (error: any) {
    console.error('Ошибка при изменении порядка типов задач:', error);
    return {
      success: false,
      error: error.message || 'Неизвестная ошибка'
    };
  }
}
