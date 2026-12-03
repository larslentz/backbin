import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const exports = {};
const settingsSource = fs.readFileSync(new URL('../src/audio/settings.ts', import.meta.url), 'utf8');
vm.runInNewContext(ts.transpileModule(settingsSource, {
  compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022},
}).outputText, {exports, structuredClone});
const {defaults, validateSettings, BUILTIN_PRESETS, MODULES} = exports;
const workletSource = fs.readFileSync(new URL('../src/audio/record-worklets.js', import.meta.url), 'utf8');

test('scratch frequency uses a 0–30 events/min range and retains fractional custom values', () => {
  const control = MODULES.find(m => m.id === 'surface').controls.find(c => c.key === 'scratch');
  assert.equal(control.min, 0);
  assert.equal(control.max, 30);
  assert.equal(control.step, .1);
  assert.equal(control.unit, 'events/min');
  const settings = defaults();
  settings.modules.surface.params.scratch = .3;
  assert.equal(validateSettings(settings).modules.surface.params.scratch, .3,
    'existing custom numbers are reinterpreted directly, not multiplied by 60');
  settings.modules.surface.params.scratch = 40;
  assert.equal(validateSettings(settings).modules.surface.params.scratch, 30);
  settings.modules.surface.params.scratch = -1;
  assert.equal(validateSettings(settings).modules.surface.params.scratch, 0);
});

test('factory presets use intentional scratch rates across the reference ranges', () => {
  const expected = {shellac: 24, thrift: 12, warped: 8, jazz: 5, cassette: 3, mint: 0, 'gentle-wear': 1.5, 'heavy-wear': 20};
  for (const preset of BUILTIN_PRESETS) {
    assert.equal(preset.settings.modules.surface.params.scratch, expected[preset.id]);
  }
});

function countEvents(perMinute, crackle = 0, age = 100) {
  const settings = defaults();
  settings.age = age;
  settings.modules.intro.bypass = true;
  Object.assign(settings.modules.surface.params, {scratch: perMinute, crackle, dust: 0});
  let Processor;
  const scope = {
    sampleRate: 1000, currentFrame: 0, Float32Array, Math,
    AudioWorkletProcessor: class {port = {};},
    registerProcessor(name, value) {if (name === 'backbin-surface') Processor = value;},
  };
  vm.runInNewContext(workletSource, scope);
  const instance = new Processor({processorOptions: {settings, start: 0, duration: 1200}});
  const counts = {scratch: 0, crackle: 0};
  const push = instance.clicks.push.bind(instance.clicks);
  instance.clicks.push = event => {
    counts[event.len === 25 ? 'scratch' : 'crackle']++;
    return push(event);
  };
  const output = [new Float32Array(128), new Float32Array(128)];
  for (let frame = 0; frame < 1200 * scope.sampleRate; frame += 128) {
    scope.currentFrame = frame;
    instance.process([[]], [output]);
  }
  return counts;
}

test('30 events/min produces about 600 scratches over 20 minutes, not 30 per second', () => {
  const counts = countEvents(30);
  assert.ok(counts.scratch > 500 && counts.scratch < 700, `Observed ${counts.scratch} scratches`);
  assert.equal(counts.crackle, 0);
});

test('scratch Off produces no scratches while independent crackle still works', () => {
  const counts = countEvents(0, 2);
  assert.equal(counts.scratch, 0);
  assert.ok(counts.crackle > 1000);
});

test('scratch and crackle event selection uses the same per-second rate conversion', () => {
  const counts = countEvents(30, 2);
  assert.ok(counts.scratch > 500 && counts.scratch < 700, `Observed ${counts.scratch} scratches`);
  assert.ok(counts.crackle > 1400 && counts.crackle < 2000, `Observed ${counts.crackle} crackles`);
});
