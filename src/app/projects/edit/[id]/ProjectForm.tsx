'use client';
import { notify } from '@/lib/notifications';
import { useRouter } from 'next/navigation';

import { updateProject } from '../../actions/actions';
import type { Project } from '../../actions/actions';
import FormContainer from '@/components/FormContainer';
import FormFieldStandard from '@/components/FormFieldStandard';
import { StandardInput, StandardTextarea } from '@/components/StandardInputs';
import ButtonDelete from '@/components/ButtonDelete';
import ButtonCancel from '@/components/ButtonCancel';
import ButtonSave from '@/components/ButtonSave';
import { deleteProject } from './actions';

interface ProjectFormProps {
  project: Project;
  isOwner: boolean;
  companies: { id: number; companyName: string }[];
}

export default function ProjectForm({ project, companies, isOwner }: ProjectFormProps) {
  const router = useRouter();
  const submitProject = async (formData: FormData) => {
    try {
      const result = await updateProject(formData);
      if (!result.success) { notify(result.error || 'Ошибка сохранения проекта'); return; }
      notify('Проект сохранён', 'success');
      router.push('/projects'); router.refresh();
    } catch { notify('Не удалось сохранить проект'); }
  };
  return (
    <FormContainer
      action={submitProject}
      useGrid={true}
      buttons={
        <>
          {isOwner && <ButtonDelete
            confirmTitle="Удалить проект?"
            confirmMessage="Вы уверены, что хотите удалить этот проект? Это действие нельзя отменить."
            deleteAction={deleteProject.bind(null, project.id)}
            redirectTo="/projects"
          />}
          <div className="flex-1" />
          <ButtonCancel />
          <ButtonSave />
        </>
      }
    >
      <input type="hidden" name="id" value={project.id} />

      <FormFieldStandard label="Название проекта" required>
        <StandardInput
          type="text"
          id="projectName"
          name="projectName"
          required
          defaultValue={project.projectName}
          placeholder="Введите название проекта"
        />
      </FormFieldStandard>

      <FormFieldStandard label="Компания" required>
        <input type="hidden" name="companyId" value={project.companyId} />
        <p>{project.companyName || companies.find(c => c.id === project.companyId)?.companyName || project.companyId}</p>
      </FormFieldStandard>

      <FormFieldStandard label="Описание" className="col-span-full">
        <StandardTextarea
          id="description"
          name="description"
          rows={4}
          defaultValue={project.description || ''}
          placeholder="Введите описание проекта"
        />
      </FormFieldStandard>

      <FormFieldStandard label="Информация о проекте" className="col-span-full" isLast>
        <div className="p-4 bg-gray-100 dark:bg-gray-700 rounded border border-gray-200 dark:border-gray-600">
          <div className="text-sm text-gray-700 dark:text-gray-300 mb-2">
            <strong>Создатель:</strong> {project.userNicName || project.userFullName || '—'}
          </div>
          <div className="text-sm text-gray-700 dark:text-gray-300 mb-2">
            <strong>Дата создания:</strong> {new Date(project.dtc).toLocaleString('ru-RU')}
          </div>
          {project.dtu && (
            <div className="text-sm text-gray-700 dark:text-gray-300">
              <strong>Последнее обновление:</strong> {new Date(project.dtu).toLocaleString('ru-RU')}
            </div>
          )}
        </div>
      </FormFieldStandard>
    </FormContainer>
  );
}
