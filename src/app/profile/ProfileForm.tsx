'use client';

import { useState, useTransition } from 'react';
import { updateUserProfile } from './actions/user';
import { resendVerificationEmail } from './actions/resendVerification';
import { notify } from '@/lib/notifications';
import { useRouter } from 'next/navigation';
import FormContainer from '@/components/FormContainer';
import FormFieldStandard from '@/components/FormFieldStandard';
import ButtonCancel from '@/components/ButtonCancel';
import { COMPONENT_STYLES } from '@/styles/constants';


type Users = {
  id: number;
  nicName: string;
  login: string;
  email?: string;
  phone?: string;
  fullName?: string;
  companyId?: number;
  companyName?: string;
  isOwner?: boolean;
  createdAt?: string;
  lastLogin?: string;
  isVerified?: boolean | number;
};

type ProfileFormProps = {
  user: Users;

  onCancel?: () => void;
  embedded?: boolean;
  onSaved?: () => void | Promise<void>;
  onDelete?: () => void;
  saveProfile?: typeof updateUserProfile;
};

export default function ProfileForm({ user, onCancel, embedded = false, onSaved, onDelete, saveProfile }: ProfileFormProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showEmailTooltip, setShowEmailTooltip] = useState(false);
  const [isPending, startTransition] = useTransition();

  const router = useRouter();

  const handleResendVerification = async () => {
    if (!user.email || !user.id) return;

    startTransition(async () => {
      const result = await resendVerificationEmail(user.id);
      
      if (result.success) {
        notify('Письмо подтверждения отправлено', 'success');
      } else {
        notify(result.error || 'Не удалось отправить письмо', 'error');
      }
    });
  };

  const handleSubmit = async (formData: FormData) => {
    setIsSubmitting(true);
    

    try {
      const result = await (saveProfile ?? updateUserProfile)(formData);
      
      if (result.success) {
        await onSaved?.();
        router.refresh();
        notify('Профиль успешно обновлен!', 'success');
      } else {
        notify(result.error || 'Произошла ошибка', 'error');
      }
    } catch (error) {
      console.error('Ошибка при обновлении профиля:', error);
      notify('Произошла ошибка при обновлении профиля', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };


  return (
    <>
      
      <FormContainer
        className={embedded ? '!p-4 !gap-3 !shadow-none [&>div]:!mb-0 [&>div:last-child]:!mt-3 [&_input]:!min-w-0 [&_input]:!py-1.5 [&_input]:!text-sm [&_input]:!bg-white [&_input]:!text-gray-900 dark:[&_input]:!bg-gray-900 dark:[&_input]:!text-gray-100 [&_select]:!min-w-0 [&_select]:!w-0 [&_select]:!py-1.5 [&_select]:!text-sm [&_select]:!bg-white [&_select]:!text-gray-900 dark:[&_select]:!bg-gray-900 dark:[&_select]:!text-gray-100' : ''}
        action={saveProfile ? undefined : handleSubmit}
        onSubmit={saveProfile ? event => {
          event.preventDefault();
          if (!isSubmitting) void handleSubmit(new FormData(event.currentTarget));
        } : undefined}
        useGrid={true}
        buttons={
          <>
            {onDelete && (
              <button type="button" onClick={onDelete} disabled={isSubmitting}
                className="mr-auto cursor-pointer rounded-md bg-red-600 px-4 py-2 text-sm text-white hover:bg-red-700 disabled:opacity-50 dark:bg-red-700 dark:hover:bg-red-600">
                Удалить
              </button>
            )}
            {onCancel ? <button type="button" onClick={onCancel} className="cursor-pointer rounded-md bg-gray-200 px-4 py-2 text-sm text-gray-800 dark:bg-gray-700 dark:text-gray-100">{saveProfile ? 'Отмена' : 'Закрыть'}</button> : <ButtonCancel />}
            <button
              type="submit"
              disabled={isSubmitting}
              style={{
                padding: embedded ? '8px 16px' : '12px 24px',
                fontSize: embedded ? '14px' : undefined,
                backgroundColor: isSubmitting ? '#6c757d' : '#007bff',
                color: 'white',
                border: 'none',
                borderRadius: '4px',
                cursor: isSubmitting ? 'not-allowed' : 'pointer',
              }}
            >
              {isSubmitting ? 'Сохранение...' : 'Сохранить'}
            </button>
          </>
        }
      >
        <input type="hidden" name="userId" value={user.id} />

        {/* Информация о пользователе */}
        {(user.createdAt || user.lastLogin) && (
          <div
            style={{
              gridColumn: '1 / -1',
              padding: '15px',
              backgroundColor: '#e3f2fd',
              borderRadius: '8px',
              marginBottom: '10px',
            }}
          >
            <p style={{ fontSize: '14px', color: '#1976d2', margin: 0 }}>
              <strong>Информация о пользователе:</strong>
            </p>
            {user.createdAt && (
              <p style={{ fontSize: '13px', color: '#555', margin: '5px 0 0 0' }}>
                Создан: <strong>{new Date(user.createdAt).toLocaleString('ru-RU')}</strong>
              </p>
            )}
            {user.lastLogin && (
              <p style={{ fontSize: '13px', color: '#555', margin: '5px 0 0 0' }}>
                Последний вход: <strong>{new Date(user.lastLogin).toLocaleString('ru-RU')}</strong>
              </p>
            )}
          </div>
        )}

        {/* Логин (disabled) */}
        <FormFieldStandard label="Логин (нельзя изменить)">
          <input
            type="text"
            id="login"
            value={user.login}
            disabled
            style={{ ...COMPONENT_STYLES.input, backgroundColor: '#f5f5f5' }}
          />
        </FormFieldStandard>

        {/* Никнейм */}
        <FormFieldStandard label="Никнейм" required>
          <input
            type="text"
            id="nicName"
            name="nicName"
            defaultValue={user.nicName}
            maxLength={saveProfile ? 50 : undefined}
            required
            style={COMPONENT_STYLES.input}
          />
        </FormFieldStandard>

        {/* Полное имя - на всю ширину */}
        <FormFieldStandard label="Полное имя" className="col-span-full">
          <input
            type="text"
            id="fullName"
            name="fullName"
            defaultValue={user.fullName || ''}
            maxLength={saveProfile ? 50 : undefined}
            style={COMPONENT_STYLES.input}
          />
        </FormFieldStandard>

        {/* Email */}
        {saveProfile ? (
          <FormFieldStandard label="Email">
            <input id="email" type="email" name="email" defaultValue={user.email || ''} maxLength={50} style={COMPONENT_STYLES.input} />
            <p className="mt-1 text-xs text-gray-600 dark:text-gray-400">
              Новый адрес нужно подтвердить.
            </p>
            {user.email && !user.isVerified && (
              <button type="button" onClick={handleResendVerification} disabled={isPending || isSubmitting}
                className="mt-1 cursor-pointer text-xs text-blue-700 hover:underline disabled:opacity-50 dark:text-blue-400">
                {isPending ? 'Отправка…' : 'Отправить письмо на сохранённый адрес'}
              </button>
            )}
          </FormFieldStandard>
        ) : <FormFieldStandard label="Email">
          <div className="relative">
            <input
              type="email"
              id="email"
              name="email"
              defaultValue={user.email || ''}
              className={`
                w-full px-3 py-2 rounded-md
                border focus:outline-none focus:ring-2
                bg-white dark:bg-gray-800
                text-gray-900 dark:text-gray-100
                ${user.email && (user.isVerified === 0 || user.isVerified === false || user.isVerified === null) 
                  ? 'border-2 border-red-400 dark:border-red-500 focus:ring-red-500 focus:border-red-500' 
                  : 'border-gray-300 dark:border-gray-600 focus:ring-blue-500 focus:border-blue-500'
                }
              `}
              onFocus={() => setShowEmailTooltip(true)}
              onBlur={() => setTimeout(() => setShowEmailTooltip(false), 200)}
            />
            
            {/* Кнопка отправки письма подтверждения */}
            {user.email && (user.isVerified === 0 || user.isVerified === false || user.isVerified === null) && (
              <button
                type="button"
                onClick={handleResendVerification}
                disabled={isPending}
                className="
                  group
                  absolute right-2 top-1/2 -translate-y-1/2
                  px-2 py-1
                  text-xs font-medium
                  bg-blue-600 hover:bg-blue-700
                  disabled:bg-blue-400 disabled:cursor-not-allowed
                  text-white
                  rounded
                  transition-all duration-200
                  overflow-hidden
                  w-6 hover:w-auto
                  cursor-pointer
                "
                title="Отправить письмо подтверждения"
              >
                <span className="flex items-center gap-1 whitespace-nowrap">
                  <svg 
                    className="w-3 h-3 flex-shrink-0" 
                    fill="none" 
                    stroke="currentColor" 
                    viewBox="0 0 24 24"
                  >
                    <path 
                      strokeLinecap="round" 
                      strokeLinejoin="round" 
                      strokeWidth={3} 
                      d="M5 13l4 4L19 7" 
                    />
                  </svg>
                  <span className="hidden group-hover:inline">
                    {isPending ? 'Отправка...' : 'Подтвердить'}
                  </span>
                </span>
              </button>
            )}
            
            {/* Облачко с предупреждением */}
            {showEmailTooltip && user.email && (user.isVerified === 0 || user.isVerified === false || user.isVerified === null) && (
              <div className="
                absolute left-0 top-full mt-2 z-10
                w-full min-w-[300px]
                p-3
                bg-red-50 dark:bg-red-900/30
                border border-red-300 dark:border-red-700
                rounded-lg shadow-lg
                text-sm text-red-800 dark:text-red-200
              ">
                <div className="flex items-start gap-2">
                  <span className="text-red-600 dark:text-red-400 flex-shrink-0 mt-0.5">⚠️</span>
                  <div>
                    <p className="font-semibold mb-1">Email не подтверждён</p>
                    <p className="text-xs opacity-90">
                    Наведите на галочку и нажмите «Подтвердить» для отправки письма
                    </p>
                  </div>
                </div>
                {/* Треугольник */}
                <div className="
                  absolute -top-2 left-4
                  w-4 h-4
                  bg-red-50 dark:bg-red-900/30
                  border-t border-l border-red-300 dark:border-red-700
                  transform rotate-45
                "></div>
              </div>
            )}
            

          </div>
        </FormFieldStandard>}

        {/* Телефон */}
        <FormFieldStandard label="Телефон">
          <input
            type="tel"
            id="phone"
            name="phone"
            defaultValue={user.phone || ''}
            maxLength={saveProfile ? 50 : undefined}
            style={COMPONENT_STYLES.input}
          />
        </FormFieldStandard>
      </FormContainer>
    </>
  );
}
