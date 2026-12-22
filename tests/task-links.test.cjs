const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

function load(file, dependencies = {}) {
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const exports = {};
  new Function('require', 'exports', 'process', code)(name => {
    if (name in dependencies) return dependencies[name];
    throw new Error(`Unexpected dependency: ${name}`);
  }, exports, process);
  return exports;
}

const links = load('src/lib/taskLinks.ts');
const navigation = {
  redirect: url => { throw Object.assign(new Error('redirect'), { url }); },
  notFound: () => { throw new Error('notFound'); },
};

test('task IDs reject ambiguous, repeated, and out-of-range values', () => {
  assert.equal(links.parseTaskId('2254'), 2254);
  for (const value of [undefined, [], ['2254', '3290'], '', '0', '-1', '1.2', '2254abc', 'Infinity', '2147483648']) {
    assert.equal(links.parseTaskId(value), undefined);
  }
});

test('links from old emails redirect to the selected task on Kanban', async () => {
  const { default: page } = load('src/app/tasks/edit/[id]/page.tsx', {
    'next/navigation': navigation, '@/lib/taskLinks': links,
  });
  await assert.rejects(page({ params: Promise.resolve({ id: '2254' }) }), { url: '/tasks/views?task=2254' });
  await assert.rejects(page({ params: Promise.resolve({ id: '2254abc' }) }), { message: 'notFound' });
});

function boardPage(user) {
  return load('src/app/tasks/views/page.tsx', {
    'react/jsx-runtime': require('react/jsx-runtime'),
    'next/navigation': navigation,
    '@/lib/taskLinks': links,
    './project/discussionLinks': load('src/app/tasks/views/project/discussionLinks.ts'),
    '@/app/(auth)/actions/login': { getCurrentUser: async () => user },
    '@/db/connect': { query: async () => [{ count: 1 }] },
    '../actions/getUserCompanies': { getUserCompanies: async () => [] },
    './inbox/actions/getTasksHistory': {
      getTasksHistory: async () => [], getUnreadHistoryCount: async () => 0, getTasksStatsMap: async () => new Map(),
    },
    './TaskViewLayout': { default: () => null },
    'next/link': { default: () => null },
    'fs/promises': { readFile: async () => '' },
    path: { default: require('node:path') },
  }).default;
}

test('login keeps the selected task in returnTo without accessing task data', async () => {
  await assert.rejects(boardPage(null)({ searchParams: Promise.resolve({ task: '2254' }) }), {
    url: '/login?returnTo=%2Ftasks%2Fviews%3Ftask%3D2254',
  });
  await assert.rejects(boardPage(null)({ searchParams: Promise.resolve({ task: ['2254', '3290'] }) }), { url: '/login' });
});

test('authenticated task links pass the requested task to the board', async () => {
  const result = await boardPage({ id: 7 })({ searchParams: Promise.resolve({ task: '3290' }) });
  assert.equal(result.props.initialTaskId, 3290);
});

test('discussion links open the selected discussion and survive sign-in', async () => {
  const searchParams = Promise.resolve({ discussion: '42' });
  await assert.rejects(boardPage(null)({ searchParams }), {
    url: '/login?returnTo=%2Ftasks%2Fviews%3Fdiscussion%3D42',
  });
  const result = await boardPage({ id: 7 })({ searchParams });
  assert.equal(result.props.initialDiscussionId, 42);
});

test('both HTML and plain-text emails link directly to the selected task on Kanban', async () => {
  const previous = process.env.NEXT_PUBLIC_APP_URL;
  process.env.NEXT_PUBLIC_APP_URL = 'https://crm.example.invalid/';
  try {
    const sent = [];
    const { deliverTaskEmail } = load('src/app/tasks/taskEmail.ts', {
      'next/server': {}, '@/db/connect': {}, './taskAccess': {}, '@/lib/taskLinks': links,
      './taskEmailTemplate': load('src/app/tasks/taskEmailTemplate.ts'),
      '@/lib/email': { sendEmail: async (...mail) => { sent.push(mail); return { success: true }; } },
    });
    await deliverTaskEmail([{ taskName: 'Entrant', email: 'member@example.invalid' }], 2254, 'Comment', 'Text');
    assert.equal(sent.length, 1);
    assert.match(sent[0][2], /href="https:\/\/crm\.example\.invalid\/tasks\/views\?task=2254"/);
    assert.match(sent[0][3], /https:\/\/crm\.example\.invalid\/tasks\/views\?task=2254/);
    assert.doesNotMatch(sent[0][2] + sent[0][3], /\/tasks\/edit\//);
  } finally {
    if (previous === undefined) delete process.env.NEXT_PUBLIC_APP_URL;
    else process.env.NEXT_PUBLIC_APP_URL = previous;
  }
});
