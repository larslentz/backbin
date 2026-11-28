import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function loadModule(name, globals) {
  const source = fs.readFileSync(new URL(`../src/audio/${name}.ts`, import.meta.url), 'utf8');
  const js = ts.transpileModule(source, {
    compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022},
  }).outputText;
  const exports = {};
  vm.runInNewContext(js, {exports, ...globals});
  return exports;
}

test('file decoding creates no live audio context, worklet, or offline render', async () => {
  const events = [];
  const decoded = {duration:300, numberOfChannels:2, sampleRate:44100};
  class DecodeContext {
    constructor(channels, frames, rate) {
      assert.equal(channels, 1);assert.equal(frames, 1);assert.equal(rate, 44100);
      events.push('decode-context');
    }
    async decodeAudioData(bytes) {assert.equal(bytes.byteLength, 44);events.push('decode');return decoded;}
    startRendering() {assert.fail('Opening a file must not render audio');}
  }
  const {decodeLocalAudio} = loadModule('decode', {
    OfflineAudioContext:DecodeContext,
    AudioContext:class {constructor() {assert.fail('Opening a file must not activate the audio device');}},
    AudioWorkletNode:class {constructor() {assert.fail('Opening a file must not create an effect processor');}},
  });
  assert.equal(await decodeLocalAudio({arrayBuffer:async()=>new ArrayBuffer(44)}), decoded);
  assert.deepEqual(events, ['decode-context', 'decode']);
});

test('interrupted operation recovery contains no audio or file metadata', () => {
  const storage = new Map();
  const {recordOperation, takeRecoveryMessage} = loadModule('recovery', {
    sessionStorage:{
      setItem:(k,v)=>storage.set(k,v), getItem:k=>storage.get(k)??null, removeItem:k=>storage.delete(k),
    },
    document:{wasDiscarded:true},
  });
  recordOperation('waveform');
  assert.match(takeRecoveryMessage(), /Chrome discarded and reopened this tab after rendering the optional processed waveform/);
  assert.equal(takeRecoveryMessage(), '', 'a recovery message is read only once');
  recordOperation('ready');
  assert.deepEqual(JSON.parse([...storage.values()][0]), {stage:'ready', mode:'load-only'});
});

test('blocked browser storage does not prevent loading or recovery', () => {
  const {recordOperation, takeRecoveryMessage} = loadModule('recovery', {
    sessionStorage:{
      setItem(){throw Error('blocked');},getItem(){throw Error('blocked');},removeItem(){throw Error('blocked');},
    },
  });
  assert.doesNotThrow(()=>recordOperation('decoding'));
  assert.equal(takeRecoveryMessage(), '');
});

test('a cancelled waveform completes its marker without replacing a newer operation', () => {
  const storage = new Map();
  const {recordOperation, completeOperation} = loadModule('recovery', {
    sessionStorage:{
      setItem:(k,v)=>storage.set(k,v), getItem:k=>storage.get(k)??null, removeItem:k=>storage.delete(k),
    },
  });
  const phase=()=>JSON.parse([...storage.values()][0]).stage;
  recordOperation('waveform');completeOperation('waveform');
  assert.equal(phase(), 'ready');
  recordOperation('playback');completeOperation('waveform');
  assert.equal(phase(), 'playback');
});
