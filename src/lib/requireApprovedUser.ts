import { getSession } from './session';

/** Guard every private Server Action, including calls posted to public routes. */
export async function requireApprovedUser() {
  const session = await getSession();
  if (!session.isLoggedIn || !session.userId) {
    throw new Error('Доступ закрыт. Ожидайте подтверждения регистрации администратором.');
  }
  return session.userId;
}
