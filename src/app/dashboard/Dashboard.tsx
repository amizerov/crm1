'use client';

import { useState, useEffect } from 'react';
import Tooltip from './Tooltip';
import ButtonCard from './ButtonCard';
import { checkTasksAvailability } from './actions/checkTasks';
import { checkClientsAvailability } from './actions/checkClients';
import { checkEmployeesAvailability } from './actions/checkEmploys';
import { checkProjectsAvailability } from './actions/checkProjects';
import { getUserCompanies } from '@/app/projects/actions/actions';
import { getProjectsByCompany } from '@/app/projects/actions/actions';

function RestrictedCard({ title, description }: { title: string; description: string }) {
  return (
    <div className="flex h-full min-h-[216px] w-full flex-col items-center justify-center rounded-xl border border-gray-200 bg-gray-100 p-6 text-center dark:border-gray-700 dark:bg-gray-800">
      <div aria-hidden="true" className="mb-3 text-4xl grayscale">🔒</div>
      <h3 className="m-0 mb-2 text-lg font-semibold text-gray-700 dark:text-gray-300">{title}</h3>
      <p className="m-0 text-xs leading-relaxed text-gray-600 dark:text-gray-400">{description}</p>
    </div>
  );
}

export default function Dashboard({ canManageUsers, canManageEmployees }: { canManageUsers: boolean; canManageEmployees: boolean }) {
  const [highlightedCard, setHighlightedCard] = useState<string | null>(null);
  const [tooltip, setTooltip] = useState<string | null>(null);
  const [selectedCompanyName, setSelectedCompanyName] = useState<string>('');
  const [selectedProjectName, setSelectedProjectName] = useState<string>('');
  const [selectedProjectsCompanyName, setSelectedProjectsCompanyName] = useState<string>('');

  useEffect(() => {
    // Получаем выбранную компанию и проект из localStorage
    const loadSelectedData = async () => {
      try {
        const selectedCompanyId = localStorage.getItem('selectedCompanyId');
        const selectedProjectId = localStorage.getItem('selectedProjectId');
        
        if (selectedCompanyId || selectedProjectId) {
          const companies = await getUserCompanies();
          
          // Для задач: находим название компании и проекта
          if (selectedCompanyId && selectedCompanyId !== '0') {
            const company = companies.find((c: any) => c.id === parseInt(selectedCompanyId));
            if (company) {
              setSelectedCompanyName(company.companyName);
              setSelectedProjectsCompanyName(company.companyName); // Используем ту же компанию для проектов
              
              // Получаем проекты для этой компании
              if (selectedProjectId && selectedProjectId !== '0') {
                const projects = await getProjectsByCompany(parseInt(selectedCompanyId));
                const project = projects.find((p: any) => p.id === parseInt(selectedProjectId));
                if (project) {
                  setSelectedProjectName(project.projectName);
                }
              }
            }
          } else if (selectedCompanyId === '0') {
            setSelectedCompanyName('Все компании');
            setSelectedProjectsCompanyName('Все компании');
          }
        }
      } catch (error) {
        console.error('Ошибка при загрузке данных:', error);
      }
    };

    loadSelectedData();
  }, []);

  return (
    <nav aria-label="Разделы дашборда" data-dashboard="" className="flex min-w-0 items-center py-5">
      <div className="mx-auto grid w-full max-w-[1200px] auto-rows-fr content-start gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {/* Задачи - с проверкой */}
        <div className="relative">
          <ButtonCard
            icon="📋"
            title="Задачи"
            description={`Отслеживание задач${selectedCompanyName ? `\n🏢 ${selectedCompanyName}` : ''}${selectedProjectName ? `\n📁 ${selectedProjectName}` : ''}`}
            href="/tasks/views"
            color="#28a745"
            cardId="tasks"
            checkAvailability={checkTasksAvailability}
            isHighlighted={highlightedCard === 'tasks'}
            onHighlight={setHighlightedCard}
            onShowTooltip={setTooltip}
          />
          {tooltip && highlightedCard === 'tasks' && <Tooltip message={tooltip} position="top" />}
        </div>

        {/* Клиенты - с проверкой */}
        <div className="relative xl:col-start-4 xl:row-start-2">
          <ButtonCard
            icon="👥"
            title="Клиенты"
            description={`Управление базой клиентов${selectedCompanyName ? `\n🏢 ${selectedCompanyName}` : ''}`}
            href="/clients"
            color="#007bff"
            cardId="clients"
            checkAvailability={checkClientsAvailability}
            isHighlighted={highlightedCard === 'clients'}
            onHighlight={setHighlightedCard}
            onShowTooltip={setTooltip}
          />
          {tooltip && highlightedCard === 'clients' && <Tooltip message={tooltip} position="top" />}
        </div>

        {/* Компании - без проверки */}
        <div className="relative xl:col-start-4 xl:row-start-1">
          <ButtonCard
            icon="🏢"
            title="Компании / Отделы"
            description="Управление компаниями"
            href="/companies"
            color="#6f42c1"
            cardId="companies"
            isHighlighted={highlightedCard === 'companies'}
            onHighlight={setHighlightedCard}
            onShowTooltip={setTooltip}
          />
        </div>

        <div className="relative xl:col-start-3 xl:row-start-1">
          {canManageEmployees ? (
            <>
              <ButtonCard
                icon="👨‍💼"
                title="Сотрудники"
                description={`Список сотрудников${selectedCompanyName ? `\n🏢 ${selectedCompanyName}` : ''}`}
                href="/employees"
                color="#fd7e14"
                cardId="employees"
                checkAvailability={checkEmployeesAvailability}
                isHighlighted={highlightedCard === 'employees'}
                onHighlight={setHighlightedCard}
                onShowTooltip={setTooltip}
              />
              {tooltip && highlightedCard === 'employees' && <Tooltip message={tooltip} position="top" />}
            </>
          ) : <RestrictedCard title="Сотрудники" description="Раздел доступен владельцам компаний" />}
        </div>

        <div className="sm:col-start-2 sm:row-start-3 xl:col-start-3 xl:row-start-2">
          {canManageUsers ? (
            <ButtonCard
              icon="🔐"
              title="Пользователи"
              description="Подтверждение регистраций и управление доступом"
              href="/admin/users"
              color="var(--color-blue-600)"
              cardId="users"
              isHighlighted={highlightedCard === 'users'}
              onHighlight={setHighlightedCard}
              onShowTooltip={setTooltip}
            />
          ) : <RestrictedCard title="Пользователи" description="Раздел доступен администраторам системы" />}
        </div>

        {/* Проекты - с проверкой */}
        <div className="relative xl:col-start-2 xl:row-start-1">
          <ButtonCard
            icon="📁"
            title="Проекты"
            description={`Управление проектами${selectedProjectsCompanyName ? `\n🏢 ${selectedProjectsCompanyName}` : ''}`}
            href="/projects"
            color="#17a2b8"
            cardId="projects"
            checkAvailability={checkProjectsAvailability}
            isHighlighted={highlightedCard === 'projects'}
            onHighlight={setHighlightedCard}
            onShowTooltip={setTooltip}
          />
          {tooltip && highlightedCard === 'projects' && <Tooltip message={tooltip} position="top" />}
        </div>

        {/* Шаблоны - без проверки */}
        <div className="relative xl:col-start-2 xl:row-start-2">
          <ButtonCard
            icon="📝"
            title="Шаблоны процессов"
            description="Управление шаблонами"
            href="/templates"
            color="#20c997"
            cardId="templates"
            isHighlighted={highlightedCard === 'templates'}
            onHighlight={setHighlightedCard}
            onShowTooltip={setTooltip}
          />
        </div>
      </div>

      <style jsx global>{`
        @keyframes fadeIn {
          from {
            opacity: 0;
            transform: translateX(-50%) translateY(-10px);
          }
          to {
            opacity: 1;
            transform: translateX(-50%) translateY(0);
          }
        }
      `}</style>
    </nav>
  );
}
