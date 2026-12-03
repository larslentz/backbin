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
const {defaults,validateSettings,playbackStructureKey,BUILTIN_PRESETS}=settingsExports;
const sampleRate=44100;

function processor(kind,settings,{duration=10,start=.025}={}){
  const classes=new Map();
  const scope={sampleRate,currentFrame:0,Float32Array,Math,
    AudioWorkletProcessor:class{port={};},
    registerProcessor(name,value){classes.set(name,value);}};
  vm.runInNewContext(workletSource,scope);
  const Processor=classes.get(`backbin-${kind}`);
  const instance=new Processor({processorOptions:{settings:structuredClone(settings),start,offset:0,duration}});
  return {
    process(at,channels,frames=channels[0].length){
      scope.currentFrame=Math.round(at*sampleRate);
      const output=[new Float32Array(frames),new Float32Array(frames)];
      instance.process([channels],[output]);
      return output;
    },
    update(nextSettings){instance.port.onmessage({data:{settings:structuredClone(nextSettings)}});},
  };
}

function tone(frames,frequency=440,amplitude=.7){
  const left=new Float32Array(frames),right=new Float32Array(frames);
  for(let i=0;i<frames;i++)left[i]=right[i]=Math.sin(2*Math.PI*frequency*i/sampleRate)*amplitude;
  return [left,right];
}

const rms=values=>Math.sqrt(values.reduce((sum,value)=>sum+value*value,0)/values.length);

test('intensity defaults to neutral, is clamped, and old presets remain compatible',()=>{
  const base=defaults();
  assert.equal(base.intensity,0);
  const old={...base};delete old.intensity;
  assert.equal(validateSettings(old).intensity,0);
  assert.equal(validateSettings({...base,intensity:68}).intensity,68);
  assert.equal(validateSettings({...base,intensity:120}).intensity,100);
  assert.equal(validateSettings({...base,intensity:-20}).intensity,0);
  assert.equal(playbackStructureKey({...base,intensity:100}),playbackStructureKey(base),
    'intensity updates live without rebuilding playback');
});

test('gentle and heavy-wear presets apply intensity with their source settings',()=>{
  const byId=Object.fromEntries(BUILTIN_PRESETS.map(preset=>[preset.id,preset]));
  const gentle=byId['gentle-wear'];
  const heavy=byId['heavy-wear'];
  assert.ok(gentle,'Gentle Wear is available as a built-in preset');
  assert.ok(heavy,'Heavy Wear is available as a built-in preset');
  assert.equal(gentle.name,'Gentle Wear');
  assert.equal(heavy.name,'Heavy Wear');
  assert.equal(gentle.settings.intensity,20);
  assert.equal(heavy.settings.intensity,80);
  assert.equal(gentle.settings.modules.surface.params.scratch,1.5);
  assert.equal(heavy.settings.modules.surface.params.scratch,20);
  assert.equal(heavy.settings.modules.saturation.params.wear,55);

  assert.equal(JSON.stringify(validateSettings(gentle.settings)),JSON.stringify(gentle.settings));
  assert.equal(JSON.stringify(validateSettings(heavy.settings)),JSON.stringify(heavy.settings));
  assert.ok(BUILTIN_PRESETS.filter(preset=>!['gentle-wear','heavy-wear'].includes(preset.id))
    .every(preset=>preset.settings.intensity===0),'existing built-in presets retain neutral intensity');

  const legacyCustom={...gentle.settings};delete legacyCustom.intensity;
  assert.equal(validateSettings(legacyCustom).intensity,0,
    'older custom presets without intensity remain loadable');
});

test('neutral intensity produces identical output to older settings without the field',()=>{
  const current=defaults(),legacy={...current};delete legacy.intensity;
  for(const kind of ['saturation','motion','surface','hum','tape']){
    const input=tone(4096);
    assert.deepEqual(
      processor(kind,current).process(.2,input),
      processor(kind,legacy).process(.2,input),
      `${kind} remains unchanged at neutral intensity`,
    );
  }
});

test('more intensity raises surface noise and reduces ducking smoothly',()=>{
  const input=[new Float32Array(8192).fill(.5),new Float32Array(8192).fill(.5)];
  const settings=defaults();
  settings.age=100;
  Object.assign(settings.modules.surface.params,{dust:40,crackle:0,pop:0,scratch:0,deepScratch:0,sample:0,duck:100});
  const low=processor('surface',{...settings,intensity:0}).process(.2,input);
  const high=processor('surface',{...settings,intensity:100}).process(.2,input);
  const lowNoise=low[0].map(value=>value-.5),highNoise=high[0].map(value=>value-.5);
  assert.ok(rms(highNoise)>rms(lowNoise)*8,'less ducking and a 2x noise boost make surface noise substantially louder');
});

test('changing intensity updates an already-running noise processor',()=>{
  const settings=defaults();
  settings.age=100;
  Object.assign(settings.modules.surface.params,{crackle:0,pop:0,scratch:0,deepScratch:0,sample:0});
  const before=processor('surface',settings),live=processor('surface',settings);
  const silent=[new Float32Array(4096),new Float32Array(4096)];
  assert.deepEqual(live.process(.2,silent),before.process(.2,silent));
  live.update({...settings,intensity:100});
  const time=.2+4096/sampleRate;
  const unchanged=before.process(time,silent),updated=live.process(time,silent);
  for(let i=0;i<updated[0].length;i++){
    assert.ok(Math.abs(updated[0][i]-unchanged[0][i]*2)<1e-6);
    assert.ok(Math.abs(updated[1][i]-unchanged[1][i]*2)<1e-6);
  }
});

test('more intensity strengthens saturation and record motion',()=>{
  const settings=defaults();
  settings.age=100;
  Object.assign(settings.modules.saturation.params,{drive:35,wear:25});
  const input=tone(16384,440,.85);
  const dryRms=rms(input[0]);
  const lowSat=processor('saturation',{...settings,intensity:0}).process(.2,input)[0];
  const highSat=processor('saturation',{...settings,intensity:100}).process(.2,input)[0];
  const satDifference=values=>rms(values.map((value,index)=>value-input[0][index]));
  assert.ok(satDifference(highSat)>satDifference(lowSat),'saturation changes more at high intensity');
  assert.ok(dryRms>0);

  Object.assign(settings.modules.motion.params,{wow:65,flutter:50,drift:40,warp:70});
  const lowMotion=processor('motion',{...settings,intensity:0}).process(.2,input)[0];
  const highMotion=processor('motion',{...settings,intensity:100}).process(.2,input)[0];
  const motionDifference=values=>rms(values.map((value,index)=>value-lowMotion[index]));
  assert.ok(motionDifference(highMotion)>0,'high intensity changes the motion-processed signal');
});

test('more intensity raises hum and tape hiss while increasing dropout chance',()=>{
  const input=[new Float32Array(8192),new Float32Array(8192)];
  const settings=defaults();
  settings.age=100;
  Object.assign(settings.modules.hum.params,{hum:24,rumble:0});
  const lowHum=processor('hum',{...settings,intensity:0}).process(.2,input)[0];
  const highHum=processor('hum',{...settings,intensity:100}).process(.2,input)[0];
  assert.ok(Math.abs(rms(highHum)-2*rms(lowHum))<1e-6,'hum is doubled at maximum intensity');

  Object.assign(settings.modules.tape.params,{hiss:40,dropouts:0,dub:0});
  const lowHiss=processor('tape',{...settings,intensity:0}).process(.2,input)[0];
  const highHiss=processor('tape',{...settings,intensity:100}).process(.2,input)[0];
  assert.ok(Math.abs(rms(highHiss)-2*rms(lowHiss))<1e-6,'tape hiss is doubled at maximum intensity');

  Object.assign(settings.modules.tape.params,{hiss:0,dropouts:45,dub:0});
  const dropoutInput=[new Float32Array(sampleRate*8).fill(.8),new Float32Array(sampleRate*8).fill(.8)];
  const countDippedSamples=intensity=>{
    const player=processor('tape',{...settings,intensity},{duration:8});
    let dipped=0;
    for(let block=0;block<dropoutInput[0].length;block+=128){
      const left=dropoutInput[0].slice(block,block+128),right=dropoutInput[1].slice(block,block+128);
      const output=player.process(block/sampleRate,[left,right],left.length)[0];
      for(const value of output)if(value<.4)dipped++;
    }
    return dipped;
  };
  assert.ok(countDippedSamples(100)>countDippedSamples(0),'dropouts occur more often at high intensity');
});
