'use client';

import { Fragment, useId, useState } from 'react';
import styles from './FeaturesSection.module.css';

const features = [
  { title: 'Канбан и статусы', description: 'Настройте колонки под свой процесс. Когда работа переходит от дизайнера к заказчику, перенесите карточку на проверку. Команда увидит, за кем следующий шаг.', icon: 'M4 4h16v16H4z M9 4v16 M15 4v16 M6 8h1 M11 12h2 M17 8h1' },
  { title: 'Задачи и подзадачи', description: 'Разделите большую задачу на части и назначьте исполнителей. Когда подзадача переходит в «Готово», прогресс обновляется в родительской карточке.', icon: 'M4 4h7v6H4z M7 10v9h6 M7 14h6 M14 12h6v4h-6z M14 18h6v4h-6z' },
  { title: 'Сроки и зависимости', description: 'Свяжите задачи на диаграмме Ганта. Видно, что можно делать параллельно, а какая работа ждёт завершения предыдущей.', icon: 'M3 3v18h18 M6 6h7v2H6z M10 11h8v2h-8z M15 16h6v2h-6z' },
  { title: 'Чек-листы и приёмка', description: 'Запишите в карточке, что нужно проверить перед сдачей. Отмечайте каждый пункт, чтобы при передаче работы не пропустить важную деталь.', icon: 'M3 6l2 2 4-5 M12 6h9 M3 13l2 2 4-5 M12 13h9 M3 20l2 2 4-5 M12 20h9' },
  { title: 'Обсуждения и файлы', description: 'Прикрепите макет к задаче и обсудите правки в комментариях. Коллеги увидят, какую версию согласовал заказчик и почему её выбрали.', icon: 'M4 4h16v13H9l-5 4z M8 9h8 M8 13h5' },
] as const;
const subtasks = ['Подготовить тексты', 'Согласовать макет', 'Сверстать страницу'];
const checklist = ['Проверить ссылки', 'Отправить тестовую заявку', 'Открыть сайт на телефоне'];
const owners = ['Анна', 'Олег', 'Ирина'];
const lanes = ['В работе', 'На проверке', 'Готово'];
const timeline = [
  { title: 'Тексты', range: '2 / 4', color: '#9baae8' },
  { title: 'Макет', range: '2 / 4', color: '#5771de' },
  { title: 'Вёрстка', range: '4 / 6', color: '#5771de' },
  { title: 'Проверка', range: '6 / 7', color: '#41b38e' },
];

export default function FeaturesSection() {
  const [selected, setSelected] = useState(1);
  const [ready, setReady] = useState([true, true, false]);
  const [checks, setChecks] = useState([true, false, false]);
  const [step, setStep] = useState(1);
  const [showHistory, setShowHistory] = useState(false);
  const id = useId();
  const isSubtasks = selected === 1;
  const progressState = isSubtasks ? ready : checks;
  const completed = progressState.filter(Boolean).length;
  const percent = Math.round(completed * 100 / 3);
  const note = selected === 0
    ? ['Дизайнер вносит правки.', 'Макет у заказчика. После согласования перенесите его в «Готово».', 'Макет согласован. Команда может завершить вёрстку.'][step]
    : selected === 1
      ? (completed === 3 ? 'Все подзадачи готовы. Основную задачу можно передать на проверку.' : 'Отметьте выполненную подзадачу и посмотрите, как изменится прогресс.')
      : selected === 2
        ? 'Тексты и макет готовят параллельно. Если вёрстка задержится, проверку в пятницу придётся перенести.'
        : selected === 3
          ? (completed === 3 ? 'Все пункты проверены. Передайте результат заказчику.' : 'Отметьте выполненные проверки. Решение о приёмке остаётся за заказчиком.')
          : 'Файл и решение заказчика остаются в карточке задачи.';

  return <section id="features" className={styles.section} aria-labelledby={`${id}-title`}>
    <div className={styles.inner}>
      <div className={styles.heading}>
        <h2 id={`${id}-title`}>Возможности <span>CRM1</span></h2>
        <p>Кто отвечает за запуск? Что уже готово? Где согласованный макет? Посмотрите, как команда находит ответы в одном проекте.</p>
      </div>
      <div className={styles.layout}>
        <div className={styles.choices}>
          {features.map((feature, index) => <div key={feature.title} className={styles.choice}>
            <button type="button" className={styles.choiceButton} aria-expanded={selected === index} aria-controls={`${id}-info-${index} ${id}-demo`} onClick={() => setSelected(index)}>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={feature.icon} /></svg>
              <span>{feature.title}</span><span className={styles.symbol} aria-hidden="true">{selected === index ? '−' : '+'}</span>
            </button>
            <p id={`${id}-info-${index}`} className={styles.description} hidden={selected !== index}>{feature.description}</p>
          </div>)}
        </div>
        <div className={styles.mobile}>
          <label className="sr-only" htmlFor={`${id}-select`}>Выберите возможность</label>
          <select id={`${id}-select`} value={selected} onChange={event => setSelected(Number(event.target.value))}>
            {features.map((feature, index) => <option key={feature.title} value={index}>{feature.title}</option>)}
          </select>
          <p>{features[selected].description}</p>
        </div>
        <div className={styles.stage}>
          <div className={styles.top}><span>Проект · Запуск сайта</span><span>Демо</span></div>
          <div id={`${id}-demo`} className={styles.demo} aria-label={features[selected].title}>
            {(selected === 1 || selected === 3) && <>
              <div className={styles.flex}><h3>{isSubtasks ? 'Главная страница' : 'Проверка сайта'}</h3><span className={styles.tag}>{isSubtasks ? 'Подзадачи' : 'Чек-лист'}</span></div>
              <div className={styles.flex}><b>Выполнено {completed} из 3</b><b>{percent}%</b></div>
              <div className={styles.meter} role="progressbar" aria-label="Выполнено" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}><span style={{ width: `${percent}%` }} /></div>
              <div>{(isSubtasks ? subtasks : checklist).map((title, index) => <label key={title} className={styles.line}>
                <input type="checkbox" checked={progressState[index]} onChange={event => {
                  const checked = event.target.checked;
                  (isSubtasks ? setReady : setChecks)(previous => previous.map((value, i) => i === index ? checked : value));
                }} />
                <span>{title}</span>{isSubtasks && <small>{owners[index]}</small>}
              </label>)}</div>
            </>}
            {selected === 0 && <>
              <h3>Доска проекта</h3>
              <div className={styles.board}>{lanes.map((lane, index) => <div className={styles.lane} key={lane}>
                <b>{lane}</b>
                {step === index && <div className={`${styles.tile} ${styles.focus}`}>Макет сайта</div>}
                <div className={styles.tile}>{['Вёрстка', 'Фотографии', 'Тексты'][index]}</div>
              </div>)}</div>
              <button type="button" className={styles.action} onClick={() => setStep(value => (value + 1) % 3)}>{['На проверку', 'Перенести в «Готово»', 'Повторить пример'][step]}</button>
            </>}
            {selected === 2 && <>
              <h3>План на неделю</h3>
              <div className={styles.chart} role="img" aria-label="Тексты и макет: понедельник–вторник. Вёрстка: среда–четверг. Проверка: пятница.">
                <span />{['Пн', 'Вт', 'Ср', 'Чт', 'Пт'].map(day => <span key={day}>{day}</span>)}
                {timeline.map(row => <Fragment key={row.title}><b style={{ gridColumn: 1 }}>{row.title}</b><i style={{ gridColumn: row.range, background: row.color }} /></Fragment>)}
              </div>
              <div className={styles.bubble}>Макет → Вёрстка → Проверка</div>
            </>}
            {selected === 4 && <>
              <h3>Согласование макета</h3>
              {showHistory && <div className={styles.bubble}><b>Анна · заказчик</b><p>Перенесите кнопку заявки выше, чтобы её было видно на телефоне.</p></div>}
              <div className={styles.bubble}><b>Олег · дизайнер</b><p>Поднял кнопку под заголовок. Прикрепил новую версию.</p><strong className={styles.file}>Макет_v3.pdf</strong></div>
              <div><b>Анна · заказчик</b><p>Третью версию согласовываю. Можно верстать.</p></div>
              <button type="button" className={styles.action} aria-expanded={showHistory} onClick={() => setShowHistory(value => !value)}>{showHistory ? 'Скрыть историю' : 'Показать предыдущую правку'}</button>
            </>}
          </div>
          <p className={styles.foot} aria-live="polite">{note}</p>
        </div>
      </div>
    </div>
  </section>;
}
