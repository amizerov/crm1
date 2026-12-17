const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

function fixture({ signedIn = true, missing = false, userId = 42, deleted = false } = {}) {
  const reads = [];
  const dependencies = {
    '@/db/connect': { query: async () => deleted ? [] : [{ id: 7 }] },
    '@/lib/profileAvatar': { avatarPath: userId => `avatars/user-${userId}.webp` },
    '@/lib/session': { getSession: async () => ({ isLoggedIn: signedIn, userId }) },
    'fs/promises': { readFile: async path => {
      reads.push(path);
      if (missing) throw Object.assign(new Error('Missing'), { code: 'ENOENT' });
      return Buffer.from('webp image bytes');
    } },
  };
  const compiled = ts.transpileModule(fs.readFileSync('src/app/api/profile/avatar/route.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  }).outputText;
  const mod = { exports: {} };
  new Function('require', 'exports', compiled)(name => dependencies[name] || require(name), mod.exports);
  return {
    GET: (suffix = '') => mod.exports.GET(new Request('http://localhost/api/profile/avatar' + suffix)),
    reads,
  };
}

test('avatar endpoint serves the current user file at runtime without caching', async () => {
  const { GET, reads } = fixture();
  const response = await GET();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Content-Type'), 'image/webp');
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.equal(await response.text(), 'webp image bytes');
  assert.match(reads[0], /user-42\.webp$/);
});

test('anonymous users cannot read an avatar', async () => {
  const { GET, reads } = fixture({ signedIn: false });
  assert.equal((await GET()).status, 401);
  assert.equal(reads.length, 0);
});

test('missing avatar returns a non-cacheable 404, allowing a later upload to appear', async () => {
  const { GET } = fixture({ missing: true });
  const response = await GET();
  assert.equal(response.status, 404);
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
});

test('only the administrator can select the avatar of another account', async () => {
  const user = fixture();
  assert.equal((await user.GET('?userId=7')).status, 404);
  assert.deepEqual(user.reads, []);

  const admin = fixture({ userId: 1 });
  assert.equal((await admin.GET('?userId=../7')).status, 404);
  assert.equal((await admin.GET('?userId=7')).status, 200);
  assert.equal(admin.reads.length, 1);
  assert.match(admin.reads[0], /user-7\.webp$/);
  const deleted = fixture({ userId: 1, deleted: true });
  assert.equal((await deleted.GET('?userId=7')).status, 404);
  assert.deepEqual(deleted.reads, []);
});
