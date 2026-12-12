const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

function load(file, dependencies) {
  const compiled = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  }).outputText;
  const mod = { exports: {} };
  new Function('require', 'exports', compiled)(name => dependencies[name] || require(name), mod.exports);
  return mod.exports;
}

test('approval is explicit; email confirmation alone and NULL cannot grant access', async () => {
  const { hasUserAccess, getUserAccess } = load('src/lib/userApproval.ts', {
    '@/db/connect': { query: async () => [] },
  });
  for (const isAprooved of [null, undefined, 0, false, '1']) {
    assert.equal(hasUserAccess({ id: 2, isVerified: true, isAprooved }), false);
  }
  for (const isAprooved of [1, true]) {
    assert.equal(hasUserAccess({ id: 2, isVerified: true, isAprooved }), true);
    assert.equal(hasUserAccess({ id: 2, isVerified: 0, isAprooved }), false);
    assert.equal(hasUserAccess({ id: 2, isVerified: null, isAprooved }), true);
  }
  assert.equal(hasUserAccess({ id: 1, isVerified: 0, isAprooved: null }), true);
  assert.equal(await getUserAccess(99), false);
});

test('approval mutation checks administrator identity before touching the database', async () => {
  for (const admin of [null, { id: 2 }]) {
    let queries = 0;
    const { approveUser } = load('src/app/admin/approvals/actions.ts', {
      '@/app/(auth)/actions/login': { getCurrentUser: async () => admin },
      '@/db/connect': { query: async () => { queries++; return []; } },
      'next/cache': { revalidatePath: () => {} },
    });
    assert.ok((await approveUser(3)).error);
    assert.equal(queries, 0);
  }
});

test('administrator can approve only an existing verified pending account', async () => {
  const calls = [];
  let rows = [{ id: 3 }];
  const { approveUser } = load('src/app/admin/approvals/actions.ts', {
    '@/app/(auth)/actions/login': { getCurrentUser: async () => ({ id: 1 }) },
    '@/db/connect': { query: async (sql, params) => { calls.push({ sql, params }); return rows; } },
    'next/cache': { revalidatePath: () => {} },
  });
  for (const id of [1, -1, 1.5, '3', NaN]) assert.ok((await approveUser(id)).error);
  assert.equal(calls.length, 0);
  assert.equal((await approveUser(3)).success, true);
  assert.deepEqual(calls[0].params, { userId: 3 });
  assert.match(calls[0].sql, /isVerified = 1 AND ISNULL\(isAprooved, 0\) = 0/);
  rows = [];
  assert.ok((await approveUser(3)).error);
});

test('existing identity cookie does not grant a CRM session until approved; revocation takes effect', async () => {
  let allowed = false;
  const { getSession, getIdentitySession } = load('src/lib/session.ts', {
    'iron-session': { getIronSession: async () => ({ userId: 2, isLoggedIn: true }) },
    'next/headers': { cookies: async () => ({}) },
    './userApproval': { getUserAccess: async () => allowed },
  });
  assert.equal((await getIdentitySession()).isLoggedIn, true);
  assert.equal((await getSession()).isLoggedIn, false);
  assert.equal((await getSession()).userId, undefined);
  allowed = true;
  assert.equal((await getSession()).isLoggedIn, true);
  allowed = false;
  assert.equal((await getSession()).isLoggedIn, false);
});

test('direct task file action calls fail before any database or filesystem access without approval', async () => {
  const { requireApprovedUser } = load('src/lib/requireApprovedUser.ts', {
    './session': { getSession: async () => ({ isLoggedIn: false }) },
  });
  let queries = 0;
  const actions = load('src/app/tasks/actions/taskDocuments.ts', {
    '@/lib/requireApprovedUser': { requireApprovedUser },
    '@/db/connect': { query: async () => { queries++; throw new Error('Must not execute'); } },
    '@/app/(auth)/actions/login': {},
    'next/cache': {},
    './taskHistory': {},
  });
  for (const action of [() => actions.getTaskDocuments(1), () => actions.uploadTaskDocument(1, new FormData()), () => actions.deleteTaskDocument(1, 1)]) {
    await assert.rejects(action, /Доступ закрыт/);
  }
  assert.equal(queries, 0);
});

test('ordinary registration explicitly saves approval as zero regardless of client fields', async () => {
  const inserts = [];
  const { registerUser } = load('src/app/(auth)/actions/register.ts', {
    '@/db/connect': { query: async (sql) => {
      if (sql.includes('SELECT')) return [];
      inserts.push(sql);
      return [{ id: 99 }];
    } },
    './login': { hashPassword: async () => 'hash' },
    '@/lib/email': { sendVerificationEmail: async () => ({ success: true }) },
    '@/lib/session': {},
  });
  const result = await registerUser('new@example.com', 'password123', 'New User');
  assert.equal(result.success, true);
  assert.match(inserts[0], /isVerified, isAprooved/);
  assert.match(inserts[0], /@email, 0, 0, GETDATE/);
});

test('verified login without approval opens waiting page, approval grants CRM, wrong password grants nothing', async () => {
  const { hasUserAccess } = load('src/lib/userApproval.ts', { '@/db/connect': {} });
  for (const [isAprooved, passwordValid, destination] of [[null, true, '/pending-approval'], [0, true, '/pending-approval'], [1, true, '/tasks/views'], [1, false, undefined]]) {
    let sessions = 0;
    const { loginAction } = load('src/app/(auth)/actions/login.ts', {
      '@/db/connect': { query: async () => [{ id: 2, nicName: 'Test', password: '$2b$hash', isVerified: 1, isAprooved }] },
      'bcrypt': { compare: async () => passwordValid },
      '@/lib/userApproval': { hasUserAccess },
      '@/lib/session': { createSession: async () => { sessions++; } },
    });
    const form = new FormData();
    form.set('login', 'test'); form.set('password', 'password');
    const result = await loginAction(form);
    assert.equal(result.redirectTo, destination);
    assert.equal(sessions, passwordValid ? 1 : 0);
  }
});
