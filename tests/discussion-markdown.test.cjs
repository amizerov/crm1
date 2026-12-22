const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

async function loadRenderer() {
  const file = 'src/app/tasks/views/project/components/DiscussionMarkdown.tsx';
  const { outputText } = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  });
  const dependencies = {
    'react-markdown': await import('react-markdown'),
    'remark-breaks': await import('remark-breaks'),
    'remark-gfm': await import('remark-gfm'),
    './Discussion.module.css': { default: { messageMarkdown: 'messageMarkdown', markdownTable: 'markdownTable' } },
  };
  const exports = {};
  new Function('require', 'exports', outputText)(name => dependencies[name] || require(name), exports);
  return text => React.createElement(exports.default, { text });
}

test('discussion Markdown formats headings, task lists, tables and chat line breaks', async () => {
  const message = await loadRenderer();
  const html = renderToStaticMarkup(message([
    '## Reporting calendar', '', 'Keep **the deadline**.', 'Notify the team.', '',
    '| Date | Action |', '| --- | --- |', '| 23.12 | Update register |', '',
    '- [x] Received', '- [ ] Verify', '', '```text', 'Example', '```',
  ].join('\n')));

  assert.match(html, /<h2>Reporting calendar<\/h2>/);
  assert.match(html, /<strong>the deadline<\/strong>.<br\/>\s*Notify the team/);
  assert.match(html, /<table>[\s\S]*<th>Date<\/th>[\s\S]*<td>Update register<\/td>[\s\S]*<\/table>/);
  assert.match(html, /<input[^>]*disabled[^>]*checked/);
  assert.match(html, /<pre><code[^>]*>Example/);
});

test('discussion Markdown keeps raw HTML inert and opens images only by link', async () => {
  const message = await loadRenderer();
  const html = renderToStaticMarkup(message([
    '<b>literal HTML</b>', '', '[Unsafe](javascript:void%280%29)',
    '![Photo](https://example.test/photo.png)', '[Document](https://example.test/doc)',
  ].join('\n')));

  assert.match(html, /&lt;b&gt;literal HTML&lt;\/b&gt;/);
  assert.doesNotMatch(html, /href="javascript:|<img\b/);
  assert.match(html, /href="https:\/\/example.test\/photo.png"[^>]*>Photo<\/a>/);
  assert.match(html, /rel="noopener noreferrer"[^>]*>Document<\/a>/);
});

test('footnotes in separate discussion messages have independent targets', async () => {
  const message = await loadRenderer();
  const text = 'See note[^1].\n\n[^1]: Reference.';
  const html = renderToStaticMarkup(React.createElement(React.Fragment, null, message(text), message(text)));
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
  const hrefs = [...html.matchAll(/href="#([^"]+)"/g)].map(match => match[1]);
  assert.equal(ids.length, 6);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(hrefs.length, 4);
  assert.ok(hrefs.every(id => ids.includes(id)));
});
