const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const bcrypt = require('bcrypt');
const sharp = require('sharp');

// Exercise the real actions and image encoder, with isolated storage and session.
function fixture({ signedIn = true, userId = 42, storedPassword = 'old-password', concurrentChange = false } = {}) {
  const updates = [];
  const files = [];
  const removed = [];
  const lookups = [];
  const dependencies = {
    '@/lib/profileAvatar': { avatarPath: userId => `avatars/user-${userId}.webp` },
    '@/app/(auth)/actions/login': { getCurrentUser: async () => ({ id: 42 }) },
    '@/db/getUsers': { getUserCompanies: async () => [] },
    '@/db/connect': { query: async (sql, params) => {
      if (sql.startsWith('SELECT password')) {
        lookups.push(params.userId);
        return [{ password: storedPassword }];
      }
      if (sql.startsWith('SELECT id, login')) return [{ id: params.userId }];
      updates.push(params);
      return concurrentChange ? [] : [{ id: 42 }];
    } },
    '@/lib/session': { getSession: async () => ({ isLoggedIn: signedIn, userId }) },
    'fs/promises': {
      mkdir: async () => {},
      stat: async () => ({ mtimeMs: 123 }),
      writeFile: async (path, buffer) => { files.push({ path, buffer }); },
      unlink: async path => { removed.push(path); },
    },
  };
  const source = fs.readFileSync('src/app/profile/actions/account.ts', 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText;
  const mod = { exports: {} };
  new Function('require', 'exports', compiled)(name => dependencies[name] || require(name), mod.exports);
  return { actions: mod.exports, updates, files, removed, lookups };
}

function passwordForm(current = 'old-password', next = 'new-password', confirmation = next) {
  const form = new FormData();
  form.set('currentPassword', current);
  form.set('newPassword', next);
  form.set('confirmPassword', confirmation);
  form.set('userId', '999'); // Caller-supplied identity must be ignored.
  return form;
}

test('unauthenticated requests cannot change password or avatar', async () => {
  const { actions, updates, files } = fixture({ signedIn: false });
  assert.equal((await actions.changeProfilePassword(passwordForm())).success, false);
  assert.equal((await actions.uploadProfileAvatar(new FormData())).success, false);
  assert.equal(updates.length + files.length, 0);
});

test('wrong current password, short password and mismatched confirmation leave storage untouched', async () => {
  const { actions, updates } = fixture();
  for (const form of [passwordForm('wrong'), passwordForm('old-password', 'short'), passwordForm('old-password', 'new-password', 'different')]) {
    assert.equal((await actions.changeProfilePassword(form)).success, false);
  }
  assert.equal(updates.length, 0);
});

test('password change supports legacy and bcrypt passwords and uses session identity', async () => {
  for (const storedPassword of ['old-password', await bcrypt.hash('old-password', 4)]) {
    const { actions, updates } = fixture({ storedPassword });
    assert.equal((await actions.changeProfilePassword(passwordForm())).success, true);
    assert.equal(updates[0].userId, 42);
    assert.notEqual(updates[0].password, 'new-password');
    assert.equal(await bcrypt.compare('new-password', updates[0].password), true);
  }
});

test('concurrent password change reports failure instead of claiming success', async () => {
  const { actions } = fixture({ concurrentChange: true });
  assert.equal((await actions.changeProfilePassword(passwordForm())).success, false);
});

test('avatar is decoded, resized and saved as WebP under the session user ID', async () => {
  const { actions, files } = fixture();
  const png = await sharp({ create: { width: 400, height: 200, channels: 3, background: '#ff0000' } }).png().toBuffer();
  const form = new FormData();
  form.set('avatar', new File([png], '../../other-user.png', { type: 'image/png' }));
  form.set('userId', '999');
  const result = await actions.uploadProfileAvatar(form);
  assert.equal(result.success, true);
  assert.equal(result.avatarUrl, '/api/profile/avatar?v=42-123');
  assert.match(files[0].path, /user-42\.webp$/);
  const metadata = await sharp(files[0].buffer).metadata();
  assert.equal(metadata.format, 'webp');
  assert.equal(metadata.width, 256);
  assert.equal(metadata.height, 256);
});

test('invalid images, SVG and oversized files cannot be stored as avatars', async () => {
  const { actions, files } = fixture();
  for (const contents of ['not an image', '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>', Buffer.alloc(2 * 1024 * 1024 + 1)]) {
    const form = new FormData();
    form.set('avatar', new File([contents], 'avatar.png', { type: 'image/png' }));
    assert.equal((await actions.uploadProfileAvatar(form)).success, false);
  }
  assert.equal(files.length, 0);
});

test('avatar removal is restricted to the signed-in user', async () => {
  const anonymous = fixture({ signedIn: false });
  assert.equal((await anonymous.actions.removeProfileAvatar()).success, false);
  assert.equal(anonymous.removed.length, 0);
  const signedIn = fixture();
  assert.equal((await signedIn.actions.removeProfileAvatar()).success, true);
  assert.match(signedIn.removed[0], /user-42\.webp$/);
});

test('only an administrator can edit another avatar or reset their password', async () => {
  const user = fixture();
  assert.equal(await user.actions.getAdminProfileDialogData(7), null);
  assert.equal((await user.actions.changeAdminProfilePassword(7, passwordForm())).success, false);
  assert.equal((await user.actions.removeAdminProfileAvatar(7)).success, false);
  assert.equal((await user.actions.uploadAdminProfileAvatar(7, new FormData())).success, false);
  assert.equal(user.updates.length + user.files.length + user.removed.length + user.lookups.length, 0);

  const admin = fixture({ userId: 1 });
  assert.equal((await admin.actions.changeAdminProfilePassword(7, passwordForm('wrong'))).success, false);
  assert.equal(admin.updates.length, 0);
  assert.equal((await admin.actions.changeAdminProfilePassword(7, passwordForm())).success, true);
  assert.deepEqual(admin.lookups, [1, 1]);
  assert.equal(admin.updates[0].userId, 7);
  assert.equal(admin.updates[0].actorId, 1);
  assert.equal(await bcrypt.compare('new-password', admin.updates[0].password), true);
  assert.equal((await admin.actions.removeAdminProfileAvatar(7)).success, true);
  assert.match(admin.removed[0], /user-7\.webp$/);
});
