import { ALLOWED_IMAGE_TYPES } from '@/lib/fileValidation';

export function isChatImageType(type: string): type is keyof typeof ALLOWED_IMAGE_TYPES {
  return Object.hasOwn(ALLOWED_IMAGE_TYPES, type);
}

export function clipboardImageFiles(clipboard: DataTransfer): File[] {
  const files = Array.from(clipboard.files).filter(file => file.type.startsWith('image/'));
  const images = files.length ? files : Array.from(clipboard.items)
    .filter(item => item.kind === 'file' && item.type.startsWith('image/'))
    .map(item => item.getAsFile())
    .filter((file): file is File => file !== null);

  return images.map(file => {
    if (!isChatImageType(file.type)) return file;
    const format = ALLOWED_IMAGE_TYPES[file.type];
    if (format.extensions.some(extension => file.name.toLowerCase().endsWith(extension))) return file;
    return new File([file], `Скриншот${format.extensions[0]}`, { type: file.type });
  });
}

export function isChatImageName(name: string) {
  return Object.values(ALLOWED_IMAGE_TYPES).some(format =>
    format.extensions.some(extension => name.toLowerCase().endsWith(extension))
  );
}
