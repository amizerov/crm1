import Link from "next/link";
import Image from "next/image";
import { getCurrentUser } from '@/app/(auth)/actions/login';
import { getProfileAvatar } from '@/app/profile/actions/account';
import AccountMenu from './AccountMenu';

export default async function Header() {
  const currentUser = await getCurrentUser();
  const avatar = currentUser ? await getProfileAvatar().catch(() => null) : null;

  return (
    <header className="bg-gray-100 dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 py-3 sticky top-0 z-[1000] shadow-sm">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex justify-between items-center gap-2">
        <div className="flex min-w-0 items-center gap-3 sm:gap-8">
          <Link
            href="/"
            className="flex min-w-0 items-center gap-2 no-underline sm:gap-3"
          >
            <Image 
              src="/logo1.png" 
              alt="TMS, RCC Logo" 
              width={40}
              height={40}
              className="shrink-0 rounded object-contain"
            />
            <span className="truncate text-lg font-bold text-blue-900 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 transition-colors sm:text-2xl">
              TMS, RCC
            </span>
          </Link>
          
          {currentUser && (
            <Link 
              href="/dashboard" 
              className="shrink-0 text-sm text-gray-700 dark:text-gray-300 no-underline hover:text-blue-600 dark:hover:text-blue-400 transition-colors sm:text-base"
            >
              Дашборд
            </Link>
          )}
        </div>
        
        <nav className="flex items-center gap-5">
          {currentUser ? (
            <AccountMenu
              key={currentUser.id}
              name={
                currentUser.nicName?.trim() ||
                currentUser.fullName?.trim() ||
                currentUser.login?.trim() ||
                currentUser.email?.trim() ||
                'Профиль'
              }
              initialAvatar={avatar}
            />
          ) : (
            <div className="flex items-center gap-3">
              <Link
                href="/register"
                className="no-underline bg-white dark:bg-gray-700 border border-blue-900 dark:border-blue-400 text-blue-600 dark:text-blue-400 px-3 py-1.5 rounded-md text-sm font-medium hover:bg-blue-50 dark:hover:bg-gray-600 transition-colors"
              >
                Регистрация
              </Link>
              <Link 
                href="/login" 
                className="no-underline bg-blue-900 dark:bg-blue-600 text-white px-4 py-2 rounded-md text-sm font-medium hover:bg-blue-700 dark:hover:bg-blue-500 transition-colors"
              >
                Войти
              </Link>
            </div>
          )}
        </nav>
      </div>
    </header>
  );
}
