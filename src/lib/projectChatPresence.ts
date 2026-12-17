import { query } from '@/db/connect';
import { projectAccessCondition } from '@/app/tasks/views/project/projectAccess';

export async function refreshProjectChatPresence(projectId: number, userId: number, connectionId: string): Promise<number[]> {
  const rows = await query(`
    DECLARE @now DATETIME2 = SYSUTCDATETIME();
    DECLARE @expiresAt DATETIME2 = DATEADD(SECOND, 45, @now);

    IF EXISTS (
      SELECT 1 FROM Project p
      JOIN [Users] u ON u.id = @userId AND u.IsDeleted = 0
      WHERE p.id = @projectId AND ${projectAccessCondition('@userId')}
        AND (u.id = 1 OR (u.isAprooved = 1 AND ISNULL(u.isVerified, 1) = 1))
    )
    BEGIN
      UPDATE dbo.ProjectChatPresence SET expiresAt = @expiresAt
      WHERE projectId = @projectId AND connectionId = @connectionId;

      IF @@ROWCOUNT = 0
      BEGIN
        DELETE FROM dbo.ProjectChatPresence WHERE projectId = @projectId AND expiresAt <= @now;
        INSERT INTO dbo.ProjectChatPresence (projectId, connectionId, userId, expiresAt)
        VALUES (@projectId, @connectionId, @userId, @expiresAt);
      END;

      SELECT DISTINCT userId FROM dbo.ProjectChatPresence presence
      JOIN dbo.[Users] member ON member.id = presence.userId AND member.IsDeleted = 0
      WHERE projectId = @projectId AND expiresAt > @now
      ORDER BY userId;
    END;
  `, { projectId, userId, connectionId });
  return rows.map(({ userId }) => userId);
}

export async function removeProjectChatPresence(projectId: number, connectionId: string): Promise<void> {
  await query(`
    DELETE FROM dbo.ProjectChatPresence WHERE projectId = @projectId AND connectionId = @connectionId
  `, { projectId, connectionId });
}
