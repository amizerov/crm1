import { uploadTaskDocument } from '../actions/taskDocuments';
import { taskDocumentChunkSize, taskDocumentSizeLimit } from '../taskDocumentLimits';

export async function uploadTaskFile(
  taskId: number,
  file: File,
  signal?: AbortSignal,
  onProgress?: (uploaded: number) => void,
) {
  if (file.size > taskDocumentSizeLimit) return { success: false, message: 'Максимальный размер файла — 10 МБ' };
  const chunks = Math.max(1, Math.ceil(file.size / taskDocumentChunkSize));
  const id = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}_${Math.random().toString(36).slice(2)}`;
  for (let index = 0; index < chunks; index++) {
    signal?.throwIfAborted();
    const formData = new FormData();
    const end = Math.min((index + 1) * taskDocumentChunkSize, file.size);
    if (chunks === 1) {
      formData.append('file', file);
    } else {
      formData.append('file', file.slice(index * taskDocumentChunkSize, end, file.type), file.name);
      formData.append('isChunk', 'true');
      formData.append('chunkIndex', String(index));
      formData.append('totalChunks', String(chunks));
      formData.append('originalName', file.name);
      formData.append('fileId', id);
    }

    const result = await uploadTaskDocument(taskId, formData);
    signal?.throwIfAborted();
    if (!result.success) return result;
    onProgress?.(end);
  }
  return { success: true, message: 'Документ успешно загружен' };
}
