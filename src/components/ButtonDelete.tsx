'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import ConfirmDialog from './ConfirmDialog';
import { notify } from '@/lib/notifications';

interface ButtonDeleteProps {
  /** Текст на кнопке удаления */
  buttonText?: string;
  /** Заголовок модального окна подтверждения */
  confirmTitle: string;
  /** Текст подтверждения в модальном окне */
  confirmMessage: string;
  /** Server action для удаления */
  deleteAction: () => Promise<{ success: boolean; error?: string } | void>;
  /** URL для перенаправления после удаления (переопределяет редирект из server action) */
  redirectTo?: string;
  /** Дополнительный класс */
  className?: string;
  /** Отключить кнопку */
  disabled?: boolean;
}

export default function ButtonDelete({
  buttonText = 'Удалить',
  confirmTitle,
  confirmMessage,
  deleteAction,
  redirectTo,
  className = '',
  disabled = false
}: ButtonDeleteProps) {
  const [showModal, setShowModal] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const router = useRouter();

  return (
    <>
      <button
        type="button"
        onClick={() => setShowModal(true)}
        disabled={disabled || isDeleting}
        className={`
          px-6 py-3 
          bg-red-600 dark:bg-red-700
          hover:bg-red-700 dark:hover:bg-red-600
          disabled:bg-gray-500 disabled:cursor-not-allowed disabled:opacity-60
          text-white font-medium
          rounded transition-all
          cursor-pointer
          ${className}
        `}
      >
        {isDeleting ? 'Удаляется...' : buttonText}
      </button>

      {showModal && (
        <ConfirmDialog
          title={confirmTitle}
          message={confirmMessage}
          pending={isDeleting}
          onCancel={() => setShowModal(false)}
          onConfirm={async () => {
            setIsDeleting(true);
            try {
              const result = await deleteAction();
              if (result && !result.success) {
                notify(result.error || 'Произошла ошибка при удалении');
                return;
              }
              setShowModal(false);
              if (redirectTo) router.push(redirectTo);
            } catch (error) {
              console.error('Ошибка при удалении:', error);
              notify(error instanceof Error ? error.message : 'Произошла ошибка при удалении');
            } finally {
              setIsDeleting(false);
            }
          }}
        />
      )}
    </>
  );
}