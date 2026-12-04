import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const exports = {};
vm.runInNewContext(ts.transpileModule(
  fs.readFileSync(new URL('../src/audio/settings.ts', import.meta.url), 'utf8'),
  {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022}},
).outputText, {exports, structuredClone});
const {defaults, validateSettings, MODULES, BUILTIN_PRESETS} = exports;
const source = fs.readFileSync(new URL('../src/audio/record-worklets.js', import.meta.url), 'utf8');

function renderClick(level, {scratch = true, age = 100} = {}) {
  const settings = defaults();
  settings.age = age;
  settings.modules.intro.bypass = true;
  const params = settings.modules.surface.params;
  Object.assign(params, {dust: 0, sample: 0, scratch: scratch ? 30 : 0, crackle: scratch ? 0 : 100});
  if (level === undefined) delete params.scratchLevel;
  else params.scratchLevel = level;
  let Processor;
  const scope = {
    sampleRate: 44100, currentFrame: 44100, Float32Array, Math,
    AudioWorkletProcessor: class {port = {};},
    registerProcessor(name, value) {if (name === 'backbin-surface') Processor = value;},
  };
  vm.runInNewContext(source, scope);
  const instance = new Processor({processorOptions: {settings, start: 0, duration: 10}});
  // Force one actual event, then use values that cannot trigger another event.
  const draws = scratch ? [.5, 0, 0, .75, 0] : [.5, 0, .5, .5, .75, 0];
  let randomCalls = 0;
  instance.random = () => draws[randomCalls++] ?? .5;
  const out = [new Float32Array(128), new Float32Array(128)];
  instance.process([[]], [out]);
  return {samples: out[0], randomCalls, clicks: instance.clicks, instance, settings};
}

test('scratch level has independent UI metadata and defaults for all factory presets', () => {
  const control = MODULES.find(m => m.id === 'surface').controls.find(c => c.key === 'scratchLevel');
  assert.equal(control.label, 'Scratch level');
  assert.equal(control.min, 0);
  assert.equal(control.max, 100);
  assert.equal(control.step, 1);
  assert.equal(control.unit, '%');
  for (const preset of BUILTIN_PRESETS) assert.equal(preset.settings.modules.surface.params.scratchLevel, 25);
});

test('dust noise color is labeled with white-to-pink endpoints in the UI', () => {
  const control = MODULES.find(m => m.id === 'surface').controls.find(c => c.key === 'color');
  assert.equal(control.label, 'Dust noise color');
  const page = fs.readFileSync(new URL('../src/pages/workshop.tsx', import.meta.url), 'utf8');
  assert.match(page, /data-testid="dust-noise-color-labels"[\s\S]*?<span>White<\/span>[\s\S]*?<span>Pink<\/span>/);
});

test('older presets gain the compatible scratch level without changing other surface settings', () => {
  const settings = defaults();
  delete settings.modules.surface.params.scratchLevel;
  const restored = validateSettings(settings);
  assert.equal(restored.modules.surface.params.scratchLevel, 25);
  for (const [key, value] of Object.entries(settings.modules.surface.params)) {
    assert.equal(restored.modules.surface.params[key], value);
  }
  for (const [value, expected] of [[-5, 0], [150, 100], [75, 75]]) {
    settings.modules.surface.params.scratchLevel = value;
    assert.equal(validateSettings(settings).modules.surface.params.scratchLevel, expected);
  }
});

test('scratch level mutes at zero, preserves the default, and boosts fifteenfold at 100%', () => {
  const muted = renderClick(0), normal = renderClick(25), boosted = renderClick(100);
  assert.ok(muted.samples.every(value => value === 0));
  assert.ok(Math.abs(normal.samples[0] - .06) < 1e-7, 'previous .12 peak factor times .5 random amplitude');
  for (let i = 0; i < normal.samples.length; i++) {
    assert.ok(Math.abs(boosted.samples[i] - normal.samples[i] * 15) < 1e-7);
  }
  assert.deepEqual(renderClick(undefined).samples, normal.samples, 'legacy worklet settings retain the old amplitude');
  assert.equal(muted.randomCalls, normal.randomCalls);
  assert.equal(boosted.randomCalls, normal.randomCalls);
  assert.equal(muted.clicks.length, normal.clicks.length, 'muting must not change the event schedule');
});

test('scratch level increases monotonically without changing event timing', () => {
  let previous = 0;
  const baseline = renderClick(25);
  for (const level of [1, 10, 25, 50, 75, 100]) {
    const result = renderClick(level);
    const energy = result.samples.reduce((sum, sample) => sum + sample * sample, 0);
    assert.ok(energy > previous, `level ${level} must be louder`);
    assert.equal(result.randomCalls, baseline.randomCalls);
    assert.equal(result.clicks[0].age, baseline.clicks[0].age);
    assert.equal(result.clicks[0].len, baseline.clicks[0].len);
    previous = energy;
  }
});

test('live scratch level changes amplify and mute scratches already sounding', () => {
  const changed = renderClick(25), reference = renderClick(25);
  function next(result, level) {
    const settings = structuredClone(result.settings);
    settings.modules.surface.params.scratchLevel = level;
    result.instance.port.onmessage({data: {settings}});
    const out = [new Float32Array(128), new Float32Array(128)];
    result.instance.process([[]], [out]);
    return out[0];
  }
  const louder = next(changed, 100), unchanged = next(reference, 25);
  assert.ok(louder.some(value => value !== 0));
  for (let i = 0; i < louder.length; i++) {
    assert.ok(Math.abs(louder[i] - unchanged[i] * 15) < 1e-7);
  }
  assert.ok(next(changed, 0).every(value => value === 0));
});

test('scratch level does not change crackle/pop volume and still respects Age', () => {
  assert.deepEqual(renderClick(0, {scratch: false}).samples, renderClick(100, {scratch: false}).samples);
  const full = renderClick(100).samples, half = renderClick(100, {age: 50}).samples;
  for (let i = 0; i < full.length; i++) assert.ok(Math.abs(half[i] - full[i] * .5) < 1e-7);
});
