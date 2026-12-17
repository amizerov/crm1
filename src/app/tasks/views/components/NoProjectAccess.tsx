import Link from 'next/link';

export default function NoProjectAccess({ companyName, isOwner, canSwitchCompany }: {
  companyName?: string;
  isOwner?: boolean;
  canSwitchCompany?: boolean;
}) {
  return (
    <div className="flex flex-1 items-center justify-center overflow-y-auto p-5 sm:p-8">
      <section className="w-full max-w-3xl overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm dark:border-gray-700 dark:bg-gray-800">
        <div aria-hidden="true" className="bg-blue-100 px-8 py-8 dark:bg-blue-900 sm:px-14">
          <div className="mx-auto max-w-sm rounded-xl border border-blue-200 bg-white p-3 shadow-sm dark:border-blue-800 dark:bg-gray-900">
            <div className="mb-3 h-2 w-20 rounded-full bg-blue-200 dark:bg-blue-800" />
            <div className="grid grid-cols-3 gap-2">
              {[3, 2, 1].map(cards => (
                <div key={cards} className="space-y-2 rounded-lg bg-gray-100 p-2 dark:bg-gray-800">
                  {Array.from({ length: cards }, (_, index) => (
                    <div key={index} className="rounded border border-gray-200 bg-white p-2 dark:border-gray-700 dark:bg-gray-900">
                      <div className="h-1 w-2/3 rounded-full bg-blue-200 dark:bg-blue-800" />
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className="space-y-4 p-6 sm:p-8">
          <h2 className="text-2xl font-bold text-gray-900 dark:text-gray-100">Нет доступных проектов</h2>
          <p className="text-gray-700 dark:text-gray-300">
            В проекте команда ведёт задачи на Канбан-доске, планирует сроки на диаграмме Ганта и обсуждает работу в общем чате.
          </p>
          <p className="text-sm text-gray-600 dark:text-gray-400">
            {isOwner
              ? `Создайте первый проект в компании «${companyName}», чтобы начать работу с задачами.`
              : companyName
                ? `Попросите владельца компании «${companyName}» или администратора открыть вам доступ к нужному проекту.`
                : 'Попросите администратора добавить вас в компанию и открыть доступ к проекту.'}
            {canSwitchCompany && ' Если вы работаете в нескольких компаниях, выберите другую в боковой панели.'}
          </p>
          <Link
            href={isOwner ? '/projects/add' : '/dashboard'}
            className="inline-flex rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            {isOwner ? 'Создать проект' : 'На главную'}
          </Link>
        </div>
      </section>
    </div>
  );
}
