const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

test('success closes after 5 seconds; errors persist; close callbacks run once', () => {
  const pending = new Map();
  const compiled = ts.transpileModule(fs.readFileSync('src/lib/notifications.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const mod = { exports: {} };
  let timerId = 0;
  new Function('exports', 'setTimeout', 'clearTimeout', compiled)(mod.exports, (fn, delay) => {
    pending.set(++timerId, { fn, delay });
    return timerId;
  }, id => pending.delete(id));
  const { notify, getNotifications, dismissNotification, subscribeNotifications } = mod.exports;
  let closed = 0;
  let updates = 0;
  const unsubscribe = subscribeNotifications(() => updates++);
  const error = notify('Ошибка', 'error');
  const success = notify('Сохранено', 'success', () => closed++);
  assert.equal(pending.size, 1);
  const timer = [...pending.values()][0];
  assert.equal(timer.delay, 5000);
  assert.equal(getNotifications().length, 2);
  timer.fn();
  assert.deepEqual(getNotifications().map(item => item.id), [error]);
  assert.equal(closed, 1);
  dismissNotification(success);
  assert.equal(closed, 1);
  dismissNotification(error);
  assert.equal(getNotifications().length, 0);
  assert.equal(updates, 4);
  unsubscribe();
});
