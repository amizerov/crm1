'use client';

import { useEffect, useState, useTransition } from 'react';
import { notify } from '@/lib/notifications';
import { askTaskQuestion, getTaskEmailSettings, saveTaskEmailSettings } from '../../actions/taskEmailSettings';

const buttonClass = 'cursor-pointer rounded bg-gray-200 px-3 py-1.5 text-sm font-medium hover:bg-gray-300 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-gray-700 dark:hover:bg-gray-600';

export default function TaskEmailSettings({ taskId, onQuestionSaved }: {
  taskId: number;
  onQuestionSaved?: () => void;
}) {
  const [opened, setOpened] = useState(false);

  return (
    <details className="shrink-0 rounded border border-slate-300 p-3 dark:border-slate-600"
      onToggle={event => setOpened(event.currentTarget.open)}>
      <summary className="cursor-pointer text-sm font-medium">Оповещения по почте</summary>
      {opened && <SettingsForm key={taskId} taskId={taskId} onQuestionSaved={onQuestionSaved} />}
    </details>
  );
}

function SettingsForm({ taskId, onQuestionSaved }: { taskId: number; onQuestionSaved?: () => void }) {
  const [recipients, setRecipients] = useState<Awaited<ReturnType<typeof getTaskEmailSettings>>['recipients']>(undefined);
  const [loadFailed, setLoadFailed] = useState(false);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [savedIds, setSavedIds] = useState<number[]>([]);
  const [question, setQuestion] = useState('');
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    let active = true;
    const fail = (message: string) => {
      if (!active) return;
      setLoadFailed(true);
      notify(message);
    };

    getTaskEmailSettings(taskId).then(result => {
      if (!active) return;
      if (!result.recipients) {
        fail(result.error || 'Не удалось загрузить получателей.');
        return;
      }
      const ids = result.recipients.filter(recipient => recipient.selected).map(recipient => recipient.id);
      setRecipients(result.recipients);
      setSelectedIds(ids);
      setSavedIds(ids);
    }).catch(() => fail('Не удалось загрузить получателей.'));

    return () => { active = false; };
  }, [taskId]);

  const changed = selectedIds.length !== savedIds.length || selectedIds.some(id => !savedIds.includes(id));

  function save() {
    startTransition(async () => {
      try {
        const result = await saveTaskEmailSettings(taskId, selectedIds);
        if (result.error) {
          notify(result.error);
          return;
        }
        setSavedIds(selectedIds);
        notify('Получатели сохранены', 'success');
      } catch {
        notify('Не удалось сохранить получателей.');
      }
    });
  }

  function sendQuestion() {
    startTransition(async () => {
      try {
        const result = await askTaskQuestion(taskId, question);
        if (!result.saved) {
          notify(result.error || 'Не удалось задать вопрос.');
          return;
        }
        setQuestion('');
        onQuestionSaved?.();
        if (!result.sent || result.failed) {
          notify('Вопрос сохранён в действиях задачи. Не все получатели получили письмо.');
        } else {
          notify('Вопрос сохранён, письма отправлены', 'success');
        }
      } catch {
        notify('Не удалось задать вопрос.');
      }
    });
  }

  if (loadFailed) return null;
  if (!recipients) return <p role="status" className="mt-3 text-sm">Загрузка получателей…</p>;

  return (
    <div className="mt-3 space-y-3 text-sm">
      {recipients.length ? (
        <fieldset className="min-w-0">
          <legend className="mb-1 font-medium">Кого оповещать</legend>
          <div className="max-h-36 space-y-1 overflow-y-auto">
            {recipients.map(({ id, name, email }) => (
              <label key={id} className="flex items-start gap-2">
                <input type="checkbox" className="mt-1 shrink-0" disabled={pending}
                  checked={selectedIds.includes(id)}
                  onChange={event => setSelectedIds(ids => event.target.checked ? [...ids, id] : ids.filter(value => value !== id))} />
                <span className="min-w-0 break-words">{name} <span className="text-gray-600 dark:text-gray-400">{email}</span></span>
              </label>
            ))}
          </div>
          <button type="button" className={buttonClass + ' mt-2'} disabled={pending || !changed} onClick={save}>
            Сохранить получателей
          </button>
        </fieldset>
      ) : (
        <p>Нет пользователей с подтверждённой почтой и доступом к задаче.</p>
      )}
      {savedIds.length > 0 && (
        <form className="space-y-2 border-t border-slate-200 pt-3 dark:border-slate-700" onSubmit={event => {
          event.preventDefault();
          if (!pending && !changed && question.trim()) sendQuestion();
        }}>
          <label className="block">
            <span className="font-medium">Вопрос по задаче</span>
            <textarea value={question} onChange={event => setQuestion(event.target.value)} maxLength={1000}
              rows={3} disabled={pending}
              className="mt-1 block w-full rounded border border-slate-300 bg-white px-2 py-1 dark:border-slate-600 dark:bg-gray-700" />
          </label>
          <button type="submit" className={buttonClass} disabled={pending || changed || !question.trim()}>
            Задать вопрос
          </button>
        </form>
      )}
    </div>
  );
}
