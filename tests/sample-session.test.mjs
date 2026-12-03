import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import {createRequire} from 'node:module';

function loadEmpty() {
  const require = createRequire(import.meta.url);
  const source = fs.readFileSync(new URL('../src/pages/workshop.tsx', import.meta.url), 'utf8')
    .replace('function Empty(', 'export function Empty(')
    .replaceAll('import.meta.env.BASE_URL', '"/"');
  const {outputText} = ts.transpileModule(source, {
    compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX},
  });
  const exports = {};
  vm.runInNewContext(outputText, {
    exports,
    __LAST_UPDATED__: '2026-12-03T00:00:00.000Z',
    require(name) {
      if (name === 'react/jsx-runtime') {
        const element = (type, props, key) => ({type, props: {...props, key}});
        return {jsx: element, jsxs: element};
      }
      if (name === 'react') return {useState: () => [false, () => {}], useRef: () => ({current: null})};
      return new Proxy({}, {get: () => () => null});
    },
  });
  return exports.Empty;
}

function find(element, testId) {
  if (!element || typeof element !== 'object') return null;
  if (element.props?.['data-testid'] === testId) return element;
  const children = element.props?.children;
  for (const child of (Array.isArray(children) ? children : [children])) {
    const match = find(child, testId);
    if (match) return match;
  }
  return null;
}

function textContent(element) {
  if (typeof element === 'string') return element;
  if (Array.isArray(element)) return element.map(textContent).join('');
  return element?.props?.children ? textContent(element.props.children) : '';
}

test('the first screen offers a sample session beside file upload', () => {
  let loaded = false;
  const Empty = loadEmpty();
  const screen = Empty({b: {busy: '', loadSampleSession() { loaded = true; }}});
  const upload = find(screen, 'button-upload');
  const sample = find(screen, 'button-sample-session');

  assert.ok(upload);
  assert.ok(sample);
  assert.match(textContent(sample), /Try a sample session/);
  sample.props.onClick();
  assert.equal(loaded, true);
});
