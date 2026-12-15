import path from 'node:path';

export function avatarPath(userId: number) {
  return path.join(process.cwd(), 'public', 'media', 'avatars', `user-${userId}.webp`);
}
