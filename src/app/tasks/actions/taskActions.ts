'use server';
import { randomUUID } from 'node:crypto';
import { requireApprovedUser } from '@/lib/requireApprovedUser';

import { query } from '@/db/connect';
import { revalidatePath } from 'next/cache';
import { taskAccessCondition } from '../taskAccess';
import { commentAttachmentCountLimit, commentAttachmentSizeLimit, validateCommentAttachments } from '../taskCommentAttachments';
import { taskMutationTransaction } from '../taskDependencySql';
import { logTaskHistory } from './taskHistory';

export interface TaskAction {
  id: number;
  taskId: number;
  description: string;
  userId: number;
  dtc: string;
  dtu?: string;
  userName?: string;
  subtaskName?: string | null;
  attachments?: { id: number; originalName: string }[];
}

type AttachmentParams = Record<string, number | string | Buffer>;

function readCommentFiles(formData?: FormData) {
  const files = formData?.getAll('files') ?? [];
  if (!files.every(file => file instanceof File)) return { error: 'Некорректное вложение.' } as const;
  const error = validateCommentAttachments(files);
  return error ? { error } as const : { files } as const;
}

async function prepareCommentAttachments(files: File[], params: AttachmentParams) {
  const rows = await Promise.all(files.map(async (file, index) => {
    params[`name${index}`] = file.name;
    params[`content${index}`] = Buffer.from(await file.arrayBuffer());
    params[`path${index}`] = `/db/task/${randomUUID()}`;
    params[`mime${index}`] = (file.type || 'application/octet-stream').slice(0, 100);
    return `(@taskId, @actionId, @name${index}, @name${index}, @path${index},
      DATALENGTH(@content${index}), @mime${index}, @actorId, @content${index})`;
  }));
  return `INSERT INTO dbo.TaskDocuments (taskId, taskActionId, fileName, originalName, filePath, fileSize, mimeType, uploadedBy, fileContent)
    VALUES ${rows.join(', ')};`;
}

// Получить комментарии задачи и её непосредственных подзадач.
export async function getTaskActions(taskId: number): Promise<TaskAction[]> {
  const actorId = await requireApprovedUser();
  if (!Number.isInteger(taskId) || taskId <= 0 || taskId > 2147483647) return [];

  try {
    const actions: (TaskAction & { attachmentsJson: string })[] = await query(`
      WITH AccessibleTasks AS (
        SELECT t.id, t.parentId, t.taskName
        FROM Task t
        WHERE (t.id = @taskId OR t.parentId = @taskId)
          AND ${taskAccessCondition('@actorId')}
      )
      SELECT 
        ta.id,
        ta.taskId,
        ta.description,
        ta.userId,
        ta.dtc,
        ta.dtu,
        u.nicName as userName,
        CASE WHEN commentTask.id <> @taskId THEN commentTask.taskName END AS subtaskName,
        (SELECT d.id, d.originalName FROM dbo.TaskDocuments d
          WHERE d.taskActionId = ta.id AND d.taskId = ta.taskId ORDER BY d.id FOR JSON PATH) AS attachmentsJson
      FROM TaskActions ta
      JOIN AccessibleTasks commentTask ON commentTask.id = ta.taskId
      LEFT JOIN [Users] u ON ta.userId = u.id
      WHERE EXISTS (SELECT 1 FROM AccessibleTasks parent WHERE parent.id = @taskId)
      ORDER BY ta.dtc DESC, ta.id DESC
    `, { taskId, actorId });

    return actions.map(({ attachmentsJson, ...action }) => ({
      ...action,
      attachments: JSON.parse(attachmentsJson || '[]') as TaskAction['attachments'],
    }));
  } catch (error) {
    console.error('Ошибка при получении действий по задаче:', error);
    throw new Error('Не удалось получить действия по задаче');
  }
}

// Добавить действие по задаче
export async function addTaskAction(taskId: number, description: string, _userId: number, formData?: FormData): Promise<number> {
  const actorId = await requireApprovedUser();
  if (!Number.isInteger(taskId) || taskId <= 0 || taskId > 2147483647) throw new Error('Задача недоступна.');
  const result = readCommentFiles(formData);
  if ('error' in result) throw new Error(result.error);
  const { files } = result;
  if (files.length && description.length > 10_000) throw new Error('Введите комментарий длиной до 10 000 символов.');

  try {
    const params: AttachmentParams = { taskId, description, actorId };
    const insertAttachments = files.length ? await prepareCommentAttachments(files, params) : '';
    const [saved]: Array<{ id: number | null }> = await query(taskMutationTransaction(`SET NOCOUNT ON;
      DECLARE @created TABLE (id INT);
      INSERT INTO dbo.TaskActions (taskId, description, userId)
      OUTPUT INSERTED.id INTO @created
      SELECT t.id, @description, @actorId
      FROM dbo.Task t WITH (UPDLOCK, HOLDLOCK)
      WHERE t.id = @taskId AND ${taskAccessCondition('@actorId')};

      DECLARE @actionId INT = (SELECT id FROM @created);
      ${insertAttachments ? `IF @actionId IS NOT NULL ${insertAttachments}` : ''}
      SELECT @actionId AS id;
    `), params);
    if (!saved?.id) throw new Error('Задача недоступна.');
    
    // Логируем добавление комментария в историю задач
    await logTaskHistory(taskId, {
      actionType: 'comment_added',
      newValue: description.substring(0, 500), // Ограничиваем длину
      description: `Добавлен комментарий: ${description.substring(0, 100)}${description.length > 100 ? '...' : ''}`
    });
    
    // Перезагружаем страницу редактирования задачи
    revalidatePath(`/tasks/edit/${taskId}`);
    return saved.id;
  } catch (error) {
    console.error('Ошибка при добавлении действия:', error);
    throw new Error('Не удалось добавить действие');
  }
}

export async function attachFilesToTaskAction(taskId: number, actionId: number, formData: FormData) {
  try {
    const actorId = await requireApprovedUser();
    if ([taskId, actionId].some(id => !Number.isInteger(id) || id <= 0 || id > 2147483647)) {
      return { error: 'Комментарий недоступен.' };
    }
    const result = readCommentFiles(formData);
    if ('error' in result) return { error: result.error };
    const { files } = result;
    if (!files.length) return { error: 'Выберите файлы для прикрепления.' };

    const params: AttachmentParams = {
      taskId, actionId, actorId,
      maxExistingCount: commentAttachmentCountLimit - files.length,
      maxExistingSize: commentAttachmentSizeLimit - files.reduce((total, file) => total + file.size, 0),
    };
    const insertAttachments = await prepareCommentAttachments(files, params);
    const [saved] = await query(taskMutationTransaction(`SET NOCOUNT ON;
      DECLARE @state NVARCHAR(12) = N'unavailable';
      IF EXISTS (
        SELECT 1 FROM dbo.TaskActions ta WITH (UPDLOCK, HOLDLOCK)
        JOIN dbo.Task t ON t.id = ta.taskId
        WHERE ta.id = @actionId AND ta.taskId = @taskId AND ta.userId = @actorId
          AND ${taskAccessCondition('@actorId')}
      )
      BEGIN
        DECLARE @fileCount BIGINT, @fileSize BIGINT;
        SELECT @fileCount = COUNT_BIG(*), @fileSize = COALESCE(SUM(CONVERT(BIGINT, fileSize)), 0)
        FROM dbo.TaskDocuments WHERE taskActionId = @actionId AND taskId = @taskId;
        IF @fileCount > @maxExistingCount SET @state = N'count';
        ELSE IF @fileSize > @maxExistingSize SET @state = N'size';
        ELSE
        BEGIN
          ${insertAttachments}
          SET @state = N'saved';
        END;
      END;
      SELECT @state AS state;
    `), params);
    if (saved?.state === 'count') return { error: 'К комментарию можно прикрепить до 10 файлов.' };
    if (saved?.state === 'size') return { error: 'Общий размер вложений не должен превышать 4 МБ.' };
    if (saved?.state !== 'saved') return { error: 'Комментарий недоступен.' };
    return { success: true } as const;
  } catch (error) {
    console.error('Ошибка загрузки вложений комментария:', error);
    return { error: 'Не удалось прикрепить файлы.' };
  }
}

// Обновить действие по задаче
export async function updateTaskAction(actionId: number, description: string): Promise<void> {
  await requireApprovedUser();
  try {
    // Получаем информацию о действии и задаче для логирования
    const actionInfo = await query(`
      SELECT taskId, description as oldDescription FROM TaskActions WHERE id = @actionId
    `, { actionId });

    await query(`
      UPDATE TaskActions 
      SET description = @description, dtu = GETDATE()
      WHERE id = @actionId
    `, { actionId, description });

    // Логируем редактирование комментария в историю задач
    if (actionInfo.length > 0) {
      const { taskId, oldDescription } = actionInfo[0];
      await logTaskHistory(taskId, {
        actionType: 'comment_edited',
        oldValue: oldDescription?.substring(0, 500),
        newValue: description.substring(0, 500),
        description: `Отредактирован комментарий`
      });
    }
  } catch (error) {
    console.error('Ошибка при обновлении действия:', error);
    throw new Error('Не удалось обновить действие');
  }
}

// Удалить действие по задаче
export async function deleteTaskAction(actionId: number): Promise<void> {
  const actorId = await requireApprovedUser();
  try {
    const [deleted] = await query(taskMutationTransaction(`SET NOCOUNT ON;
      DECLARE @deleted TABLE (taskId INT, description NVARCHAR(MAX));
      DELETE ta
      OUTPUT DELETED.taskId, DELETED.description INTO @deleted
      FROM dbo.TaskActions ta
      JOIN dbo.Task t ON t.id = ta.taskId
      WHERE ta.id = @actionId AND ta.userId = @actorId AND ${taskAccessCondition('@actorId')};

      UPDATE d SET taskActionId = NULL
      FROM dbo.TaskDocuments d JOIN @deleted a ON a.taskId = d.taskId
      WHERE d.taskActionId = @actionId;
      SELECT taskId, description FROM @deleted;
    `), { actionId, actorId });
    if (!deleted) throw new Error('Комментарий недоступен.');

    const { taskId, description } = deleted;
    await logTaskHistory(taskId, {
      actionType: 'comment_deleted',
      oldValue: description?.substring(0, 500),
      description: `Удален комментарий: ${description?.substring(0, 100)}${(description?.length || 0) > 100 ? '...' : ''}`
    });
  } catch (error) {
    console.error('Ошибка при удалении действия:', error);
    throw new Error('Не удалось удалить действие');
  }
}
