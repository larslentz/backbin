import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const exports={};
vm.runInNewContext(ts.transpileModule(
  fs.readFileSync(new URL('../src/audio/settings.ts',import.meta.url),'utf8'),
  {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}},
).outputText,{exports,structuredClone});
const {MODULES,defaults,validateSettings,BUILTIN_PRESETS}=exports;

test('EQ sliders allow High-pass up to 350 Hz and Low-pass down to 2000 Hz',()=>{
  const controls=MODULES.find(m=>m.id==='eq').controls;
  for(const [key,min,max,step] of [['highpass',40,350,1],['lowpass',2000,16000,100]]){
    const control=controls.find(c=>c.key===key);
    assert.equal(control.min,min);
    assert.equal(control.max,max);
    assert.equal(control.step,step);
    assert.equal(control.unit,'Hz');
  }
});

test('preset validation accepts the extended EQ ranges and bounds out-of-range values',()=>{
  const settings=defaults();
  Object.assign(settings.modules.eq.params,{highpass:350,lowpass:2000});
  const restored=validateSettings(settings).modules.eq.params;
  assert.equal(restored.highpass,350);
  assert.equal(restored.lowpass,2000);
  Object.assign(settings.modules.eq.params,{highpass:500,lowpass:500});
  const clamped=validateSettings(settings).modules.eq.params;
  assert.equal(clamped.highpass,350);
  assert.equal(clamped.lowpass,2000);
  for(const preset of BUILTIN_PRESETS){
    const restored=validateSettings(preset.settings).modules.eq.params;
    assert.equal(restored.highpass,preset.settings.modules.eq.params.highpass);
    assert.equal(restored.lowpass,preset.settings.modules.eq.params.lowpass);
  }
});
