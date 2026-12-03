import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function loadSampleFactory() {
  const source = fs.readFileSync(new URL('../src/audio/sample-session.ts', import.meta.url), 'utf8');
  const {outputText} = ts.transpileModule(source, {
    compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022},
  });
  const exports = {};
  vm.runInNewContext(outputText, {exports, Math});
  return exports.makeSampleSession;
}

function makeContext(sampleRate) {
  return {
    sampleRate,
    createBuffer(channels, length, rate) {
      const data = Array.from({length: channels}, () => new Float32Array(length));
      return {
        length,
        numberOfChannels: channels,
        sampleRate: rate,
        getChannelData(channel) { return data[channel]; },
      };
    },
  };
}

test('sample session has sustained tones with no rhythmic beat', () => {
  const makeSampleSession = loadSampleFactory();
  const sampleRate = 8000;
  const sample = makeSampleSession(makeContext(sampleRate));

  assert.equal(sample.numberOfChannels, 2);
  assert.equal(sample.length / sample.sampleRate, 24);

  const channel = sample.getChannelData(0);
  const levels = [];
  const windowSize = sampleRate / 4;
  for (let start = sampleRate * 1.5; start < sampleRate * 4.5; start += windowSize) {
    let energy = 0;
    for (let i = start; i < start + windowSize; i++) energy += channel[i] ** 2;
    levels.push(Math.sqrt(energy / windowSize));
  }
  assert.ok(Math.min(...levels) > 0.01, 'the chord stays audible throughout each long note');
  assert.ok(Math.max(...levels) / Math.min(...levels) < 1.35, 'the sustained chord has no percussive level pulses');
});
