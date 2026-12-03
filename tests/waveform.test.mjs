import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const source = fs.readFileSync(new URL('../src/audio/waveform.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022},
}).outputText;

function setup(speed=1) {
  const contexts = [], windows = [];
  let disposed = 0;
  let afterDispose = () => {};
  class Buffer {
    constructor(channels, length, sampleRate) {
      this.numberOfChannels = channels;
      this.length = length;
      this.sampleRate = sampleRate;
      this.duration = length / sampleRate;
    }
    getChannelData() {return new Float32Array(this.length).fill(.25);}
  }
  class OfflineContext {
    constructor(channels, length, rate) {
      this.channels = channels;this.length = length;this.sampleRate = rate;
      contexts.push(this);
    }
    createBuffer(channels, length, rate) {
      const buffer = new Buffer(channels, length, rate);
      windows.push(buffer);
      return buffer;
    }
    async startRendering() {return new Buffer(this.channels, this.length, this.sampleRate);}
  }
  const exports = {};
  const sandbox = {
    exports, Float32Array, structuredClone, Math, setTimeout,
    OfflineAudioContext: OfflineContext,
    require: name => {
      if (name === './settings') return {playbackRate: () => speed};
      assert.equal(name, './engine');
      return {createGraph: async (_c, _b, snapshot, _offset, _noise, offline) => {
        assert.equal(offline, true);
        assert.equal(snapshot.modules.intro.bypass, true);
        return {dispose() {disposed++;afterDispose();}};
      }};
    },
  };
  vm.runInNewContext(compiled, sandbox);
  const settings = {modules: {
    intro: {bypass: false, params: {}},
    room: {params: {size: 1.2}},
    ghost: {params: {time: 1.8}},
  }};
  let copies = 0;
  const input = {
    length: 44100 * 300, sampleRate: 44100, duration: 300, numberOfChannels: 2,
    copyFromChannel(destination, channel, offset) {
      assert.ok(channel < 2);
      assert.ok(offset >= 0 && offset + destination.length <= this.length);
      copies++;destination.fill(.25);
    },
    getChannelData() {throw Error('Do not reacquire the whole input channel for waveform rendering.');},
  };
  return {
    renderWaveform: exports.renderWaveform, input, settings, contexts, windows,
    disposed: () => disposed, copies: () => copies,
    setAfterDispose(fn) {afterDispose = fn;},
  };
}

test('five-minute waveform uses bounded windows and retains only peak/RMS data', async () => {
  const s = setup();
  const result = await s.renderWaveform(s.input, s.settings, null, new AbortController().signal);
  assert.equal(s.contexts.length, 50);
  assert.equal(s.disposed(), 50);
  assert.equal(s.copies(), 100);
  assert.ok(s.contexts.every(c => c.length <= 7.2 * 44100 + 1));
  assert.ok(s.windows.every(b => b.length <= 9 * 44100 + 1));
  assert.equal(result.peaks.byteLength, 3600);
  assert.ok(result.peaks.every(x => x === .25));
  assert.equal(result.rms, .25);
  assert.equal(s.settings.modules.intro.bypass, false, 'preview must not mutate user settings');
});

test('accelerated playback waveform windows map samples back to track-time buckets', async () => {
  const s = setup(2);
  const result = await s.renderWaveform(s.input, s.settings, null, new AbortController().signal);
  assert.equal(s.contexts[0].length, 3 * 44100);
  assert.ok(result.peaks.every(x => x === .25));
  assert.equal(result.rms, .25);
});

test('cancelled or replaced waveform stops after its current window', async () => {
  const s = setup(), controller = new AbortController();
  s.setAfterDispose(() => controller.abort());
  await assert.rejects(s.renderWaveform(s.input, s.settings, null, controller.signal), {name: 'AbortError'});
  assert.equal(s.contexts.length, 1);
  assert.equal(s.disposed(), 1);
});

test('an already cancelled waveform allocates no audio contexts', async () => {
  const s = setup(), controller = new AbortController();controller.abort();
  await assert.rejects(s.renderWaveform(s.input, s.settings, null, controller.signal), {name: 'AbortError'});
  assert.equal(s.contexts.length, 0);
});
