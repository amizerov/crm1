'use server';

import { query } from '@/db/connect';
import { requireApprovedUser } from '@/lib/requireApprovedUser';
import { notifyProjectMessagesChanged } from '@/lib/projectMessageEvents';
import { projectPermissionCondition } from '@/lib/projectPermissionSql';
import { taskAccessCondition } from '../../../taskAccess';
import { taskMutationTransaction } from '../../../taskDependencySql';
import { projectAccessCondition } from '../projectAccess';
import { discussionTitleMaxLength, isDiscussionId } from '../discussionLinks';

export interface ProjectDiscussion {
  id: number;
  title: string;
  taskIds: number[];
}

export async function getProjectDiscussions(projectId: number): Promise<ProjectDiscussion[]> {
  const userId = await requireApprovedUser();
  if (!isDiscussionId(projectId)) return [];
  const rows: { id: number; title: string; taskIds: string | null }[] = await query(`
    SELECT d.id, d.title, tasks.taskIds
    FROM ProjectDiscussion d
    JOIN Project p ON p.id = d.projectId
    OUTER APPLY (
      SELECT TOP (1) m.dtc
      FROM ProjectActions m
      WHERE m.project_id = d.projectId AND m.discussionId = d.id
      ORDER BY m.dtc DESC, m.id DESC
    ) activity
    OUTER APPLY (
      SELECT STRING_AGG(CONVERT(NVARCHAR(MAX), t.id), ',') AS taskIds
      FROM ProjectDiscussionTask link JOIN Task t ON t.id = link.taskId AND t.projectId = d.projectId
      WHERE link.discussionId = d.id AND ${taskAccessCondition('@actorId')}
    ) tasks
    WHERE d.projectId = @projectId AND ${projectAccessCondition('@userId')}
    ORDER BY COALESCE(activity.dtc, d.createdAt), d.id
  `, { projectId, userId, actorId: userId });
  return rows.map(({ id, title, taskIds }) => ({ id, title, taskIds: taskIds?.split(',').map(Number) ?? [] }));
}

export async function getProjectDiscussionLocation(discussionId: number): Promise<{ projectId: number; companyId: number } | null> {
  const userId = await requireApprovedUser();
  if (!isDiscussionId(discussionId)) return null;
  const [location] = await query(`
    SELECT p.id AS projectId, p.companyId
    FROM ProjectDiscussion d JOIN Project p ON p.id = d.projectId
    WHERE d.id = @discussionId AND ${projectAccessCondition('@userId')}
  `, { discussionId, userId });
  return location ?? null;
}

export async function getProjectMessageLocation(projectId: number, messageId: number): Promise<{ discussionId: number | null } | null> {
  const userId = await requireApprovedUser();
  if (!isDiscussionId(projectId) || !isDiscussionId(messageId)) return null;
  const [location] = await query(`
    SELECT m.discussionId
    FROM ProjectActions m JOIN Project p ON p.id = m.project_id
    WHERE m.id = @messageId AND p.id = @projectId AND ${projectAccessCondition('@userId')}
  `, { projectId, messageId, userId });
  return location ?? null;
}

export async function renameProjectDiscussion(projectId: number, discussionId: number, title: string) {
  const userId = await requireApprovedUser();
  const name = typeof title === 'string' ? title.trim() : '';
  if (!isDiscussionId(projectId) || !isDiscussionId(discussionId) || !name || name.length > discussionTitleMaxLength) {
    throw new Error('Укажите название обсуждения');
  }
  const [updated] = await query(`
    UPDATE d SET title = @name
    OUTPUT INSERTED.id
    FROM ProjectDiscussion d JOIN Project p ON p.id = d.projectId
    WHERE d.id = @discussionId AND p.id = @projectId AND ${projectAccessCondition('@userId')}
  `, { projectId, discussionId, name, userId });
  if (!updated) throw new Error('Обсуждение недоступно');
  notifyProjectMessagesChanged(projectId);
}

// A task has one discussion. Lock the task while finding or assigning its discussion.
export async function assignProjectDiscussionToTask(projectId: number, taskId: number, discussionId?: number): Promise<number> {
  const userId = await requireApprovedUser();
  if (!isDiscussionId(projectId) || !isDiscussionId(taskId) || (discussionId !== undefined && !isDiscussionId(discussionId))) {
    throw new Error('Проверьте выбранное обсуждение и задачу');
  }
  const [assigned] = await query(taskMutationTransaction(`
    DECLARE @taskTitle NVARCHAR(160), @linkedId INT, @targetId INT = @discussionId;
    SELECT @taskTitle = LEFT(t.taskName, ${discussionTitleMaxLength})
    FROM Task t WITH (UPDLOCK, HOLDLOCK) JOIN Project p ON p.id = t.projectId
    WHERE t.id = @taskId AND p.id = @projectId AND ${taskAccessCondition('@actorId')}
      AND ${projectAccessCondition('@userId')};
    IF @taskTitle IS NULL THROW 51030, N'Задача недоступна', 1;

    SELECT @linkedId = link.discussionId FROM ProjectDiscussionTask link WHERE link.taskId = @taskId;
    IF @targetId IS NULL
    BEGIN
      IF EXISTS (SELECT 1 FROM ProjectDiscussion WHERE id = @linkedId AND projectId = @projectId)
        SET @targetId = @linkedId;
      ELSE
      BEGIN
        INSERT INTO ProjectDiscussion (projectId, title, createdBy) VALUES (@projectId, @taskTitle, @userId);
        SET @targetId = CONVERT(INT, SCOPE_IDENTITY());
      END;
    END;
    IF NOT EXISTS (SELECT 1 FROM ProjectDiscussion WHERE id = @targetId AND projectId = @projectId)
      THROW 51030, N'Обсуждение недоступно', 1;
    IF @linkedId IS NULL
      INSERT INTO ProjectDiscussionTask (taskId, discussionId) VALUES (@taskId, @targetId);
    ELSE IF @linkedId <> @targetId
    BEGIN
      IF EXISTS (SELECT 1 FROM ProjectDiscussion WHERE id = @linkedId AND projectId = @projectId)
        THROW 51030, N'У задачи уже есть обсуждение', 1;
      UPDATE ProjectDiscussionTask SET discussionId = @targetId WHERE taskId = @taskId;
    END;
    SELECT @targetId AS id;
  `), { projectId, taskId, discussionId: discussionId ?? null, actorId: userId, userId });
  notifyProjectMessagesChanged(projectId);
  return assigned.id;
}

export async function moveProjectDiscussionMessages(
  projectId: number,
  sourceId: number | null,
  messageIds: number[],
  destination: { id: number | null } | { title: string },
): Promise<number | null> {
  const userId = await requireApprovedUser();
  if (!isDiscussionId(projectId) || (sourceId !== null && !isDiscussionId(sourceId)) ||
    !Array.isArray(messageIds) || !messageIds.length || messageIds.length > 500 || !messageIds.every(isDiscussionId)) {
    throw new Error('Проверьте выбранные сообщения');
  }
  const ids = [...new Set(messageIds)];
  const title = destination && 'title' in destination && typeof destination.title === 'string' ? destination.title.trim() : null;
  const targetId = destination && 'id' in destination ? destination.id : undefined;
  if ((targetId === undefined && (!title || title.length > discussionTitleMaxLength)) ||
    (targetId !== undefined && (targetId === sourceId || (targetId !== null && !isDiscussionId(targetId))))) {
    throw new Error('Выберите другое обсуждение или введите название нового');
  }
  const [moved] = await query(taskMutationTransaction(`
    DECLARE @destinationId INT = @targetId;
    IF @title IS NOT NULL
    BEGIN
      INSERT INTO ProjectDiscussion (projectId, title, createdBy)
      SELECT p.id, @title, @userId FROM Project p WHERE p.id = @projectId AND ${projectAccessCondition('@userId')};
      IF @@ROWCOUNT = 0 THROW 51030, N'Проект недоступен', 1;
      SET @destinationId = CONVERT(INT, SCOPE_IDENTITY());
    END;
    IF @destinationId IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM ProjectDiscussion WHERE id = @destinationId AND projectId = @projectId
    ) THROW 51030, N'Обсуждение недоступно', 1;
    UPDATE m SET discussionId = @destinationId
    FROM ProjectActions m JOIN Project p ON p.id = m.project_id
    JOIN OPENJSON(@messageIds) WITH (id INT '$') ids ON ids.id = m.id
    WHERE p.id = @projectId AND ${projectAccessCondition('@userId')}
      AND (m.discussionId = @sourceId OR (m.discussionId IS NULL AND @sourceId IS NULL))
      AND (m.user_id = @userId OR ${projectPermissionCondition('manage', '@userId')});
    IF @@ROWCOUNT <> @count THROW 51030, N'Можно переносить свои сообщения. Для переноса чужих нужны права управления проектом.', 1;
    SELECT @destinationId AS id;
  `), { projectId, sourceId, targetId: targetId ?? null, title, messageIds: JSON.stringify(ids), count: ids.length, userId });
  notifyProjectMessagesChanged(projectId);
  return moved.id;
}
