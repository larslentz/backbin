import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import {createRequire} from 'node:module';

const exports = {};
vm.runInNewContext(ts.transpileModule(
  fs.readFileSync(new URL('../src/audio/settings.ts', import.meta.url), 'utf8'),
  {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022}},
).outputText, {exports, structuredClone});
const source = fs.readFileSync(new URL('../src/audio/record-worklets.js', import.meta.url), 'utf8');

function setup({rpm = 60 / 1.8, deep = true, repeat = true, pop = false} = {}) {
  const settings = exports.defaults();
  settings.age = 100;
  settings.rpm = rpm;
  settings.modules.intro.bypass = true;
  Object.assign(settings.modules.surface.params, {
    dust: 0, duck: 0, sample: 0, scratch: pop ? 0 : 30,
    crackle: pop ? 100 : 0, scratchLevel: 100,
    deepScratch: +deep, repeatScratch: +repeat,
  });
  let Processor;
  const scope = {sampleRate: 1000, currentFrame: 0, Float32Array, Math,
    AudioWorkletProcessor: class {port = {};},
    registerProcessor(name, value) {if (name === 'backbin-surface') Processor = value;},
  };
  vm.runInNewContext(source, scope);
  const processor = new Processor({processorOptions: {settings, duration: 20}});
  const draws = pop ? [.5, 0, .5, .5, .75, 0] : [.5, 0, 0, .75, 0];
  let calls = 0;
  processor.random = () => draws[calls++] ?? .5;
  const render = count => {
    const samples = new Float32Array(count);
    for (let offset = 0; offset < count; offset += 128) {
      const output = [new Float32Array(Math.min(128, count - offset)), new Float32Array(Math.min(128, count - offset))];
      processor.process([[]], [output]);
      samples.set(output[0], offset);
      scope.currentFrame += output[0].length;
    }
    return samples;
  };
  const update = change => {
    const next = structuredClone(processor.s);
    change(next);
    processor.port.onmessage({data: {settings: next}});
  };
  return {processor, render, update};
}

function onsets(samples) {
  return Array.from(samples.keys()).filter(i => samples[i] !== 0 && (i === 0 || samples[i - 1] === 0));
}

test('deep scratches repeat three times at each selected RPM with the same fading waveform', () => {
  for (const rpm of [33.333333, 45, 78]) {
    const samples = setup({rpm}).render(8000);
    const starts = onsets(samples);
    assert.equal(starts.length, 4);
    for (let n = 0; n < 4; n++) {
      assert.ok(Math.abs(starts[n] - n * 60000 / rpm) <= 1);
      for (let i = 0; i < 75; i++) {
        assert.ok(Math.abs(samples[starts[n] + i] - samples[i] * .65 ** n) < 1e-7);
      }
    }
  }
});

test('Deep Scratch lengthens the mark; repeat is optional and never repeats pops', () => {
  for (const deep of [false, true]) {
    const samples = setup({deep, repeat: false}).render(8000);
    assert.equal(onsets(samples).length, 1);
    assert.equal(samples.filter(x => x !== 0).length, deep ? 75 : 25);
    assert.equal(onsets(setup({deep}).render(8000)).length, 4);
  }
  assert.equal(onsets(setup({pop: true}).render(8000)).length, 1);
});

test('pending repeats follow live RPM changes and clear when disabled or reseeded', () => {
  const live = setup();
  live.render(900);
  live.update(s => {s.rpm = 45;});
  const starts = onsets(live.render(4000));
  assert.ok(Math.abs(starts[0] - 667) <= 1);
  for (const change of [
    s => {s.modules.surface.params.repeatScratch = 0;},
    s => {s.seed++;},
  ]) {
    const run = setup();
    run.render(128);
    run.update(change);
    assert.equal(onsets(run.render(8000)).length, 0);
    assert.equal(run.processor.scratchRepeats.length, 0);
  }
});

test('legacy presets default both new options off and preserve other surface settings', () => {
  const settings = exports.defaults();
  delete settings.modules.surface.params.deepScratch;
  delete settings.modules.surface.params.repeatScratch;
  const restored = exports.validateSettings(settings);
  assert.equal(restored.modules.surface.params.deepScratch, 0);
  assert.equal(restored.modules.surface.params.repeatScratch, 0);
  for (const [key, value] of Object.entries(settings.modules.surface.params)) {
    assert.equal(restored.modules.surface.params[key], value);
  }
});

test('both surface options toggle saved values and are disabled when bypassed', () => {
  const require = createRequire(import.meta.url);
  const source = fs.readFileSync(new URL('../src/pages/workshop.tsx', import.meta.url), 'utf8')
    .replace('function Advanced(', 'export function Advanced(')
    .replaceAll('import.meta.env.BASE_URL', '"/"');
  const module = {exports: {}};
  vm.runInNewContext(ts.transpileModule(source, {
    compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX},
  }).outputText, {exports: module.exports, require(name) {
    if (name === 'react') return {useState: () => [{surface: true}, () => {}], useRef: () => ({current: null})};
    if (name === 'react/jsx-runtime') return require(name);
    if (name === '../audio/settings') return exports;
    return new Proxy({}, {get: () => () => null});
  }});
  const settings = exports.defaults();
  const b = {settings, setParam(id, key, value) {settings.modules[id].params[key] = value;}};
  function find(element, id) {
    if (!element || typeof element !== 'object') return null;
    if (element.props?.['data-testid'] === id) return element;
    for (const child of [Array.isArray(element) ? element : element.props?.children].flat()) {
      const match = find(child, id);
      if (match) return match;
    }
    return null;
  }
  for (const key of ['deepScratch', 'repeatScratch']) {
    const button = () => find(module.exports.Advanced({b}), `button-${key}`);
    assert.equal(button().props['aria-pressed'], false);
    button().props.onClick();
    assert.equal(settings.modules.surface.params[key], 1);
    assert.equal(button().props['aria-pressed'], true);
    button().props.onClick();
    assert.equal(settings.modules.surface.params[key], 0);
    settings.modules.surface.bypass = true;
    assert.equal(button().props.disabled, true);
    settings.modules.surface.bypass = false;
  }
});
