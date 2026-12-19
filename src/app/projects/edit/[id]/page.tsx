import { getProjectPermissions } from '@/lib/projectPermissions';
import { getCurrentUser } from '@/app/(auth)/actions/login';
import { redirect } from 'next/navigation';
import { getProjectById } from '../../actions/actions';
import { getProjectStatuses } from '../../actions/statusActions';
import { getProjectTaskTypes } from '../../actions/taskTypeActions';
import { getTemplates } from '@/app/templates/actions/getTemplates';
import ButtonBack from '@/components/ButtonBack';
import ProjectEditTabs from './ProjectEditTabs';
import { getProjectAccessEmployees } from './actions';

interface EditProjectPageProps {
  params: Promise<{ id: string }>;
}

export default async function EditProjectPage({ params }: EditProjectPageProps) {
  const currentUser = await getCurrentUser();
  if (!currentUser) {
    redirect('/login');
  }

  const { id } = await params;
  const projectId = parseInt(id, 10);

  if (isNaN(projectId)) {
    redirect('/projects');
  }

  const project = await getProjectById(projectId);
  if (!project) {
    redirect('/projects');
  }

  const permissions = await getProjectPermissions(projectId);
  if (!permissions.canManage) redirect('/projects');
  const [statuses, templates, taskTypes] = await Promise.all([
    getProjectStatuses(projectId),
    getTemplates(),
    getProjectTaskTypes(projectId)
  ]);
  const canManageAccess = permissions.canManage;
  const accessEmployees = canManageAccess ? await getProjectAccessEmployees(projectId) : [];

  return (
    <div className="mx-auto max-w-[900px] py-5">
      <div className="mb-5 flex items-start justify-between gap-4">
        <div>
          <h1 className="m-0 text-[28px] font-bold text-gray-900">
            Редактирование проекта
          </h1>
          <p className="mt-3 text-base text-gray-600">
            Изменение данных проекта &quot;{project.projectName}&quot; (ID: {project.id})
          </p>
        </div>
        <ButtonBack />
      </div>

      <ProjectEditTabs
        project={project}
        companies={[{id:project.companyId,companyName:project.companyName || String(project.companyId)}]}
        statuses={statuses}
        taskTypes={taskTypes}
        templates={templates}
        accessEmployees={accessEmployees}
        canManageAccess={canManageAccess}
        isOwner={permissions.isOwner}
        ownerName={permissions.ownerName}
      />
    </div>
  );
}
