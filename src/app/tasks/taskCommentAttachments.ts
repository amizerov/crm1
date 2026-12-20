export const commentAttachmentSizeLimit = 4 * 1024 * 1024;
export const commentAttachmentCountLimit = 10;

export function validateCommentAttachments(files: readonly File[]): string | null {
  if (files.length > commentAttachmentCountLimit) return 'К комментарию можно прикрепить до 10 файлов.';
  if (files.some(file => !file.name.trim() || file.name.length > 255 || /[/\\\x00-\x1f]/.test(file.name))) {
    return 'Некорректное имя вложения.';
  }
  if (files.some(file => file.size === 0)) return 'Пустые файлы нельзя прикрепить к комментарию.';
  if (files.reduce((total, file) => total + file.size, 0) > commentAttachmentSizeLimit) {
    return 'Общий размер вложений не должен превышать 4 МБ.';
  }
  return null;
}
