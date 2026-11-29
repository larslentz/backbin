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
const source = fs.readFileSync(new URL('../src/audio/record-worklets.js', import.meta.url), 'utf8');

function setup(clustering, {seed = 1973, frequency = 30, crackle = 0} = {}) {
  const settings = exports.defaults();
  settings.seed = seed;
  settings.modules.intro.bypass = true;
  Object.assign(settings.modules.surface.params, {clustering, scratch: frequency, crackle, dust: 0});
  let Processor;
  const scope = {sampleRate: 1000, currentFrame: 0, Float32Array, Math,
    AudioWorkletProcessor: class {port = {};},
    registerProcessor(name, value) {if (name === 'backbin-surface') Processor = value;},
  };
  vm.runInNewContext(source, scope);
  const processor = new Processor({processorOptions: {settings, duration: 7200}});
  const scratches = [], pops = [];
  const push = processor.clicks.push.bind(processor.clicks);
  processor.clicks.push = click => {
    (click.len === 25 ? scratches : pops).push(processor.frame / scope.sampleRate);
    return push(click);
  };
  const output = [new Float32Array(128), new Float32Array(128)];
  const render = seconds => {
    const end = processor.frame + seconds * scope.sampleRate;
    while (processor.frame < end) {
      scope.currentFrame = processor.frame;
      processor.process([[]], [output]);
    }
  };
  const update = change => {
    const next = structuredClone(processor.s);
    change(next);
    processor.port.onmessage({data: {settings: next}});
  };
  return {processor, scratches, pops, render, update};
}

test('Clustering is a 0–100% control, defaults off, and imports safely', () => {
  const control = exports.MODULES.find(m => m.id === 'surface').controls.find(c => c.key === 'clustering');
  assert.deepEqual({...control}, {key: 'clustering', label: 'Clustering', min: 0, max: 100, step: 1, unit: '%'});
  for (const preset of exports.BUILTIN_PRESETS) assert.equal(preset.settings.modules.surface.params.clustering, 0);
  const settings = exports.defaults();
  delete settings.modules.surface.params.clustering;
  assert.equal(exports.validateSettings(settings).modules.surface.params.clustering, 0);
  for (const [value, expected] of [[-1, 0], [150, 100], [45, 45]]) {
    settings.modules.surface.params.clustering = value;
    assert.equal(exports.validateSettings(settings).modules.surface.params.clustering, expected);
  }
});

test('high clustering creates more short gaps and long rests without raising the average rate', () => {
  const normal = setup(0), grouped = setup(100);
  normal.render(3600);
  grouped.render(3600);
  const gaps = run => run.scratches.slice(1).map((t, i) => t - run.scratches[i]);
  const plainGaps = gaps(normal), clumpGaps = gaps(grouped);
  const fraction = (values, check) => values.filter(check).length / values.length;
  for (const run of [normal, grouped]) {
    assert.ok(run.scratches.length > 1350 && run.scratches.length < 2250, `Expected about 1800/h, got ${run.scratches.length}`);
  }
  assert.ok(fraction(clumpGaps, x => x < .5) > fraction(plainGaps, x => x < .5) * 2);
  assert.ok(fraction(clumpGaps, x => x > 5) > fraction(plainGaps, x => x > 5) * 1.5);
});

test('clustering remains seeded and zero matches legacy worklet settings exactly', () => {
  const first = setup(75), same = setup(75), other = setup(75, {seed: 42});
  const off = setup(0), legacy = setup(undefined);
  for (const run of [first, same, other, off, legacy]) run.render(180);
  assert.deepEqual(first.scratches, same.scratches);
  assert.notDeepEqual(first.scratches, other.scratches);
  assert.deepEqual(off.scratches, legacy.scratches);
  assert.equal(off.processor.state, legacy.processor.state);
});

test('scratch Off blocks clustered arrivals while crackle continues; live disable and seed changes reset the clump', () => {
  const silent = setup(100, {frequency: 0, crackle: 2});
  silent.processor.scratchExcitation = 100;
  silent.render(30);
  assert.equal(silent.scratches.length, 0);
  assert.ok(silent.pops.length > 0);
  for (const change of [
    s => {s.seed++;},
    s => {s.modules.surface.params.clustering = 0;},
    s => {s.modules.surface.params.scratch = 0;},
  ]) {
    const run = setup(100);
    run.processor.scratchExcitation = 100;
    run.update(change);
    // No event can randomly trigger here, so inspect reset without new excitation.
    run.processor.random = () => .999999;
    run.render(.128);
    assert.equal(run.processor.scratchExcitation, 0);
  }
});
