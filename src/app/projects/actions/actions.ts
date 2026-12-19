'use server';
import { projectMutationQuery, projectPermissionCondition, requireProjectPermission } from '@/lib/projectPermissions';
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
        CASE WHEN ${projectPermissionCondition('manage')} THEN CAST(1 AS bit) ELSE CAST(0 AS bit) END AS canManage,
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
      SELECT DISTINCT c.id, c.companyName, CAST(CASE WHEN c.ownerId=@userId THEN 1 ELSE 0 END AS bit) AS isOwner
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
    await query(`SET XACT_ABORT ON; BEGIN TRY BEGIN TRANSACTION;
      IF NOT EXISTS(SELECT 1 FROM Company WITH(UPDLOCK,HOLDLOCK) WHERE id=@companyId AND ownerId=@userId)
        THROW 50001,N'Only company owner can create projects',1;
      DECLARE @nextId int;
      SELECT @nextId=ISNULL(MAX(id),0)+1 FROM Project WITH(UPDLOCK,HOLDLOCK);
      INSERT INTO Project(id,projectName,description,companyId,userId,dtc)
      VALUES(@nextId,@projectName,@description,@companyId,@userId,GETDATE());
      IF @templateId IS NOT NULL
        INSERT INTO StatusTask(projectId,stepOrder,status,statusEng,description)
        SELECT @nextId,stepOrder,stepName,REPLACE(stepName,' ','_'),description FROM Process WHERE templateId=@templateId;
      ELSE
        INSERT INTO StatusTask(projectId,stepOrder,status,statusEng,description,isHiddenByDefault)
        SELECT @nextId,stepOrder,status,statusEng,description,isHiddenByDefault FROM StatusTask WHERE projectId IS NULL;
      COMMIT; END TRY BEGIN CATCH IF XACT_STATE()<>0 ROLLBACK; THROW; END CATCH;`, {
      projectName, description: description || null, companyId: parseInt(companyId), userId: currentUser.id, templateId
    });

    return {success:true};
  } catch (error) {
    console.error('Ошибка при добавлении проекта:', error);
    return {success:false,error:'Не удалось создать проект. Проверьте права и данные'};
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

    await requireProjectPermission(parseInt(id), 'manage');
    const [project] = await query('SELECT companyId FROM Project WHERE id=@id', {id:parseInt(id)});
    if (!project || project.companyId !== parseInt(companyId)) throw new Error('Changing project company is forbidden');
    await projectMutationQuery(parseInt(id), `UPDATE Project SET projectName=@projectName,description=@description,dtu=GETDATE()
      WHERE id=@id AND companyId=@companyId`, {id:parseInt(id),companyId:project.companyId,projectName,description:description||null});

    return {success:true};
  } catch (error) {
    console.error('Ошибка при обновлении проекта:', error);
    return {success:false,error:'Не удалось сохранить проект. Проверьте права и данные'};
  }
}
