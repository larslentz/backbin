import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function load(path, require = () => { throw Error('Unexpected import'); }, extras = {}) {
  const source = fs.readFileSync(new URL(`../src/audio/${path}.ts`, import.meta.url), 'utf8');
  const {outputText} = ts.transpileModule(source, {
    compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022},
  });
  const exports = {};
  vm.runInNewContext(outputText, {exports, require, Float32Array, Float64Array, WeakSet, structuredClone, Blob, setTimeout, ...extras});
  return exports;
}

const ceiling = load('output-ceiling');
const {OUTPUT_CEILING, clampOutputSample} = ceiling;

function node() {
  return {connections: [], connect(target) { this.connections.push(target); return target; }, disconnect() {}};
}

function parameter() {
  return {value: 0, setTargetAtTime(value) { this.value = value; }};
}

function graphHarness() {
  const nodes = [];
  const makeNode = () => { const result = node(); nodes.push(result); return result; };
  class Module {
    constructor() { this.input = makeNode(); this.output = makeNode(); }
    dispose() {}
  }
  const moduleNames = ['width','saturation','motion','eq','compression','ghost','surface','hum','tape','room','intro'];
  class Worklet {
    constructor(_context,name,options) {
      Object.assign(this,makeNode());
      this.processor=name;this.options=options;
      this.messages=[];this.closed=false;
      this.port={postMessage:message=>this.messages.push(message),close:()=>{this.closed=true;}};
    }
  }
  const engine = load('engine', name => {
    if (name.endsWith('?url')) return {default: 'record-worklets.js'};
    if (name === './settings') return load('settings');
    if (name === './output-ceiling') return ceiling;
    const module = moduleNames.find(id => name === `./modules/${id}`);
    if (module) return {[module==='eq'?'EQ':module[0].toUpperCase()+module.slice(1)]: Module};
    throw Error(`Unexpected engine import: ${name}`);
  },{AudioWorkletNode:Worklet});
  const destination = makeNode();
  const context = {
    currentTime: 1,
    sampleRate: 44100,
    destination,
    audioWorklet: {async addModule() {}},
    createBufferSource() {
      const source = makeNode();
      source.playbackRate = parameter();
      source.start = () => {};
      source.stop = () => {};
      return source;
    },
    createGain() { const gain = makeNode(); gain.gain = parameter(); return gain; },
    createAnalyser: makeNode,
    createDynamicsCompressor() {
      const compressor = makeNode();
      for (const name of ['threshold','knee','ratio','attack','release']) compressor[name] = parameter();
      return compressor;
    },
    createWaveShaper: makeNode,
  };
  return {createGraph: engine.createGraph, context, nodes, destination};
}

test('playback and offline renders route through compression and the same hard ceiling', async()=>{
  for (const offline of [false,true]) {
    const {createGraph,context,destination,nodes} = graphHarness();
    const graph = await createGraph(context,{duration:1},load('settings').defaults(),0,null,offline);
    const ceilingNode = nodes.find(item => item.curve);
    assert.ok(ceilingNode,'the final WaveShaper ceiling is present');
    const compressorNode = nodes.find(item => item.threshold);
    assert.ok(compressorNode,'the final compressor is present');
    const analyserNode = nodes.find(item => item.connections.includes(compressorNode));
    assert.ok(analyserNode,'the rendered signal feeds the final compressor');
    assert.ok(compressorNode.connections.includes(ceilingNode),'the compressor feeds the hard ceiling');
    assert.ok(ceilingNode.connections.includes(destination),'the ceiling is the last node before playback/export output');
    assert.equal(ceilingNode.curve.length,65537);
    assert.ok(Math.abs(ceilingNode.curve[0]+OUTPUT_CEILING)<3e-8);
    assert.ok(Math.abs(ceilingNode.curve.at(-1)-OUTPUT_CEILING)<3e-8);
    assert.ok([...ceilingNode.curve].every(sample=>Math.abs(sample)<=OUTPUT_CEILING));
    if(offline)assert.equal(graph.loudness,null,'offline rendering never applies monitoring compensation');
    else {
      assert.equal(graph.loudness.processor,'backbin-loudness');
      assert.equal(graph.loudness.options.numberOfInputs,2);
      assert.ok(graph.modules.at(-1).output.connections.includes(graph.loudness));
      assert.ok(graph.loudness.connections.includes(graph.wet));
      assert.ok(nodes.some(n=>n.connections.includes(graph.dry)&&n.connections.includes(graph.loudness)),
        'reference is tapped before the Original mute gain');
    }
    graph.dispose();
    if(!offline){
      assert.equal(graph.loudness.messages.at(-1).dispose,true);
      assert.equal(graph.loudness.closed,true);
    }
  }
});

test('WAV and MP3 encoders clamp samples to the shared output ceiling', async()=>{
  const encodedPcm=[];
  const decodedPeaks=[];
  let latestPcm=[[],[]];
  class FakeMp3Encoder {
    constructor() { latestPcm=[[],[]]; }
    encodeBuffer(left,right) {
      latestPcm[0].push(...left);
      latestPcm[1].push(...right);
      encodedPcm.push([...left,...right]);
      return new Uint8Array([1,2,3]);
    }
    flush() { return new Uint8Array([4]); }
  }
  class FakeOfflineAudioContext {
    async decodeAudioData() {
      const channels=latestPcm.map(samples=>Float32Array.from(samples,sample=>sample/32767*1.2));
      const peak=Math.max(...channels.flatMap(channel=>[...channel].map(Math.abs)));
      decodedPeaks.push(peak);
      return {numberOfChannels:2,getChannelData:channel=>channels[channel]};
    }
  }
  const {wav24,mp3} = load('export',name=>{
    if (name === './output-ceiling') return ceiling;
    if (name === '@breezystack/lamejs') return {Mp3Encoder:FakeMp3Encoder};
    throw Error(`Unexpected export import: ${name}`);
  },{OfflineAudioContext:FakeOfflineAudioContext});
  const channels=[new Float32Array([2,-2,.5]),new Float32Array([-3,3,-.75])];
  const buffer={numberOfChannels:2,length:3,sampleRate:44100,getChannelData:channel=>channels[channel]};

  const wav=await wav24(buffer).arrayBuffer();
  const wavView=new DataView(wav);
  const wavSamples=[];
  for(let p=44;p<wav.byteLength;p+=3){
    let sample=wavView.getUint8(p)|(wavView.getUint8(p+1)<<8)|(wavView.getUint8(p+2)<<16);
    if(sample&0x800000)sample-=0x1000000;
    wavSamples.push(sample/8388608);
  }
  assert.ok(Math.max(...wavSamples.map(Math.abs))<=OUTPUT_CEILING+1/8388608);

  const mp3Channels=[new Float32Array([OUTPUT_CEILING,-OUTPUT_CEILING,.5]),new Float32Array([-OUTPUT_CEILING,OUTPUT_CEILING,-.75])];
  const mp3Buffer={...buffer,getChannelData:channel=>mp3Channels[channel]};
  const encoded=await mp3(mp3Buffer,()=>{});
  assert.equal(encoded.type,'audio/mpeg');
  assert.ok(encoded.size>0);
  assert.ok(encodedPcm.flat().every(sample=>Math.abs(sample)<=Math.ceil(OUTPUT_CEILING*32767)));
  assert.ok(decodedPeaks.length>=2,'lossy overshoot is checked and corrected when needed');
  assert.ok(decodedPeaks.at(-1)<=OUTPUT_CEILING,'the final decoded MP3 remains within the output ceiling');
  assert.equal(clampOutputSample(4),OUTPUT_CEILING);
  assert.equal(clampOutputSample(-4),-OUTPUT_CEILING);
});
