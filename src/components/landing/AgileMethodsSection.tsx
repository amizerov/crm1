'use client';

import { useId, useState } from 'react';
import styles from './AgileMethodsSection.module.css';

const methods = [
  {
    title: 'Agile',
    kind: 'Философия и принципы',
    question: 'Как реагировать на изменения?',
    description: 'Набор ценностей и принципов гибкой работы. Команда регулярно показывает результат заказчику и уточняет планы с учётом его отзывов.',
  },
  {
    title: 'Канбан',
    kind: 'Метод управления потоком',
    question: 'Как управлять потоком задач?',
    description: 'Команда показывает этапы работы на доске и ограничивает число начатых задач. Новую задачу берут, когда для неё есть свободные ресурсы.',
  },
  {
    title: 'Scrum',
    kind: 'Фреймворк работы спринтами',
    question: 'Как работать короткими циклами?',
    description: 'Команда ставит цель на спринт длиной до месяца. В конце спринта обсуждает результат с заинтересованными сторонами и решает, как улучшить работу.',
  },
] as const;

const modes = [
  {
    id: 'flow',
    label: 'Поток заявок',
    description: 'Поддержка · Новые заявки поступают каждый день. Одновременно в работе не больше двух заявок.',
    columns: [
      { title: 'Очередь', task: 'Сбой выгрузки', owner: 'Ирина · срочно' },
      { title: 'В работе', task: 'Ошибка печати', owner: 'Олег · исправление' },
      { title: 'Проверка', task: 'Вход в систему', owner: 'Анна · заказчик' },
      { title: 'Готово', task: 'Доступ к отчёту', owner: 'Максим · принято' },
    ],
  },
  {
    id: 'sprint',
    label: 'Спринт',
    description: 'Разработка · Цель двухнедельного спринта — дать пользователю возможность выгружать отчёт в Excel.',
    columns: [
      { title: 'План спринта', task: 'Написать инструкцию', owner: 'Ирина · документация' },
      { title: 'В работе', task: 'Сформировать файл', owner: 'Олег · разработка' },
      { title: 'Тестирование', task: 'Проверить фильтры', owner: 'Анна · тестирование' },
      { title: 'Готово', task: 'Добавить кнопку', owner: 'Максим · интерфейс' },
    ],
  },
] as const;

export default function AgileMethodsSection() {
  const [activeMode, setActiveMode] = useState<(typeof modes)[number]['id']>('flow');
  const id = useId();

  return <section id="tools" className={styles.section} aria-labelledby={`${id}-title`}>
    <div className={styles.introduction}>
      <h2 id={`${id}-title`} className={styles.title}>Канбан, Scrum и Agile</h2>
      <p className={styles.intro}>Как организовать работу команды? Начните с того, как к вам поступают задачи и когда вы показываете результат заказчику.</p>
    </div>

    <div className={styles.methods}>
      {methods.map(method => <article key={method.title} className={styles.method}>
        <h3>{method.title}</h3>
        <span className={styles.kind}>{method.kind}</span>
        <p className={styles.question}>{method.question}</p>
        <p className={styles.explanation}>{method.description}</p>
      </article>)}
    </div>

    <div className={styles.demo} aria-labelledby={`${id}-demo-title`}>
      <div className={styles.demoBar}>
        <h3 id={`${id}-demo-title`}>Одна доска, два ритма работы</h3>
        <div className={styles.switch} role="group" aria-label="Ритм работы команды">
          {modes.map(mode => <button
            key={mode.id}
            id={`${id}-${mode.id}-button`}
            type="button"
            className={styles.modeButton}
            aria-pressed={activeMode === mode.id}
            aria-controls={`${id}-${mode.id}-panel`}
            onClick={() => setActiveMode(mode.id)}
          >{mode.label}</button>)}
        </div>
      </div>
      <div className={styles.panels}>
        {modes.map(mode => <div
          key={mode.id}
          id={`${id}-${mode.id}-panel`}
          className={styles.panel}
          role="region"
          aria-labelledby={`${id}-${mode.id}-button`}
          aria-hidden={activeMode !== mode.id}
        >
          <p className={styles.goal}>{mode.description}</p>
          <div className={styles.board}>
            {mode.columns.map((column, index) => <div key={column.title} className={styles.column}>
              <div className={styles.columnHeading}>
                <h4>{column.title}</h4>
                {mode.id === 'flow' && index === 1 && <span className={styles.wip}>WIP Limit: 1 / 2</span>}
              </div>
              <div className={styles.task}>
                <span>{column.task}</span>
                <small>{column.owner}</small>
              </div>
            </div>)}
          </div>
        </div>)}
      </div>
      <p className={styles.exampleNote}>Учебный пример: WIP-лимит и цель спринта показаны для объяснения подходов.</p>
      <span className="sr-only" role="status">{modes.find(mode => mode.id === activeMode)?.description}</span>
    </div>

    <p className={styles.conclusion}><strong>Канбан и Scrum можно сочетать.</strong> Канбан-доска визуализирует работу внутри спринта: помогает увидеть задержки и завершить начатое.</p>
  </section>;
}
