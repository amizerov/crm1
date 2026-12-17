const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

function load(file, dependencies) {
  const compiled = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  }).outputText;
  const mod = { exports: {} };
  const defaults = { '@/lib/profileAvatar': { avatarPath: userId => `avatars/user-${userId}.webp` } };
  new Function('require', 'exports', compiled)(name => dependencies[name] || defaults[name] || (name === './deletionImpact' ? load('src/app/admin/users/deletionImpact.ts', {}) : require(name)), mod.exports);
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
    const { setUserAccess } = load('src/app/admin/users/actions.ts', {
      '@/app/(auth)/actions/login': { getCurrentUser: async () => admin },
      '@/db/connect': { query: async () => { queries++; return []; } },
      'next/cache': { revalidatePath: () => {} },
    });
    for (const active of [true, false]) assert.ok((await setUserAccess(3, active)).error);
    assert.equal(queries, 0);
  }
});

test('only the administrator creates users, with hashed passwords and explicit access flags', async () => {
  let actorId = 2;
  let status = 'created';
  const hashes = [];
  const inserts = [];
  const { createAdminUser } = load('src/app/admin/users/actions.ts', {
    '@/app/(auth)/actions/login': {
      getCurrentUser: async () => ({ id: actorId }),
      hashPassword: async value => { hashes.push(value); return 'only-a-hash'; },
    },
    '@/db/connect': { query: async (sql, params) => {
      assert.match(sql, /WITH \(UPDLOCK, HOLDLOCK\)[\s\S]*INSERT INTO dbo\.\[Users\]/);
      inserts.push(params);
      return [{ status, id: status === 'created' ? 8 : null }];
    } },
    'next/cache': { revalidatePath: () => {} },
  });
  const form = new FormData();
  for (const [field, value] of Object.entries({
    login: ' new-user ', nicName: ' New ', fullName: '', email: ' new@example.com ', password: 'passphrase',
  })) form.set(field, value);

  assert.ok((await createAdminUser(form)).error);
  actorId = 1;
  form.set('active', 'on');
  assert.ok((await createAdminUser(form)).error);
  assert.equal(hashes.length, 0);
  assert.equal(inserts.length, 0);

  form.set('verified', 'on');
  assert.equal((await createAdminUser(form)).success, true);
  assert.deepEqual(inserts[0], {
    login: 'new-user', nicName: 'New', fullName: null, email: 'new@example.com',
    passwordHash: 'only-a-hash', active: true, verified: true,
  });
  form.delete('active');
  form.delete('verified');
  assert.equal((await createAdminUser(form)).success, true);
  assert.equal(inserts[1].active, false);
  assert.equal(inserts[1].verified, false);
  status = 'email';
  assert.match((await createAdminUser(form)).error, /почта уже используется/);
});

test('manual email confirmation checks admin rights and the current address, and revokes pending tokens', async () => {
  let actorId = 2;
  let updated = true;
  let calls = 0;
  const { verifyAdminUserEmail } = load('src/app/admin/users/actions.ts', {
    '@/app/(auth)/actions/login': { getCurrentUser: async () => ({ id: actorId }) },
    '@/db/connect': { query: async (sql, params) => {
      calls++;
      assert.deepEqual(params, { userId: 7, email: 'pending@example.com' });
      assert.match(sql, /SET isVerified = 1[\s\S]*email COLLATE Latin1_General_100_BIN2 = @email/);
      assert.match(sql, /DELETE FROM dbo\.VerificationToken WHERE userId = @userId/);
      assert.doesNotMatch(sql, /isAprooved/);
      return updated ? [{ id: 7 }] : [];
    } },
    'next/cache': { revalidatePath: () => {} },
  });
  assert.ok((await verifyAdminUserEmail(7, 'pending@example.com')).error);
  actorId = 1;
  assert.ok((await verifyAdminUserEmail(7, '')).error);
  assert.equal(calls, 0);
  assert.equal((await verifyAdminUserEmail(7, 'pending@example.com')).success, true);
  updated = false;
  assert.ok((await verifyAdminUserEmail(7, 'pending@example.com')).error);
});

test('administrator profile editor validates permissions and updates only the selected account fields', async () => {
  let admin = { id: 2 };
  const calls = [];
  const { updateAdminUserProfile } = load('src/app/admin/users/actions.ts', {
    '@/app/(auth)/actions/login': { getCurrentUser: async () => admin },
    '@/db/connect': { query: async (sql, params) => { calls.push({ sql, params }); return [{ id: 7 }]; } },
    'next/cache': { revalidatePath: () => {} },
  });
  const form = new FormData();
  form.set('nicName', ' Nick ');
  form.set('fullName', ' Name ');
  form.set('phone', ' ');
  form.set('userId', '999');
  form.set('email', ' contact@example.com ');
  form.set('login', 'ignored-login');

  assert.equal((await updateAdminUserProfile(7, form)).success, false);
  admin = { id: 1 };
  assert.equal((await updateAdminUserProfile(0, form)).success, false);
  assert.equal((await updateAdminUserProfile(7, new FormData())).success, false);
  assert.deepEqual(calls, []);
  assert.equal((await updateAdminUserProfile(7, form)).success, true);
  assert.deepEqual(calls[0].params, { userId: 7, nicName: 'Nick', fullName: 'Name', phone: null, email: 'contact@example.com' });
  assert.match(calls[0].sql, /isVerified = CASE[\s\S]*THEN 0 ELSE u\.isVerified END/);
  assert.match(calls[0].sql, /WHERE emailChanged = 1[\s\S]*DELETE FROM dbo\.VerificationToken/);
  assert.doesNotMatch(calls[0].sql, /\blogin\b|password|isAprooved/);
  form.set('email', 'invalid');
  assert.equal((await updateAdminUserProfile(7, form)).success, false);
  assert.equal(calls.length, 1);
});

test('only the administrator or account owner sends verification to the stored email', async () => {
  let actorId = 4;
  const issued = [];
  const sent = [];
  const { resendVerificationEmail } = load('src/app/profile/actions/resendVerification.ts', {
    '@/lib/requireApprovedUser': { requireApprovedUser: async () => actorId },
    '@/db/connect': { query: async (sql, params) => {
      issued.push(params);
      assert.match(sql, /WITH \(UPDLOCK, HOLDLOCK\)/);
      return [{ email: 'stored@example.com', isVerified: false }];
    } },
    '@/lib/email': { sendVerificationEmail: async (email, token) => { sent.push({ email, token }); return { success: true }; } },
  });
  assert.ok((await resendVerificationEmail(7)).error);
  assert.deepEqual(sent, []);
  assert.deepEqual(issued, []);
  actorId = 1;
  assert.equal((await resendVerificationEmail(7, 'different@example.com')).success, true);
  assert.equal(issued[0].userId, 7);
  assert.deepEqual(sent, [{ email: 'stored@example.com', token: issued[0].token }]);
});

test('administrator must review current impacts before soft deletion', async () => {
  let admin = { id: 2 };
  let signature = 'A'.repeat(64);
  const calls = [];
  const { getAdminUserDeletionImpact, deleteAdminUser } = load('src/app/admin/users/actions.ts', {
    '@/app/(auth)/actions/login': { getCurrentUser: async () => admin },
    '@/db/connect': { query: async (sql, params) => {
      assert.match(sql, /IF @expectedSignature = @signature[\s\S]*UPDATE dbo\.\[Users\] SET IsDeleted = 1/);
      assert.match(sql, /Project_Employee/);
      assert.doesNotMatch(sql, /DELETE FROM/);
      calls.push(params);
      return [{ found: true, signature, companies: '[{"id":2,"name":"Company"}]', projects: '[]',
        deleted: params.expectedSignature === signature }];
    } },
    'next/cache': { revalidatePath: path => calls.push(path) },
  });
  assert.ok((await getAdminUserDeletionImpact(7)).error);
  admin = { id: 1 };
  assert.ok((await getAdminUserDeletionImpact(1)).error);
  assert.ok((await deleteAdminUser(7)).error);
  assert.deepEqual(calls, []);

  const result = await getAdminUserDeletionImpact(7);
  assert.deepEqual(result.impact.companies, [{ id: 2, name: 'Company' }]);
  assert.deepEqual(calls[0], { userId: 7, expectedSignature: null });
  signature = 'B'.repeat(64);
  assert.equal((await deleteAdminUser(7, result.impact.signature)).impact.signature, signature);
  assert.equal(calls.length, 2);
  assert.equal((await deleteAdminUser(7, signature)).success, true);
  assert.deepEqual(calls.slice(3), ['/admin/users', '/admin/users/7']);
});

test('administrator can change access with guarded activation and revocation', async () => {
  const calls = [];
  let rows = [{ id: 3 }];
  const invalidated = [];
  const { setUserAccess } = load('src/app/admin/users/actions.ts', {
    '@/app/(auth)/actions/login': { getCurrentUser: async () => ({ id: 1 }) },
    '@/db/connect': { query: async (sql, params) => { calls.push({ sql, params }); return rows; } },
    'next/cache': { revalidatePath: path => invalidated.push(path) },
  });
  for (const id of [1, -1, 1.5, '3', NaN, 2147483648]) {
    for (const active of [true, false]) assert.ok((await setUserAccess(id, active)).error);
  }
  assert.ok((await setUserAccess(3, 'false')).error);
  assert.equal(calls.length, 0);
  assert.equal((await setUserAccess(3, true)).success, true);
  assert.equal((await setUserAccess(3, false)).success, true);
  assert.deepEqual(calls.map(call => call.params), [{ userId: 3, active: true }, { userId: 3, active: false }]);
  assert.match(calls[0].sql, /ISNULL\(isAprooved, 0\) <> @active/);
  assert.match(calls[0].sql, /@active = 0 OR isVerified = 1 OR isVerified IS NULL/);
  assert.deepEqual(invalidated, ['/admin/users', '/admin/users']);
  rows = [];
  assert.ok((await setUserAccess(3, true)).error);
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
    '../taskDocumentUpload': {},
    '../taskDocumentLimits': {},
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
      if (sql.trimStart().startsWith('SELECT')) return [];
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

test('ordinary email verification keeps administrator approval separate and excludes deleted accounts', async () => {
  let status = 'verified';
  const { verifyEmail } = load('src/app/(auth)/actions/verify.ts', {
    '@/db/connect': { query: async (sql, params) => {
      assert.match(sql, /WHERE id = @userId AND IsDeleted = 0/);
      assert.match(sql, /UPDATE dbo\.\[Users\] SET isVerified = 1/);
      assert.doesNotMatch(sql, /isAprooved/);
      assert.deepEqual(params, { token: 'test-token' });
      return [{ status }];
    } },
  });
  assert.equal((await verifyEmail('test-token')).success, true);
  status = 'invalid';
  assert.ok((await verifyEmail('test-token')).error);
});
