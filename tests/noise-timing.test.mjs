import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const workletSource = fs.readFileSync(new URL('../src/audio/record-worklets.js', import.meta.url), 'utf8');
const settingsSource = fs.readFileSync(new URL('../src/audio/settings.ts', import.meta.url), 'utf8');
const exports = {};
vm.runInNewContext(ts.transpileModule(settingsSource, {
  compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022},
}).outputText, {exports, structuredClone});
const {defaults, MODULES} = exports;
const rate = 44100;

function processor(kind, settings, {start = .025, offset = 0, duration = 10} = {}) {
  const classes = new Map();
  const scope = {
    sampleRate: rate, currentFrame: 0, Float32Array, Math,
    AudioWorkletProcessor: class { port = {}; },
    registerProcessor(name, value) { classes.set(name, value); },
  };
  vm.runInNewContext(workletSource, scope);
  const Processor = classes.get(`backbin-${kind}`);
  const instance = new Processor({processorOptions: {settings: structuredClone(settings), start, offset, duration}});
  return {
    process(at, frames = 128, input) {
      scope.currentFrame = Math.round(at * rate);
      const out = [new Float32Array(frames), new Float32Array(frames)];
      instance.process([input ? [input, input] : []], [out]);
      return out[0];
    },
  };
}

const rms = values => Math.sqrt(values.reduce((sum, value) => sum + value * value, 0) / values.length);
function silentSurfaceSettings() {
  const settings = defaults();
  settings.age = 100;
  Object.assign(settings.modules.surface.params, {dust: 0, crackle: 0, pop: 0, scratch: 0, sample: 0, deepScratch: 0, deepScratchLevel: 0});
  return settings;
}

test('configured surface noise and tape hiss exist on the first processor without changing the seed', () => {
  for (const kind of ['surface', 'tape']) {
    const settings = defaults();
    const first = processor(kind, settings);
    const sameSeed = processor(kind, settings);
    const initial = first.process(.1, 4096);
    assert.ok(rms(initial) > 0, `${kind} must produce configured noise immediately`);
    assert.deepEqual(initial, sameSeed.process(.1, 4096), 'locked seed must be reproducible');
  }
});

test('rebuilding playback on an older context does not add extra lead-in hiss', () => {
  const settings = defaults();
  Object.assign(settings.modules.surface.params, {crackle: 0, pop: 0, scratch: 0});
  const first = processor('surface', settings);
  const rebuilt = processor('surface', settings, {start: 10.025});
  for (let block = 0; block < 100; block++) {
    const time = .2 + block * 128 / rate;
    assert.deepEqual(first.process(time), rebuilt.process(time + 10),
      'noise level and seeded sequence must not depend on the context age');
  }
});

test('zero noise settings stay silent after restart instead of gaining a lead-in noise bed', () => {
  const settings = silentSurfaceSettings();
  const rebuilt = processor('surface', settings, {start: 20.025, offset: 4});
  assert.equal(rms(rebuilt.process(20.1, 4096)), 0);
});

test('actual lead-in and lead-out still contain noise, but the track does not gain it', () => {
  const settings = silentSurfaceSettings();
  settings.modules.intro.bypass = false;
  const effect = processor('surface', settings, {start: 2, duration: 1});
  assert.ok(rms(effect.process(.5)) > 0, 'lead-in noise');
  assert.equal(rms(effect.process(2.5)), 0, 'no extra noise during the track');
  assert.ok(rms(effect.process(3.5)) > 0, 'lead-out noise');
  settings.modules.intro.bypass = true;
  const bypassed = processor('surface', settings, {start: 2, duration: 1});
  assert.equal(rms(bypassed.process(.5)), 0, 'bypass disables intro noise');
  assert.equal(rms(bypassed.process(3.5)), 0, 'bypass disables outro noise');
});

test('lead-out control supports five seconds', () => {
  const control = MODULES.find(module => module.id === 'intro').controls.find(item => item.key === 'leadOut');
  assert.equal(control.max, 5);
});

test('needle drop is a loud mechanical transient at the start of the lead-in', () => {
  const settings = silentSurfaceSettings();
  settings.age = 55;
  settings.modules.intro.bypass = false;
  settings.modules.intro.params.leadIn = .75;
  const effect = processor('surface', settings, {start: 10.5, duration: 1});
  const drop = rms(effect.process(9.75, 4096));
  const groove = rms(effect.process(10.3, 4096));
  assert.ok(drop > .05, `needle landing should be clearly audible at the default age, got ${drop}`);
  assert.ok(drop > groove * 1.5, 'the initial contact stands out from the quieter lead-in groove');
  assert.ok(groove > 0, 'the lead-in groove continues underneath before the song');

  const afterDrop = processor('surface', settings, {start: 10.5, duration: 1});
  assert.equal(rms(afterDrop.process(10.7, 1024)), 0, 'the contact does not repeat once the lead-in is over');
  const seek = processor('surface', settings, {start: 10.5, offset: .5, duration: 1});
  assert.equal(rms(seek.process(10.5, 1024)), 0, 'seeking into a track does not trigger another needle drop');
});

test('lead-out groove stays loud through the selected five seconds and stops at its boundary', () => {
  const settings = silentSurfaceSettings();
  settings.age = 55;
  settings.modules.intro.bypass = false;
  settings.modules.intro.params.leadOut = 5;
  const effect = processor('surface', settings, {start: 10, duration: 1});
  const groove = rms(effect.process(15.5, 4096));
  const after = rms(effect.process(16.1, 4096));
  assert.ok(groove > .03, `five-second runout groove should be audible at the default age, got ${groove}`);
  assert.ok(after < .03, `runout texture should stop after the selected tail, got ${after}`);
});

test('surface samples seek using the context timeline, not time since graph creation', () => {
  const settings = silentSurfaceSettings();
  settings.modules.intro.bypass = true;
  settings.modules.surface.params.sample = 100;
  const classes = new Map();
  const scope = {
    sampleRate: 4, currentFrame: 44, Float32Array, Math,
    AudioWorkletProcessor: class {port = {};},
    registerProcessor(name, value) {classes.set(name, value);},
  };
  vm.runInNewContext(workletSource, scope);
  const Processor = classes.get('backbin-surface');
  const effect = new Processor({processorOptions: {settings, start: 10, offset: .5, duration: 10, noise: new Float32Array([0, .1, .2, .3, .4, .5, .6, .7])}});
  const output = [new Float32Array(1), new Float32Array(1)];
  effect.process([[]], [output]);
  assert.ok(Math.abs(output[0][0] - .6 * .3) < 1e-7);
});
