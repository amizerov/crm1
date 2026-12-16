import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Script from 'next/script';
import "./globals.css";
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import { ThemeProvider } from '@/providers/ThemeProvider';
import ThemeToggle from '@/components/ThemeToggle';
import NotificationViewport from '@/components/NotificationViewport';
import ConfirmationProvider from '@/components/ConfirmationProvider';

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Task Management System",
  description: "Система управления задачами",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ru" suppressHydrationWarning>
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased min-h-screen flex flex-col bg-gray-50 dark:bg-gray-900 text-gray-900 dark:text-gray-100`}
      >
        <Script id="theme-init" strategy="beforeInteractive">
          {`
            try {
              const theme = localStorage.getItem('theme') || 'dark';
              document.documentElement.classList.toggle('dark', theme === 'dark');
            } catch {}
          `}
        </Script>
        <ThemeProvider>
          <ConfirmationProvider>
            <Header />
            <ThemeToggle />
            <main className="flex-1 w-[80%] mx-auto px-4 py-5 min-h-0 has-[>[data-dashboard]]:grid has-[>[data-dashboard]]:min-h-min">
              {children}
            </main>
            <Footer />
          </ConfirmationProvider>
        </ThemeProvider>
        <NotificationViewport />
      </body>
    </html>
  );
}
