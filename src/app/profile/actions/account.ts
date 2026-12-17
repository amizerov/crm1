'use server';

import { getCurrentUser } from '@/app/(auth)/actions/login';
import { query } from '@/db/connect';
import { getSession } from '@/lib/session';
import { avatarPath } from '@/lib/profileAvatar';
import { mkdir, stat, writeFile, unlink } from 'fs/promises';
import path from 'path';
import bcrypt from 'bcrypt';
import { timingSafeEqual } from 'crypto';
import sharp from 'sharp';

type AvatarSaveResult = { success: true; avatarUrl: string | null } | { success: false; error: string };

export async function getProfileAvatar(): Promise<string | null> {
  const session = await getSession();
  if (!session.isLoggedIn || !session.userId) return null;
  return readAvatarUrl(session.userId);
}

async function readAvatarUrl(userId: number, admin = false) {
  try {
    const file = await stat(avatarPath(userId));
    const target = admin ? `&userId=${userId}` : '';
    return `/api/profile/avatar?v=${userId}-${file.mtimeMs}${target}`;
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

export async function uploadProfileAvatar(formData: FormData): Promise<AvatarSaveResult> {
  const session = await getSession();
  if (!session.isLoggedIn || !session.userId) return { success: false, error: 'Требуется авторизация' };
  return saveAvatar(session.userId, formData);
}

async function saveAvatar(userId: number, formData: FormData, admin = false): Promise<AvatarSaveResult> {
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
    const destination = avatarPath(userId);
    await mkdir(path.dirname(destination), { recursive: true });
    await writeFile(destination, buffer);
    return { success: true, avatarUrl: await readAvatarUrl(userId, admin) };
  } catch {
    return { success: false, error: 'Не удалось сохранить изображение. Проверьте формат файла.' };
  }
}

export async function removeProfileAvatar() {
  const session = await getSession();
  if (!session.isLoggedIn || !session.userId) return { success: false, error: 'Требуется авторизация' };
  return deleteAvatar(session.userId);
}

async function deleteAvatar(userId: number) {
  try {
    await unlink(avatarPath(userId));
    return { success: true };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { success: true };
    return { success: false, error: 'Не удалось удалить аватар' };
  }
}

export async function changeProfilePassword(formData: FormData) {
  const session = await getSession();
  if (!session.isLoggedIn || !session.userId) return { success: false, error: 'Требуется авторизация' };
  return setAccountPassword(session.userId, session.userId, formData);
}

async function setAccountPassword(actorId: number, userId: number, formData: FormData) {
  const currentPassword = formData.get('currentPassword');
  const newPassword = formData.get('newPassword');
  const confirmation = formData.get('confirmPassword');
  if (typeof currentPassword !== 'string' || !currentPassword || typeof newPassword !== 'string' ||
    newPassword.length < 8 || Buffer.byteLength(newPassword, 'utf8') > 72) {
    return { success: false, error: 'Введите текущий пароль и новый пароль от 8 символов (до 72 байт)' };
  }
  if (newPassword !== confirmation) return { success: false, error: 'Пароли не совпадают' };
  try {
    const rows = await query('SELECT password FROM [Users] WHERE id = @userId', { userId: actorId });
    const stored = rows[0]?.password as string | undefined;
    if (!stored) return { success: false, error: 'Не удалось проверить пароль' };
    const inputBuffer = Buffer.from(currentPassword);
    const storedBuffer = Buffer.from(stored);
    const valid = /^\$2[aby]\$/.test(stored)
      ? await bcrypt.compare(currentPassword, stored)
      : inputBuffer.length === storedBuffer.length && timingSafeEqual(inputBuffer, storedBuffer);
    if (!valid) return { success: false, error: 'Текущий пароль неверен' };
    const password = await bcrypt.hash(newPassword, 12);
    const updated = actorId === userId
      ? await query('UPDATE [Users] SET password = @password OUTPUT INSERTED.id WHERE id = @userId AND password = @previousPassword', {
        userId, password, previousPassword: stored,
      })
      : await query(`UPDATE [Users] SET password = @password OUTPUT INSERTED.id WHERE id = @userId
        AND EXISTS (SELECT 1 FROM [Users] WHERE id = @actorId AND password = @previousPassword)`, {
        userId, actorId, password, previousPassword: stored,
      });
    if (!updated.length) {
      return { success: false, error: actorId === userId
        ? 'Пароль уже изменился. Введите текущий пароль заново.'
        : 'Не удалось сохранить пароль. Проверьте текущий пароль и повторите попытку.' };
    }
    return { success: true };
  } catch {
    return { success: false, error: 'Не удалось изменить пароль' };
  }
}

async function findManagedUser(userId: number) {
  const admin = await getSession();
  if (!admin.isLoggedIn || admin.userId !== 1 || !Number.isInteger(userId) || userId < 1 || userId > 2147483647) {
    return null;
  }
  const [user] = await query(`SELECT id, login, nicName, fullName, email, phone, isVerified
    FROM [Users] WHERE id = @userId AND IsDeleted = 0`, { userId });
  return user ?? null;
}

export async function getAdminProfileDialogData(userId: number) {
  const user = await findManagedUser(userId);
  if (!user) return null;
  return { user, avatarUrl: await readAvatarUrl(userId, true) };
}

export async function uploadAdminProfileAvatar(userId: number, formData: FormData): Promise<AvatarSaveResult> {
  if (!await findManagedUser(userId)) return { success: false, error: 'Пользователь недоступен' };
  return saveAvatar(userId, formData, true);
}

export async function removeAdminProfileAvatar(userId: number) {
  if (!await findManagedUser(userId)) return { success: false, error: 'Пользователь недоступен' };
  return deleteAvatar(userId);
}

export async function changeAdminProfilePassword(userId: number, formData: FormData) {
  if (!await findManagedUser(userId)) return { success: false, error: 'Пользователь недоступен' };
  return setAccountPassword(1, userId, formData);
}
