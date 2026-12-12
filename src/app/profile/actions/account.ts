'use server';

import { getCurrentUser } from '@/app/(auth)/actions/login';
import { query } from '@/db/connect';
import { getSession } from '@/lib/session';
import { mkdir, stat, writeFile, unlink } from 'fs/promises';
import path from 'path';
import bcrypt from 'bcrypt';
import { timingSafeEqual } from 'crypto';
import sharp from 'sharp';

function avatarPath(userId: number) {
  return path.join(process.cwd(), 'public', 'media', 'avatars', `user-${userId}.webp`);
}

export async function getProfileAvatar(): Promise<string | null> {
  const session = await getSession();
  if (!session.isLoggedIn || !session.userId) return null;
  try {
    const file = await stat(avatarPath(session.userId));
    return `/media/avatars/user-${session.userId}.webp?v=${file.mtimeMs}`;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

export async function getProfileDialogData() {
  const user = await getCurrentUser();
  if (!user) throw new Error('Требуется авторизация');
  const avatarUrl = await getProfileAvatar();
  return { user, avatarUrl };
}

export async function uploadProfileAvatar(formData: FormData) {
  const session = await getSession();
  if (!session.isLoggedIn || !session.userId) return { success: false, error: 'Требуется авторизация' };
  const file = formData.get('avatar');
  if (!(file instanceof File) || !file.size || file.size > 2 * 1024 * 1024) {
    return { success: false, error: 'Выберите изображение размером до 2 МБ' };
  }
  try {
    const image = sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 25_000_000 });
    const metadata = await image.metadata();
    if (!['jpeg', 'png', 'webp'].includes(metadata.format || '')) {
      return { success: false, error: 'Поддерживаются JPG, PNG и WebP' };
    }
    const buffer = await image.rotate().resize(256, 256, { fit: 'cover' }).webp({ quality: 85 }).toBuffer();
    const destination = avatarPath(session.userId);
    await mkdir(path.dirname(destination), { recursive: true });
    await writeFile(destination, buffer);
    return { success: true, avatarUrl: await getProfileAvatar() };
  } catch {
    return { success: false, error: 'Не удалось сохранить изображение. Проверьте формат файла.' };
  }
}

export async function removeProfileAvatar() {
  const session = await getSession();
  if (!session.isLoggedIn || !session.userId) return { success: false, error: 'Требуется авторизация' };
  try {
    await unlink(avatarPath(session.userId));
    return { success: true };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { success: true };
    return { success: false, error: 'Не удалось удалить аватар' };
  }
}

export async function changeProfilePassword(formData: FormData) {
  const session = await getSession();
  if (!session.isLoggedIn || !session.userId) return { success: false, error: 'Требуется авторизация' };
  const currentPassword = String(formData.get('currentPassword') || '');
  const newPassword = String(formData.get('newPassword') || '');
  const confirmation = String(formData.get('confirmPassword') || '');
  if (!currentPassword || newPassword.length < 8 || Buffer.byteLength(newPassword, 'utf8') > 72) {
    return { success: false, error: 'Введите текущий пароль и новый пароль от 8 символов (до 72 байт)' };
  }
  if (newPassword !== confirmation) return { success: false, error: 'Пароли не совпадают' };
  try {
    const rows = await query('SELECT password FROM [Users] WHERE id = @userId', { userId: session.userId });
    const stored = rows[0]?.password as string | undefined;
    if (!stored) return { success: false, error: 'Не удалось проверить пароль' };
    const inputBuffer = Buffer.from(currentPassword);
    const storedBuffer = Buffer.from(stored);
    const valid = /^\$2[aby]\$/.test(stored)
      ? await bcrypt.compare(currentPassword, stored)
      : inputBuffer.length === storedBuffer.length && timingSafeEqual(inputBuffer, storedBuffer);
    if (!valid) return { success: false, error: 'Текущий пароль неверен' };
    const password = await bcrypt.hash(newPassword, 12);
    const updated = await query('UPDATE [Users] SET password = @password OUTPUT INSERTED.id WHERE id = @userId AND password = @previousPassword', {
      userId: session.userId, password, previousPassword: stored,
    });
    if (!updated.length) return { success: false, error: 'Пароль уже изменился. Введите текущий пароль заново.' };
    return { success: true };
  } catch {
    return { success: false, error: 'Не удалось изменить пароль' };
  }
}
