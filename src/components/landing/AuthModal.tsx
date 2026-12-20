'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { loginAction } from '@/app/(auth)/actions/login';
import { registerUser } from '@/app/(auth)/actions/register';
import { notify } from '@/lib/notifications';

export default function AuthModal() {
  const router = useRouter();
  const params = useSearchParams();
  const auth = params.get('auth');
  const mode = auth === 'login' || auth === 'register' ? auth : null;
  const isOpen = mode !== null;
  const isRegister = mode === 'register';
  const dialogRef = useRef<HTMLDialogElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const pointerStartedOnBackdrop = useRef(false);
  const [isPending, startTransition] = useTransition();
  const [savedLogin, setSavedLogin] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    const cookie = document.cookie.split('; ').find(item => item.startsWith('lastLogin='));
    if (cookie) {
      try { setSavedLogin(decodeURIComponent(cookie.slice('lastLogin='.length))); } catch { }
    }
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (mode) {
      if (!dialog.open) dialog.showModal();
      setShowPassword(false);
      formRef.current?.querySelector<HTMLInputElement>('input')?.focus();
    } else if (dialog.open) dialog.close();
  }, [mode]);

  useEffect(() => {
    if (!isOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; };
  }, [isOpen]);

  function changeMode(next: 'login' | 'register' | null) {
    if (isPending) return;
    const nextParams = new URLSearchParams(params.toString());
    if (next) nextParams.set('auth', next);
    else {
      nextParams.delete('auth');
      nextParams.delete('returnTo');
    }
    router.replace(nextParams.size ? `/?${nextParams}` : '/', { scroll: false });
  }

  function isBackdropClick(event: React.MouseEvent<HTMLDialogElement>) {
    if (event.target !== event.currentTarget) return false;
    const rect = event.currentTarget.getBoundingClientRect();
    return event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom;
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isPending) return;
    const data = new FormData(event.currentTarget);
    const password = String(data.get('password') || '');
    const login = String(data.get('login') || '').trim();
    const fullName = String(data.get('fullName') || '').trim();
    const email = String(data.get('email') || '').trim();

    if (!password || (isRegister ? !fullName || !email : !login)) {
      notify('Заполните все обязательные поля');
      return;
    }
    if (isRegister && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      notify('Введите корректный email адрес');
      return;
    }
    if (isRegister && password.length < 6) {
      notify('Пароль должен быть не менее 6 символов');
      return;
    }
    if (isRegister && password !== data.get('confirmPassword')) {
      notify('Пароли не совпадают');
      return;
    }
    if (!isRegister) {
      data.set('login', login);
      const returnTo = params.get('returnTo');
      if (returnTo) data.set('returnTo', returnTo);
      document.cookie = `lastLogin=${encodeURIComponent(login)}; Max-Age=2592000; Path=/; SameSite=Lax`;
    }

    startTransition(async () => {
      try {
        if (isRegister) {
          const result = await registerUser(email, password, fullName);
          if (result.error) notify(result.error);
          else if (result.success) {
            notify(result.message || 'Регистрация успешна! Проверьте email для подтверждения.', 'success');
            setSavedLogin(email);
            const nextParams = new URLSearchParams(params.toString());
            nextParams.set('auth', 'login');
            router.replace(`/?${nextParams}`, { scroll: false });
          }
        } else {
          const result = await loginAction(data);
          if (result.success && result.redirectTo) router.push(result.redirectTo);
          else notify(result.error || 'Произошла ошибка при входе');
        }
      } catch {
        notify('Не удалось выполнить запрос. Попробуйте ещё раз.');
      }
    });
  }

  return <dialog
    ref={dialogRef}
    className="auth-dialog"
    aria-label={isRegister ? 'Регистрация' : 'Вход'}
    onCancel={event => { event.preventDefault(); changeMode(null); }}
    onClose={() => { if (mode) changeMode(null); }}
    onPointerDown={event => { pointerStartedOnBackdrop.current = isBackdropClick(event); }}
    onPointerCancel={() => { pointerStartedOnBackdrop.current = false; }}
    onClick={event => {
      const startedOnBackdrop = pointerStartedOnBackdrop.current;
      pointerStartedOnBackdrop.current = false;
      if (startedOnBackdrop && isBackdropClick(event)) changeMode(null);
    }}
  >
    <button className="auth-close" type="button" aria-label="Закрыть окно" disabled={isPending} onClick={() => changeMode(null)}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
    </button>
    <div className="auth-brand"><span aria-hidden="true"><svg width="19" height="19" viewBox="0 0 26 26" fill="none"><path d="M4 6v14M13 6v8M22 6v11" stroke="currentColor" strokeWidth="5" strokeLinecap="round" /></svg></span> CRM1</div>
    <form key={mode} ref={formRef} onSubmit={submit} noValidate aria-busy={isPending}>
      <fieldset disabled={isPending}>
        {isRegister ? <>
          <label htmlFor="auth-name">Полное имя</label>
          <input id="auth-name" name="fullName" autoComplete="name" placeholder="Иван Иванов" required />
          <label htmlFor="auth-email">Email</label>
          <input id="auth-email" type="email" name="email" autoComplete="email" placeholder="ivan@example.com" required />
        </> : <>
          <label htmlFor="auth-login">Логин</label>
          <input id="auth-login" name="login" autoComplete="username" placeholder="Логин или email" value={savedLogin} onChange={event => setSavedLogin(event.target.value)} required />
        </>}
        <label htmlFor="auth-password">Пароль</label>
        <div className="auth-password">
          <input id="auth-password" type={showPassword ? 'text' : 'password'} name="password" autoComplete={isRegister ? 'new-password' : 'current-password'} placeholder={isRegister ? 'Минимум 6 символов' : 'Введите пароль'} minLength={isRegister ? 6 : undefined} required />
          <button type="button" aria-label={showPassword ? 'Скрыть пароль' : 'Показать пароль'} aria-pressed={showPassword} onClick={() => setShowPassword(value => !value)}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" />{showPassword && <path d="m3 3 18 18" />}</svg>
          </button>
        </div>
        {isRegister && <>
          <label htmlFor="auth-confirm">Повторите пароль</label>
          <input id="auth-confirm" name="confirmPassword" type={showPassword ? 'text' : 'password'} autoComplete="new-password" placeholder="Ещё раз пароль" minLength={6} required />
        </>}
        <button className="auth-submit" type="submit">{isPending ? (isRegister ? 'Регистрируем…' : 'Входим…') : (isRegister ? 'Зарегистрироваться' : 'Войти')}<span aria-hidden="true">→</span></button>
      </fieldset>
    </form>
    <p className="auth-switch">{isRegister ? 'Уже есть аккаунт?' : 'Ещё нет аккаунта?'}{' '}<button type="button" disabled={isPending} onClick={() => changeMode(isRegister ? 'login' : 'register')}>{isRegister ? 'Войти' : 'Зарегистрироваться'}</button></p>
  </dialog>;
}
