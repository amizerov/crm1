'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

// The guide uses headings, paragraphs and lists only. Render as React text, never raw HTML.
function GuideText({ text }: { text: string }) {
  return text.trim().split(/\r?\n\s*\r?\n/).map((block, index) => {
    const lines = block.split(/\r?\n/);
    if (lines.every(line => line.startsWith('- '))) {
      return <ul key={index} className="list-disc space-y-2 pl-5">{lines.map((line, i) => <li key={i}>{line.slice(2)}</li>)}</ul>;
    }
    if (lines.every(line => /^\d+\. /.test(line))) {
      return <ol key={index} className="list-decimal space-y-2 pl-5">{lines.map((line, i) => <li key={i}>{line.replace(/^\d+\. /, '')}</li>)}</ol>;
    }
    return <p key={index}>{lines.join(' ')}</p>;
  });
}

export default function TaskHelpDialog({ content, onClose }: { content: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [search, setSearch] = useState('');
  const sections = content.split(/^## /m).slice(1).map((section, index) => {
    const newline = section.indexOf('\n');
    return { title: section.slice(0, newline).trim(), text: section.slice(newline + 1), id: `${id}-${index}` };
  });
  const visible = sections.filter(section => `${section.title} ${section.text}`.toLocaleLowerCase('ru').includes(search.trim().toLocaleLowerCase('ru')));

  useEffect(() => {
    const dialog = ref.current!;
    const previousFocus = document.activeElement as HTMLElement | null;
    dialog.showModal();
    return () => { dialog.close(); previousFocus?.focus(); };
  }, []);

  return createPortal(
    <dialog
      ref={ref}
      aria-labelledby={`${id}-title`}
      onCancel={event => { event.preventDefault(); event.stopPropagation(); onClose(); }}
      onKeyDown={event => { if (event.key === 'Escape') event.stopPropagation(); }}
      className="fixed inset-0 m-auto h-[min(800px,90dvh)] w-[calc(100%-32px)] max-w-5xl overflow-hidden rounded-xl border border-gray-300 bg-white p-0 text-gray-900 shadow-2xl backdrop:bg-black/40 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100"
    >
      <div className="flex h-full min-h-0 flex-col">
        <header className="flex shrink-0 items-center justify-between gap-4 border-b border-gray-200 bg-gray-100 px-5 py-3 dark:border-gray-700 dark:bg-gray-900">
          <div>
            <h2 id={`${id}-title`} className="text-lg font-semibold">Справка: работа с задачами</h2>
            <p className="text-xs text-gray-500 dark:text-gray-400">Пошаговая инструкция по работе с задачами и проектами</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Закрыть справку" title="Закрыть справку" className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded text-2xl hover:bg-gray-200 dark:hover:bg-gray-700">×</button>
        </header>
        <div className="shrink-0 border-b border-gray-200 px-5 py-3 dark:border-gray-700">
          <input type="search" autoFocus value={search} onChange={event => setSearch(event.target.value)} aria-label="Поиск по справке" placeholder="Поиск по справке…" className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500 dark:border-gray-600 dark:bg-gray-900" />
        </div>
        <div className="flex min-h-0 flex-1">
          <nav aria-label="Разделы справки" className="hidden w-60 shrink-0 space-y-1 overflow-y-auto border-r border-gray-200 bg-gray-50 p-3 md:block dark:border-gray-700 dark:bg-gray-900/40">
            {visible.map(section => <button key={section.id} type="button" onClick={() => document.getElementById(section.id)?.scrollIntoView({ block: 'start' })} className="block w-full cursor-pointer rounded px-3 py-2 text-left text-sm hover:bg-gray-200 dark:hover:bg-gray-700">{section.title}</button>)}
          </nav>
          <div className="min-w-0 flex-1 overflow-y-auto px-6 py-5">
            {visible.length === 0 && <p className="text-sm text-gray-500 dark:text-gray-400">По вашему запросу ничего не найдено.</p>}
            {visible.map(section => <section key={section.id} id={section.id} className="mb-8 scroll-mt-5 last:mb-0">
              <h3 className="mb-3 text-lg font-semibold">{section.title}</h3>
              <div className="space-y-3 text-sm leading-7 text-gray-700 dark:text-gray-300"><GuideText text={section.text} /></div>
            </section>)}
          </div>
        </div>
      </div>
    </dialog>, document.body,
  );
}
