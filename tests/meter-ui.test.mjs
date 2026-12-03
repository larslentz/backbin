import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import {createRequire} from 'node:module';

function loadMeter() {
  const require = createRequire(import.meta.url);
  const source = fs.readFileSync(new URL('../src/pages/workshop.tsx', import.meta.url), 'utf8')
    .replace('function Meter(', 'export function Meter(')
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
      if (name === 'react') return {useState: () => [null, () => {}], useRef: () => ({current: null})};
      return new Proxy({}, {get: () => () => null});
    },
  });
  return exports.Meter;
}

function find(element, predicate) {
  if (!element || typeof element !== 'object') return null;
  if (predicate(element)) return element;
  const children = element.props?.children;
  for (const child of (Array.isArray(children) ? children : [children])) {
    const match = find(child, predicate);
    if (match) return match;
  }
  return null;
}

test('needle strip tracks peak from -48 to 0 dBFS and clamps outside the scale', () => {
  const Meter = loadMeter();
  const getMeter = (peak) => Meter({peak, clipping: false});
  const getNeedle = (peak) => find(getMeter(peak), node => node.props?.className?.includes('transition-[left]'));

  assert.equal(getNeedle(-48).props.style.left, '0%');
  assert.equal(getNeedle(-24).props.style.left, '50%');
  assert.equal(getNeedle(0).props.style.left, '100%');
  assert.equal(getNeedle(-60).props.style.left, '0%');
  assert.equal(getNeedle(3).props.style.left, '100%');
  assert.equal(find(getMeter(-Infinity), node => node.props?.role === 'meter').props['aria-valuetext'], '-inf dBFS');
});

test('needle strip keeps the exact peak readout and clipping state accessible', () => {
  const Meter = loadMeter();
  const element = Meter({peak: -12.4, clipping: true});
  const readout = find(element, node => node.props?.className?.includes('tabular-nums'));
  const clip = find(element, node => node.props?.['data-testid'] === 'status-clip');

  assert.equal(readout.props.children.join(''), '-12.4 dBFS');
  assert.equal(clip.props.children, 'CLIP');
  assert.equal(clip.props['aria-label'], 'Clipping detected');
  assert.match(clip.props.className, /destructive/);
});
