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

function setup({rpm = 60 / 1.8, recordRpm = null, deep = true, level = 50, duration = 30, offset = 0, start = 0, clock = 0} = {}) {
  const settings = exports.defaults();
  settings.age = 100;
  settings.rpm = rpm;
  if (recordRpm !== null) {
    settings.modules.recordSpeed.bypass = false;
    settings.modules.recordSpeed.params.rpm = recordRpm;
  }
  settings.modules.intro.bypass = true;
  Object.assign(settings.modules.surface.params, {
    dust: 0, sample: 0, scratch: 0,
    crackle: 0, scratchLevel: 0,
    deepScratch: +deep, deepScratchLevel: level,
  });
  let Processor;
  const scope = {sampleRate: 1000, currentFrame: clock, Float32Array, Math,
    AudioWorkletProcessor: class {port = {};},
    registerProcessor(name, value) {if (name === 'backbin-surface') Processor = value;},
  };
  vm.runInNewContext(source, scope);
  const processor = new Processor({processorOptions: {settings, duration, offset, start, speed: exports.playbackRate(settings)}});
  // Silence the other noise sources and suppress random arrivals.
  processor.random = () => .5;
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

test('Long Deep Scratch is broadband noise without the old pitched resonance', () => {
  const settings = exports.defaults();
  let Processor;
  const sampleRate = 44100;
  vm.runInNewContext(source, {
    sampleRate, currentFrame: 0, Float32Array, Math,
    AudioWorkletProcessor: class {port = {};},
    registerProcessor(name, value) {if (name === 'backbin-surface') Processor = value;},
  });
  const processor = new Processor({processorOptions: {settings}});
  const wave = processor.deepScratchWave;
  const mean = wave.reduce((sum, value) => sum + value, 0) / wave.length;
  const energy = wave.reduce((sum, value) => sum + (value - mean) ** 2, 0);
  let sine = 0, cosine = 0;
  for (let i = 0; i < wave.length; i++) {
    const phase = 2 * Math.PI * 1300 * i / sampleRate;
    sine += (wave[i] - mean) * Math.sin(phase);
    cosine += (wave[i] - mean) * Math.cos(phase);
  }
  const pitchedEnergyRatio = 2 * (sine * sine + cosine * cosine) / (wave.length * energy);
  assert.ok(energy > 0);
  assert.ok(pitchedEnergyRatio < .02, `1.3 kHz tonal energy ratio was ${pitchedEnergyRatio}`);
  assert.equal(wave.length, Math.floor(sampleRate * .075), 'retain the 75 ms damaged groove mark');
});

function onsets(samples) {
  return Array.from(samples.keys()).filter(i => samples[i] !== 0 && (i === 0 || samples[i - 1] === 0));
}

test('deep scratch continues at every RPM through the recording with no fading or three-repeat limit', () => {
  for (const rpm of [33.333333, 45, 78]) {
    const samples = setup({rpm, duration: 20}).render(21000);
    const starts = onsets(samples);
    assert.equal(starts.length, Math.ceil(20 * rpm / 60));
    for (let n = 0; n < starts.length; n++) {
      assert.ok(Math.abs(starts[n] - (n * 60000 / rpm + 2)) <= 2);
      const energy = start => samples.slice(start, start + 74).reduce((sum, x) => sum + x*x, 0);
      assert.ok(Math.abs(energy(starts[n]) / energy(starts[0]) - 1) < .02,
        'the damaged spot keeps its level from turn to turn');
    }
    assert.ok(samples.slice(20000).every(x => x === 0), 'stop at the source end');
  }
});

test('Long Deep Scratch follows the selected Record Speed while Normal Speed remains its source reference', () => {
  const starts = onsets(setup({rpm:33.333333,recordRpm:45,duration:8}).render(4000));
  assert.equal(starts.length,3);
  assert.ok(Math.abs(starts[1]-1333)<=2);
  assert.ok(Math.abs(starts[2]-2667)<=2);
});

test('dedicated deep scratch level scales independently, mutes at zero, and updates live', () => {
  const quiet = setup({level: 25}).render(4000);
  const loud = setup({level: 100}).render(4000);
  assert.ok(loud.some(x => Math.abs(x) > .1));
  for (let i = 0; i < quiet.length; i++) {
    assert.ok(Math.abs(loud[i] - quiet[i] * 4) < 1e-7);
  }
  assert.ok(setup({level: 0}).render(4000).every(x => x === 0));
  assert.ok(setup({deep: false, level: 100}).render(4000).every(x => x === 0));
  const live = setup({level: 100});
  assert.ok(live.render(10).some(x => x !== 0));
  live.update(s => {s.modules.surface.params.deepScratchLevel = 0;});
  assert.ok(live.render(4000).every(x => x === 0));
  live.update(s => {s.modules.surface.params.deepScratchLevel = 100;});
  assert.ok(live.render(4000).some(x => x !== 0));
});

test('deep scratch follows live RPM changes and stops immediately when disabled', () => {
  const live = setup();
  live.render(900);
  live.update(s => {s.rpm = 45;});
  const starts = onsets(live.render(4000));
  assert.ok(Math.abs(starts[0] - 667) <= 1);
  live.update(s => {s.modules.surface.params.deepScratch = 0;});
  assert.ok(live.render(8000).every(x => x === 0));
});

test('seeking, scheduled starts and old context clocks preserve the groove position', () => {
  const full = setup().render(8000);
  const seek = setup({offset: 3.62, clock: 10000, start: 10}).render(2000);
  assert.deepEqual(seek, full.slice(3620, 5620));
  const delayed = setup({start: .2}).render(2200);
  assert.ok(delayed.slice(0, 200).every(x => x === 0));
  assert.deepEqual(delayed.slice(200), full.slice(0, 2000));
});

test('Deep Scratch leaves the regular noise random stream unchanged and still respects Age', () => {
  const enabled = setup(), disabled = setup({deep: false});
  assert.equal(enabled.processor.state, disabled.processor.state);
  enabled.render(4000);
  disabled.render(4000);
  assert.equal(enabled.processor.state, disabled.processor.state);
  const half = setup();
  half.update(s => {s.age = 50;});
  const fullSamples = setup().render(4000), halfSamples = half.render(4000);
  for (let i = 0; i < fullSamples.length; i++) assert.ok(Math.abs(halfSamples[i] - fullSamples[i] * .5) < 1e-7);
});

test('old presets retain Deep Scratch enablement, gain a level, and discard the removed repeat option', () => {
  const settings = exports.defaults();
  settings.modules.surface.params.deepScratch = 1;
  settings.modules.surface.params.repeatScratch = 1;
  delete settings.modules.surface.params.deepScratchLevel;
  const restored = exports.validateSettings(settings);
  assert.equal(restored.modules.surface.params.deepScratch, 1);
  assert.equal(restored.modules.surface.params.deepScratchLevel, 50);
  assert.equal('repeatScratch' in restored.modules.surface.params, false);
  for (const [value, expected] of [[-1, 0], [150, 100], [75, 75]]) {
    settings.modules.surface.params.deepScratchLevel = value;
    assert.equal(exports.validateSettings(settings).modules.surface.params.deepScratchLevel, expected);
  }
  const controls = exports.MODULES.find(m => m.id === 'surface').controls;
  assert.ok(!controls.some(c => c.key === 'repeatScratch'));
  assert.equal(controls.find(c => c.key === 'deepScratchLevel').max, 100);
});

test('Deep Scratch toggle and level work in the UI, and the repeat option is removed', () => {
  const require = createRequire(import.meta.url);
  const source = fs.readFileSync(new URL('../src/pages/workshop.tsx', import.meta.url), 'utf8')
    .replace('function Advanced(', 'export function Advanced(')
    .replaceAll('import.meta.env.BASE_URL', '"/"');
  const module = {exports: {}};
  vm.runInNewContext(ts.transpileModule(source, {
    compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX},
  }).outputText, {exports: module.exports, __LAST_UPDATED__: '2026-12-03T00:00:00.000Z', require(name) {
    if (name === 'react') return {useState: () => [{surface: true}, () => {}], useRef: () => ({current: null})};
    if (name === 'react/jsx-runtime') return require(name);
    if (name === '../audio/settings') return exports;
    return new Proxy({}, {get: () => () => null});
  }});
  const settings = exports.defaults();
  const b = {settings, setParam(id, key, value) {settings.modules[id].params[key] = value;}};
  function find(element, id) {
    if (!element || typeof element !== 'object') return null;
    if (element.props?.['data-testid'] === id || element.props?.testId === id) return element;
    for (const child of [Array.isArray(element) ? element : element.props?.children].flat()) {
      const match = find(child, id);
      if (match) return match;
    }
    return null;
  }
  for (const key of ['deepScratch']) {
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
  const tree = () => module.exports.Advanced({b});
  const level = () => find(tree(), 'slider-surface-deepScratchLevel');
  assert.equal(level().props.value, 50);
  level().props.onChange(80);
  assert.equal(settings.modules.surface.params.deepScratchLevel, 80);
  assert.equal(level().props.value, 80);
  settings.modules.surface.bypass = true;
  assert.equal(level().props.disabled, true);
  assert.equal(find(tree(), 'button-repeatScratch'), null);
});
