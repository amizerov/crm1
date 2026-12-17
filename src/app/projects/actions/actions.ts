'use server';
import { requireApprovedUser } from '@/lib/requireApprovedUser';

import { query } from '@/db/connect';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/app/(auth)/actions/login';
import { getProjectDetails } from '@/app/tasks/views/project/actions/getDetails';
import { projectAccessCondition } from '@/app/tasks/views/project/projectAccess';

export interface Project {
  id: number;
  projectName: string;
  description?: string;
  companyId: number;
  userId: number;
  companyName?: string;
  userNicName?: string;
  userFullName?: string;
  dtc: string;
  dtu?: string;
}

export async function getProjects() {
  return getProjectsByCompany();
}

// Получение проектов по компании
export async function getProjectsByCompany(companyId?: number) {
  await requireApprovedUser();
  try {
    const currentUser = await getCurrentUser();
    
    if (!currentUser) {
      return [];
    }

    const result = await query(`
      SELECT 
        p.id,
        p.projectName,
        p.description,
        p.companyId,
        p.userId,
        c.companyName,
        u.nicName as userNicName,
        u.fullName as userFullName,
        p.dtc,
        p.dtu
      FROM Project p
      LEFT JOIN Company c ON p.companyId = c.id
      LEFT JOIN [Users] u ON p.userId = u.id
      WHERE (@companyId IS NULL OR p.companyId = @companyId)
        AND ${projectAccessCondition('@userId')}
      ORDER BY p.dtc DESC
    `, {
      companyId: companyId || null,
      userId: currentUser.id
    });

    const projects = (result as any).recordset || result;
    return projects;
  } catch (error) {
    console.error('Ошибка при получении проектов по компании:', error);
    return [];
  }
}

// Получение компаний текущего пользователя
export async function getUserCompanies() {
  await requireApprovedUser();
  try {
    const currentUser = await getCurrentUser();
    
    if (!currentUser) {
      return [];
    }

    const result = await query(`
      SELECT DISTINCT c.id, c.companyName
      FROM Company c
      WHERE c.id IN (
        -- Компании, где пользователь является сотрудником
        SELECT DISTINCT companyId 
        FROM Employee 
        WHERE userId = @userId
        
        UNION
        
        -- Компании, где пользователь является владельцем
        SELECT id 
        FROM Company 
        WHERE ownerId = @userId
      )
      ORDER BY c.companyName
    `, {
      userId: currentUser.id
    });

    const companies = (result as any).recordset || result;
    return companies;
  } catch (error) {
    console.error('Ошибка при получении компаний:', error);
    return [];
  }
}

// Получение всех компаний для селектов
export async function getCompanies() {
  await requireApprovedUser();
  try {
    const currentUser = await getCurrentUser();
    
    if (!currentUser) {
      return [];
    }

    const result = await query(`
      SELECT c.id, c.companyName
      FROM Company c
      WHERE c.id IN (
        SELECT DISTINCT companyId 
        FROM Employee 
        WHERE userId = @userId
        
        UNION
        
        SELECT id 
        FROM Company 
        WHERE ownerId = @userId
      )
      ORDER BY c.companyName
    `, {
      userId: currentUser.id
    });

    const companies = (result as any).recordset || result;
    return companies;
  } catch (error) {
    console.error('Ошибка при получении компаний:', error);
    return [];
  }
}

// Получение проекта по ID
export async function getProjectById(id: number): Promise<Project | null> {
  return getProjectDetails(id);
}

// Добавление проекта
export async function addProject(formData: FormData) {
  await requireApprovedUser();
  try {
    const currentUser = await getCurrentUser();
    
    if (!currentUser) {
      redirect('/login');
    }

    const projectName = formData.get('projectName') as string;
    const description = formData.get('description') as string;
    const companyId = formData.get('companyId') as string;
    const statusSource = formData.get('statusSource') as string; // 'default' или templateId
    const templateId = statusSource && statusSource !== 'default' ? parseInt(statusSource) : null;

    if (!projectName || !companyId) {
      throw new Error('Необходимо заполнить обязательные поля');
    }

    // Получаем следующий ID
    const maxIdResult = await query(`SELECT ISNULL(MAX(id), 0) + 1 as nextId FROM Project`);
    const maxIdData = (maxIdResult as any).recordset || maxIdResult;
    const nextId = maxIdData[0].nextId;

    await query(`
      INSERT INTO Project (id, projectName, description, companyId, userId, dtc)
      VALUES (@id, @projectName, @description, @companyId, @userId, GETDATE())
    `, {
      id: nextId,
      projectName,
      description: description || null,
      companyId: parseInt(companyId),
      userId: currentUser.id
    });

    // Создаём статусы для проекта
    if (templateId) {
      // Из шаблона
      const { createProjectStatusesFromTemplate } = await import('./statusActions');
      await createProjectStatusesFromTemplate(nextId, templateId);
    } else {
      // По умолчанию
      const { createProjectStatusesFromDefault } = await import('./statusActions');
      await createProjectStatusesFromDefault(nextId);
    }

    redirect('/projects');
  } catch (error) {
    console.error('Ошибка при добавлении проекта:', error);
    throw error;
  }
}

// Обновление проекта
export async function updateProject(formData: FormData) {
  await requireApprovedUser();
  try {
    const currentUser = await getCurrentUser();
    
    if (!currentUser) {
      redirect('/login');
    }

    const id = formData.get('id') as string;
    const projectName = formData.get('projectName') as string;
    const description = formData.get('description') as string;
    const companyId = formData.get('companyId') as string;

    if (!id || !projectName || !companyId) {
      throw new Error('Необходимо заполнить обязательные поля');
    }

    await query(`
      UPDATE Project
      SET 
        projectName = @projectName,
        description = @description,
        companyId = @companyId,
        dtu = GETDATE()
      WHERE id = @id
        AND companyId IN (
          SELECT DISTINCT companyId 
          FROM Employee 
          WHERE userId = @userId
          
          UNION
          
          SELECT id 
          FROM Company 
          WHERE ownerId = @userId
        )
    `, {
      id: parseInt(id),
      projectName,
      description: description || null,
      companyId: parseInt(companyId),
      userId: currentUser.id
    });

    redirect('/projects');
  } catch (error) {
    console.error('Ошибка при обновлении проекта:', error);
    throw error;
  }
}
