import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import {createRequire} from 'node:module';

function load(name, require = () => { throw Error('Unexpected import'); }) {
  const source = fs.readFileSync(new URL(`../src/audio/${name}.ts`, import.meta.url), 'utf8');
  const {outputText} = ts.transpileModule(source, {
    compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022},
  });
  const exports = {};
  vm.runInNewContext(outputText, {exports, require, Float32Array, WeakSet, WeakMap, structuredClone});
  return exports;
}

const {defaults, playbackStructureKey, validateSettings, BUILTIN_PRESETS} = load('settings');

function param() {
  return {
    value: 0, events: [],
    setValueAtTime(value, time) { this.events.push(['set', value, time]); },
    exponentialRampToValueAtTime(value, time) { this.events.push(['exponential', value, time]); },
    linearRampToValueAtTime(value, time) { this.events.push(['linear', value, time]); },
  };
}

function node() {
  return {connect(target) { return target; }, disconnect() {}};
}

function setup() {
  const gains = [];
  const source = {...node(), playbackRate: param(), starts: [], stops: [],
    start(...args) { this.starts.push(args); }, stop(time) { this.stops.push(time); }};
  class Module {
    constructor() { this.input = node(); this.output = node(); }
    dispose() {}
  }
  const {createGraph} = load('engine', (name) => {
    if (name.endsWith('?url')) return {default: 'worklet.js'};
    if (name === './output-ceiling') return {clampOutputSample: value => Math.max(-.997,Math.min(.997,value))};
    return new Proxy({}, {get: () => Module});
  });
  const context = {
    currentTime: 10, destination: node(), audioWorklet: {async addModule() {}},
    createBufferSource: () => source,
    createGain() { const gain = {...node(), gain: param()}; gains.push(gain); return gain; },
    createAnalyser: () => node(),
    createWaveShaper: () => node(),
    createDynamicsCompressor: () => ({...node(), threshold: param(), knee: param(), ratio: param(), attack: param(), release: param()}),
  };
  return {createGraph, context, source, gains};
}

test('spindown schedules pitch slowdown and fade in playback and export', async () => {
  for (const offline of [false, true]) {
    const {createGraph, context, source, gains} = setup();
    const settings = defaults();
    settings.modules.intro.bypass = false;
    settings.modules.intro.params.spindown = 1;
    settings.modules.intro.params.leadIn = 1.5;
    settings.modules.intro.params.leadOut = .75;
    const graph = await createGraph(context, {duration: 12}, settings, 0, null, offline);
    const start = 11.5;
    const end = start + 12;
    assert.equal(source.starts[0][0], start);
    assert.equal(graph.contentStart, start);
    assert.equal(graph.endTime, end + .75, 'keep playback alive through the lead-out groove');
    assert.deepEqual(source.playbackRate.events, [['set', 1, end - 2], ['exponential', .08, end]]);
    assert.deepEqual(gains[2].gain.events, [['set', 1, end - 1], ['linear', 0, end]]);
    assert.deepEqual(source.stops, [end + .01]);
  }
});

test('disabled and bypassed spindown do not schedule a slowdown or fade', async () => {
  for (const bypass of [false, true]) {
    const {createGraph, context, source, gains} = setup();
    const settings = defaults();
    settings.modules.intro.params.spindown = bypass ? 1 : 0;
    settings.modules.intro.bypass = bypass;
    await createGraph(context, {duration: 12}, settings);
    assert.deepEqual(source.playbackRate.events, []);
    assert.deepEqual(gains[2].gain.events, []);
    assert.deepEqual(source.stops, []);
  }
});

test('seeking into the last two seconds or using a short clip still schedules spindown', async () => {
  for (const [duration, offset] of [[12, 11], [1, 0], [2, 0]]) {
    const {createGraph, context, source, gains} = setup();
    const settings = defaults();
    settings.modules.intro.bypass = false;
    settings.modules.intro.params.spindown = 1;
    await createGraph(context, {duration}, settings, offset);
    const start = 10.025, end = start + (duration - offset);
    assert.ok(Math.abs(source.playbackRate.events[0][2] - start) < 1e-9);
    assert.ok(Math.abs(source.playbackRate.events[1][2] - end) < 1e-9);
    assert.ok(Math.abs(gains[2].gain.events[1][2] - end) < 1e-9);
  }
});

test('Needle drop and lead-out are off in defaults and factory presets', () => {
  assert.equal(defaults().modules.intro.bypass, true);
  for (const preset of BUILTIN_PRESETS) {
    assert.equal(preset.settings.modules.intro.bypass, true, `${preset.name} starts with the module off`);
  }
});

test('spindown and bypass changes invalidate playback scheduling without changing saved preset values', () => {
  const settings = defaults();
  settings.modules.intro.bypass = false;
  const original = playbackStructureKey(settings);
  settings.modules.intro.params.spindown = 1;
  const enabled = playbackStructureKey(settings);
  assert.notEqual(enabled, original);
  assert.equal(validateSettings(settings).modules.intro.params.spindown, 1);
  settings.modules.intro.bypass = true;
  assert.notEqual(playbackStructureKey(settings), enabled);
  settings.modules.intro.bypass = false;
  settings.modules.intro.params.spindown = 0;
  assert.equal(playbackStructureKey(settings), original);
  settings.modules.intro.params.leadIn = 1;
  assert.notEqual(playbackStructureKey(settings), original, 'lead-in changes reschedule playback');
  settings.modules.intro.params.leadIn = 0;
  settings.modules.intro.params.leadOut = 1;
  assert.notEqual(playbackStructureKey(settings), original, 'lead-out changes keep the tail alive');
  settings.modules.intro.params.leadOut = 0;
  settings.modules.surface.params.dust = 45;
  assert.equal(playbackStructureKey(settings), original, 'ordinary effects should update without restarting');
});

test('spindown button toggles saved values both ways and is disabled when bypassed', () => {
  const require = createRequire(import.meta.url);
  const source = fs.readFileSync(new URL('../src/pages/workshop.tsx', import.meta.url), 'utf8')
    .replace('function Advanced(', 'export function Advanced(')
    .replaceAll('import.meta.env.BASE_URL', '"/"');
  const {outputText} = ts.transpileModule(source, {
    compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX},
  });
  const exports = {};
  vm.runInNewContext(outputText, {exports, __LAST_UPDATED__: '2026-12-03T00:00:00.000Z', require(name) {
    if (name === 'react') return {
      useState: () => [{intro: true}, () => {}],
      useRef: () => ({current: null}),
    };
    if (name === 'react/jsx-runtime') return require(name);
    if (name === '../audio/settings') return load('settings');
    return new Proxy({}, {get: () => () => null});
  }});
  const settings = defaults();
  settings.modules.intro.bypass = false;
  const b = {settings, setParam(id, key, value) { settings.modules[id].params[key] = value; }};
  function findButton(element) {
    if (!element || typeof element !== 'object') return null;
    if (element.props?.['data-testid'] === 'button-spindown') return element;
    const children = Array.isArray(element) ? element : element.props?.children;
    for (const child of [children].flat()) {
      const match = findButton(child);
      if (match) return match;
    }
    return null;
  }
  const button = () => findButton(exports.Advanced({b}));
  assert.equal(button().props['aria-pressed'], false);
  assert.equal(button().props.children.join(''), 'Spindown: Off');
  button().props.onClick();
  assert.equal(settings.modules.intro.params.spindown, 1);
  assert.equal(button().props['aria-pressed'], true);
  assert.equal(button().props.children.join(''), 'Spindown: On');
  button().props.onClick();
  assert.equal(settings.modules.intro.params.spindown, 0);
  settings.modules.intro.bypass = true;
  assert.equal(button().props.disabled, true);
});
