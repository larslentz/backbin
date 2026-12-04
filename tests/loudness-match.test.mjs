import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source=fs.readFileSync(new URL('../src/audio/record-worklets.js',import.meta.url),'utf8');
const rate=44100,block=128;
function harness({start=0,end=1000,time=.1}={}){
  let Processor;
  const scope={sampleRate:rate,currentFrame:Math.floor(time*rate),Float32Array,Math,
    AudioWorkletProcessor:class {port={};},
    registerProcessor(name,value){if(name==='backbin-loudness')Processor=value;},
  };
  vm.runInNewContext(source,scope);
  const processor=new Processor({processorOptions:{start,end}});
  function run(dry,wet,seconds=3,{opposite=false}={}){
    let output;
    for(let b=0;b<Math.ceil(seconds*rate/block);b++){
      const reference=[new Float32Array(block),new Float32Array(block)];
      const processed=[new Float32Array(block),new Float32Array(block)];
      for(let i=0;i<block;i++){
        const signal=Math.sin(2*Math.PI*440*(scope.currentFrame+i)/rate);
        reference[0][i]=dry*signal;reference[1][i]=dry*signal*(opposite?-1:1);
        processed[0][i]=wet*signal;processed[1][i]=wet*signal*(opposite?-1:1);
      }
      output=[new Float32Array(block),new Float32Array(block)];
      processor.process([processed,reference],[output]);
      scope.currentFrame+=block;
    }
    return output;
  }
  return {processor,run,scope};
}

test('matches quieter and louder processed audio without a rendered waveform',()=>{
  for(const wet of [.05,.4]){
    const {processor,run}=harness();
    run(.2,wet);
    assert.ok(Math.abs(processor.gain-.2/wet)<.005);
  }
});

test('adapts smoothly when effect levels change during playback',()=>{
  const {processor,run}=harness();
  run(.2,.4);const before=processor.gain;
  run(.2,.1,block/rate);
  assert.ok(processor.gain>before&&processor.gain<before+.02,'no abrupt gain step');
  run(.2,.1,5);
  assert.ok(Math.abs(processor.gain-2)<.005);
});

test('toggle off restores unity and toggle on resumes matching',()=>{
  const {processor,run}=harness();
  run(.2,.4);
  processor.port.onmessage({data:{enabled:false}});
  run(.2,.4);
  assert.ok(Math.abs(processor.gain-1)<.001);
  processor.port.onmessage({data:{enabled:true}});
  run(.2,.4);
  assert.ok(Math.abs(processor.gain-.5)<.001);
});

test('stereo energy matching does not cancel opposite-phase channels',()=>{
  const {processor,run}=harness();
  const output=run(.2,.1,3,{opposite:true});
  assert.ok(Math.abs(processor.gain-2)<.005);
  for(let i=0;i<block;i++)assert.equal(output[0][i],-output[1][i]);
});

test('compensation stays bounded and does not amplify silence or missing wet audio',()=>{
  for(const [dry,wet,expected] of [[.2,.001,4],[.001,.2,.25]]){
    const {processor,run}=harness();
    run(dry,wet);
    assert.ok(Math.abs(processor.gain-expected)<.001);
  }
  const {processor,run}=harness();
  run(0,.2);assert.equal(processor.gain,1,'no music means no normalization');
  run(.2,0);assert.equal(processor.gain,1,'silent processed signal must not trigger maximum boost');
  run(.2,.4);
  const target=processor.target;
  run(0,.2);
  assert.equal(processor.target,target,'keep the last music ratio through silence');
});

test('lead-in and lead-out retain their intended noise without relearning gain',()=>{
  const {processor,run,scope}=harness({start:2,end:10,time:0});
  run(0,.1,1);assert.equal(processor.gain,1);
  scope.currentFrame=3*rate;run(.2,.4);
  const target=processor.target;
  scope.currentFrame=11*rate;run(.1,.4);
  assert.equal(processor.target,target);
  processor.port.onmessage({data:{dispose:true}});
  assert.equal(processor.process([[],[]],[[new Float32Array(block),new Float32Array(block)]]),false);
});

test('monitoring hookup no longer depends on waveform RMS',()=>{
  const hook=fs.readFileSync(new URL('../src/hooks/useBackbin.ts',import.meta.url),'utf8');
  const compare=hook.slice(hook.indexOf('const compare='),hook.indexOf('const start='));
  assert.match(compare,/postMessage\(\{enabled:s\.loudnessMatch\}\)/);
  assert.doesNotMatch(compare,/processed|rms\(/);
});
