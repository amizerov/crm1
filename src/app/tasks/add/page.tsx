import { getPriorities } from '@/app/tasks/actions/getPriorities'
import { getAllTasks } from '@/app/tasks/actions/getTasks'
import { getUserCompanies } from '@/app/tasks/actions/getUserCompanies'
import { getProjectsByCompanyForFilter } from '../actions/getProjects'
import NoProjectAccess from '../views/components/NoProjectAccess'
import AddTaskForm from '../components/AddTaskForm'

interface AddTaskPageProps {
  searchParams: Promise<{ parentId?: string }>
}

export default async function AddTaskPage({ searchParams }: AddTaskPageProps) {
  const params = await searchParams
  const preselectedParentId = params.parentId ? parseInt(params.parentId) : undefined
  
  const userCompanies = await getUserCompanies()
  const companiesWithProjects = await Promise.all(userCompanies.map(async company => ({
    ...company,
    projects: await getProjectsByCompanyForFilter(company.id)
  })))
  const availableCompanies = companiesWithProjects.filter(company => company.projects.length > 0)
  if (!availableCompanies.length) {
    const company = userCompanies.find(item => item.isOwner) ?? userCompanies[0]
    return <NoProjectAccess companyName={company?.companyName} isOwner={company?.isOwner} />
  }

  const [priorities, tasks] = await Promise.all([getPriorities(), getAllTasks()])
  const projectIds = new Set(availableCompanies.flatMap(company => company.projects.map(project => project.id)))
  const parentTasks = tasks.flatMap(task => task.projectId && projectIds.has(task.projectId) ? [{
    id: task.id,
    name: task.taskName,
    projectId: task.projectId
  }] : [])

  return (
    <AddTaskForm
      priorities={priorities}
      parentTasks={parentTasks}
      userCompanies={availableCompanies}
      preselectedParentId={preselectedParentId}
    />
  )
}
