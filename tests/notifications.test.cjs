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

test('notification popover survives a dialog being removed before the portal can move', () => {
  const compiled = ts.transpileModule(fs.readFileSync('src/components/NotificationViewport.tsx', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const mod = { exports: {} };
  const effects = [];
  const dialog = {};
  const body = {};
  let target = dialog;
  let observerCallback;
  let shows = 0;
  let hides = 0;
  const host = {
    isConnected: false,
    open: false,
    showPopover() {
      assert.equal(this.isConnected, true);
      this.open = true;
      shows++;
    },
    hidePopover() {
      assert.equal(this.isConnected, true);
      this.open = false;
      hides++;
    },
    matches: () => host.open,
  };
  const jsx = (type, props) => ({ type, props });
  const dependencies = {
    react: {
      useState: () => [target, value => { target = value; }],
      useRef: () => ({ current: host }),
      useSyncExternalStore: () => [{ id: 1, type: 'success', message: 'User deleted' }],
      useEffect: effect => effects.push(effect),
    },
    'react-dom': { createPortal: (element, container) => ({ element, container }) },
    'react/jsx-runtime': { jsx, jsxs: jsx },
    '@/lib/notifications': {},
  };
  class Observer {
    constructor(callback) { observerCallback = callback; }
    observe() {}
    disconnect() {}
  }
  const document = { body, querySelectorAll: () => [] };
  new Function('require', 'exports', 'document', 'MutationObserver', compiled)(
    name => dependencies[name], mod.exports, document, Observer,
  );

  assert.equal(mod.exports.default().container, dialog);
  assert.doesNotThrow(() => effects[1]());
  assert.equal(shows, 0);
  effects[0]();
  observerCallback();
  host.isConnected = true;
  effects.length = 0;
  assert.equal(mod.exports.default().container, body);
  const cleanup = effects[1]();
  assert.equal(shows, 1);
  host.isConnected = false;
  assert.doesNotThrow(cleanup);
  assert.equal(hides, 0);
});
