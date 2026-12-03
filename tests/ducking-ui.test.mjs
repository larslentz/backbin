import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function loadAdvanced() {
  const settingsSource = fs.readFileSync(new URL('../src/audio/settings.ts', import.meta.url), 'utf8');
  const settingsModule = {};
  vm.runInNewContext(ts.transpileModule(settingsSource, {
    compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022},
  }).outputText, {exports: settingsModule, structuredClone});

  const source = fs.readFileSync(new URL('../src/pages/workshop.tsx', import.meta.url), 'utf8')
    .replace('function Advanced(', 'export function Advanced(')
    .replaceAll('import.meta.env.BASE_URL', '"/"');
  const {outputText} = ts.transpileModule(source, {
    compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX},
  });
  const exports = {};
  const state = new Map();
  let stateIndex = 0;
  const react = {
    useState(initial) {
      const index = stateIndex++;
      if (!state.has(index)) state.set(index, typeof initial === 'function' ? initial() : initial);
      return [state.get(index), update => {
        const current = state.get(index);
        state.set(index, typeof update === 'function' ? update(current) : update);
      }];
    },
    useRef: () => ({current: null}),
  };
  vm.runInNewContext(outputText, {
    exports,
    __LAST_UPDATED__: '2026-12-03T00:00:00.000Z',
    require(name) {
      if (name === 'react/jsx-runtime') {
        const element = (type, props, key) => ({type, props: {...props, key}});
        return {jsx: element, jsxs: element};
      }
      if (name === 'react') return react;
      if (name === '../audio/settings') return settingsModule;
      return new Proxy({}, {get: () => () => null});
    },
  });
  return {Advanced: exports.Advanced, settingsModule, resetStateIndex: () => { stateIndex = 0; }};
}

function find(element, testId) {
  if (!element || typeof element !== 'object') return null;
  if (element.props?.['data-testid'] === testId || element.props?.testId === testId) return element;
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

test('Ducking uses the same off-by-default power button as Small room', () => {
  const {Advanced, settingsModule, resetStateIndex} = loadAdvanced();
  const bypassCalls = [];
  const b = {
    settings: settingsModule.defaults(),
    noiseName: '',
    setParam() {},
    setEra() {},
    setRpm() {},
    setMono() {},
    toggleBypass: (...args) => bypassCalls.push(args),
    loadNoise() {},
  };
  const render = () => {
    resetStateIndex();
    return Advanced({b});
  };

  let view = render();
  assert.equal(settingsModule.MODULES.find(module => module.id === 'surface').controls.some(control => control.key === 'duck'), false);
  const roomPower = find(view, 'button-bypass-room');
  const duckingPower = find(view, 'button-bypass-ducking');
  assert.ok(roomPower);
  assert.ok(duckingPower);
  assert.equal(duckingPower.props.className, roomPower.props.className);
  assert.equal(duckingPower.props.title, roomPower.props.title);
  assert.equal(duckingPower.props.title, 'Bypassed, click to enable');
  assert.match(textContent(find(view, 'button-expand-ducking')), /Real records don’t lower surface noise under music/);
  duckingPower.props.onClick();
  assert.deepEqual(bypassCalls, [['ducking']]);

  find(view, 'button-expand-ducking').props.onClick();
  view = render();

  assert.ok(find(view, 'slider-ducking-duck'), 'the existing ducking amount slider remains');
  assert.match(textContent(find(view, 'module-ducking')), /Noise ducking lowers added noise during louder passages to keep the mix clear\. It is a creative option, rather than a feature of ordinary record playback\./);
});

test('Normal Speed includes 16⅔ and Record Speed matches the Needle drop module style', () => {
  const {Advanced, settingsModule, resetStateIndex} = loadAdvanced();
  const parameterCalls = [];
  const b = {
    settings: settingsModule.defaults(),
    noiseName: '',
    setParam(id,key,value) { this.settings.modules[id].params[key] = value; parameterCalls.push([id,key,value]); },
    setEra() {},
    setRpm(value) { this.settings.rpm = value; },
    setMono() {},
    toggleBypass(id) { this.settings.modules[id].bypass = !this.settings.modules[id].bypass; },
    loadNoise() {},
  };
  const render = () => { resetStateIndex(); return Advanced({b}); };

  let view = render();
  assert.equal(textContent(find(view, 'label-normal-speed')), 'Normal Speed');
  assert.ok(find(view, 'button-rpm-16'), 'the 16⅔ option precedes 33⅓ in the selector');
  assert.equal(b.settings.modules.recordSpeed.bypass, true);
  const introPower = find(view, 'button-bypass-intro');
  const recordSpeedPower = find(view, 'button-bypass-recordSpeed');
  assert.ok(recordSpeedPower);
  assert.equal(recordSpeedPower.props.className, introPower.props.className);
  assert.equal(recordSpeedPower.props.title, introPower.props.title);

  find(view, 'button-expand-recordSpeed').props.onClick();
  view = render();
  assert.equal(find(view, 'button-record-speed-45').props.disabled, true);
  find(view, 'button-bypass-recordSpeed').props.onClick();
  view = render();
  assert.equal(find(view, 'button-record-speed-45').props.disabled, false);
  find(view, 'button-record-speed-45').props.onClick();
  assert.equal(b.settings.modules.recordSpeed.params.rpm, 45);
  assert.deepEqual(parameterCalls, [['recordSpeed','rpm',45]]);
});
