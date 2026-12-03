import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const workletSource=fs.readFileSync(new URL('../src/audio/record-worklets.js',import.meta.url),'utf8');
const settingsSource=fs.readFileSync(new URL('../src/audio/settings.ts',import.meta.url),'utf8');
const settingsExports={};
vm.runInNewContext(ts.transpileModule(settingsSource,{
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},
}).outputText,{exports:settingsExports,structuredClone});
const {defaults,MODULES,validateSettings}=settingsExports;

function widthOutput(amount){
  const settings=defaults();
  settings.age=100;
  Object.assign(settings.modules.width.params,{width:100,bassMono:40,mono:amount});
  const classes=new Map();
  const scope={sampleRate:44100,currentFrame:0,Float32Array,Math,
    AudioWorkletProcessor:class{port={};},
    registerProcessor(name,value){classes.set(name,value);}};
  vm.runInNewContext(workletSource,scope);
  const Processor=classes.get('backbin-width');
  const processor=new Processor({processorOptions:{settings,start:.025,offset:0,duration:1}});
  const input=[new Float32Array(128).fill(1),new Float32Array(128).fill(-1)];
  const output=[new Float32Array(128),new Float32Array(128)];
  processor.process([input],[output]);
  return [output[0][0],output[1][0]];
}

test('Mono sum is a continuous percentage slider',()=>{
  const control=MODULES.find(module=>module.id==='width').controls.find(item=>item.key==='mono');
  assert.deepEqual({min:control.min,max:control.max,step:control.step,unit:control.unit},{min:0,max:100,step:1,unit:'%'});
});

test('Mono sum progressively reduces stereo side information and reaches a mono sum',()=>{
  const wide=widthOutput(0),half=widthOutput(50);
  assert.ok(Math.abs(wide[0]-.9943)<.001&&Math.abs(wide[1]+.9943)<.001);
  assert.ok(Math.abs(half[0]-wide[0]*.5)<1e-6&&Math.abs(half[1]-wide[1]*.5)<1e-6);
  assert.deepEqual(widthOutput(100),[0,0]);
});

test('existing presets that used the old on/off Mono sum value stay fully summed',()=>{
  const settings=defaults();
  settings.modules.width.params.mono=1;
  assert.equal(validateSettings(settings).modules.width.params.mono,100);
});
