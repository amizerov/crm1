'use server';
import { projectMutationQuery } from '@/lib/projectPermissions';
import { revalidatePath } from 'next/cache';

export async function updateProjectDescription(projectId: number, description: string) {
  if (!Number.isInteger(projectId) || projectId < 1 || projectId > 2147483647 || typeof description !== 'string') {
    return { success: false, error: 'Некорректные данные проекта' };
  }
  try {
    await projectMutationQuery(projectId, `UPDATE Project SET description=@description,dtu=GETDATE()
      WHERE id=@permissionProjectId`, { description });
    revalidatePath(`/projects/edit/${projectId}`);
    return { success: true };
  } catch {
    return { success: false, error: 'Не удалось сохранить описание. Проверьте права доступа к проекту' };
  }
}
