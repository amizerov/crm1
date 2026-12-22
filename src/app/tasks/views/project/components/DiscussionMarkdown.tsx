import { memo, useId } from 'react';
import Markdown, { type Components } from 'react-markdown';
import remarkBreaks from 'remark-breaks';
import remarkGfm from 'remark-gfm';
import styles from './Discussion.module.css';

const remarkPlugins = [remarkGfm, remarkBreaks];

export default memo(function DiscussionMarkdown({ text }: { text: string }) {
  const prefix = `chat-md-${useId().replace(/[^\w-]/g, '')}-`;
  const footnoteLabel = `${prefix}footnote-label`;
  const components: Components = {
    a: ({ href, children, id, className, title, 'aria-label': label, 'aria-describedby': description }) => {
      if (!href) return <span>{children}</span>;
      const localAnchor = href.startsWith('#');
      return (
        <a href={href} id={id} className={className} title={title} aria-label={label}
          aria-describedby={description === 'footnote-label' ? footnoteLabel : description}
          target={localAnchor ? undefined : '_blank'} rel={localAnchor ? undefined : 'noopener noreferrer'}>
          {children}
        </a>
      );
    },
    h2: ({ id, className, children }) => (
      <h2 id={id === 'footnote-label' ? footnoteLabel : id} className={className}>{children}</h2>
    ),
    img: ({ src, alt }) => typeof src === 'string' && src
      ? <a href={src} target="_blank" rel="noopener noreferrer">{alt || 'Изображение'}</a>
      : <>{alt}</>,
    table: ({ children }) => (
      <div className={styles.markdownTable} role="region" aria-label="Таблица сообщения" tabIndex={0}>
        <table>{children}</table>
      </div>
    ),
  };

  return (
    <div className={styles.messageMarkdown}>
      <Markdown
        remarkPlugins={remarkPlugins}
        remarkRehypeOptions={{ clobberPrefix: prefix, footnoteLabel: 'Сноски', footnoteBackLabel: 'Вернуться к тексту' }}
        components={components}
      >
        {text}
      </Markdown>
    </div>
  );
});
