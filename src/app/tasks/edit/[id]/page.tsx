import { notFound, redirect } from 'next/navigation';
import { parseTaskId, taskBoardPath } from '@/lib/taskLinks';

interface EditTaskPageProps {
  params: Promise<{ id: string }>;
}

export default async function EditTaskPage({ params }: EditTaskPageProps) {
  const taskId = parseTaskId((await params).id);
  if (!taskId) notFound();
  redirect(taskBoardPath(taskId));
}
