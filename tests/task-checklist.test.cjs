const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

test('Enter and the immediate loss of focus submit one checklist item', async () => {
  const source = fs.readFileSync('src/app/tasks/views/components/TaskChecklist.tsx', 'utf8');
  const code = ts.transpileModule(source, {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2017 },
  }).outputText;
  const exports = {};
  const saved = [];
  const transitions = [];
  const formState = [' New item ', null, '', true];
  let stateIndex = 0;
  let completeSave;
  const save = new Promise(resolve => { completeSave = resolve; });
  const jsx = (type, props) => ({ type, props });
  const dependencies = {
    react: {
      useState: initial => {
        const index = stateIndex++;
        return [index < formState.length ? formState[index] : initial, () => {}];
      },
      useRef: initial => ({ current: initial }),
      useTransition: () => [false, operation => transitions.push(operation())],
    },
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' },
    '@/components/ConfirmationProvider': { useConfirmation: () => async () => false },
    '../../actions/taskChecklist': {
      addChecklistItem: (...params) => { saved.push(params); return save; },
    },
  };
  new Function('require', 'exports', code)(name => dependencies[name], exports);

  function findAddInput(node) {
    if (Array.isArray(node)) return node.map(findAddInput).find(Boolean);
    if (node?.type === 'input' && node.props.onBlur) return node;
    return node?.props && findAddInput(node.props.children);
  }

  const input = findAddInput(exports.default({ taskId: 7, currentUserId: 3, checklist: [] }));
  let prevented = false;
  input.props.onKeyDown({ key: 'Enter', nativeEvent: { isComposing: false }, preventDefault: () => { prevented = true; } });
  input.props.onBlur();
  assert.equal(prevented, true);
  assert.deepEqual(saved, [[7, 'New item', 3]]);
  completeSave();
  await Promise.all(transitions);
});
