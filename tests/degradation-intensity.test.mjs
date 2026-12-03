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
const {defaults,validateSettings,playbackStructureKey,BUILTIN_PRESETS,MODULES}=settingsExports;
const ceilingExports={};
vm.runInNewContext(ts.transpileModule(fs.readFileSync(new URL('../src/audio/output-ceiling.ts',import.meta.url),'utf8'),{
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},
}).outputText,{exports:ceilingExports});
const {OUTPUT_CEILING}=ceilingExports;
const sampleRate=44100;

function processor(kind,settings,{duration=10,start=.025,noise=null}={}){
  const classes=new Map();
  const scope={sampleRate,currentFrame:0,Float32Array,Math,
    AudioWorkletProcessor:class{port={};},
    registerProcessor(name,value){classes.set(name,value);}};
  vm.runInNewContext(workletSource,scope);
  const Processor=classes.get(`backbin-${kind}`);
  const instance=new Processor({processorOptions:{settings:structuredClone(settings),start,offset:0,duration,noise}});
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

test('Ducking and Small room are off in defaults and every factory preset',()=>{
  const base=defaults();
  assert.equal(base.modules.ducking.bypass,true);
  assert.equal(base.modules.room.bypass,true);
  for(const preset of BUILTIN_PRESETS){
    assert.equal(preset.settings.modules.ducking.bypass,true,`${preset.name} leaves Ducking off`);
    assert.equal(preset.settings.modules.room.bypass,true,`${preset.name} bypasses Small room`);
  }
  const legacy=structuredClone(base);
  delete legacy.modules.ducking;
  legacy.modules.surface.params.duck=100;
  legacy.modules.room.bypass=false;
  const updated=validateSettings(legacy);
  assert.equal(updated.modules.ducking.bypass,true);
  assert.equal(updated.modules.room.bypass,true);
  assert.equal(Object.hasOwn(updated.modules.surface.params,'duck'),false);
  const interim=structuredClone(base);
  interim.modules.ducking.params.enabled=1;
  interim.modules.ducking.bypass=false;
  interim.modules.room.bypass=false;
  const updatedInterim=validateSettings(interim);
  assert.equal(updatedInterim.modules.ducking.bypass,true);
  assert.equal(updatedInterim.modules.room.bypass,true);
  assert.equal(MODULES.findIndex(module=>module.id==='intro'),MODULES.findIndex(module=>module.id==='room')+1);
  assert.equal(MODULES.findIndex(module=>module.id==='ducking'),MODULES.findIndex(module=>module.id==='intro')+1);
  assert.equal(MODULES.find(module=>module.id==='surface').controls.some(control=>control.key==='duck'),false);
});

test('Small room supports a 40% mix and five-second decay',()=>{
  const room=MODULES.find(module=>module.id==='room');
  assert.equal(room.controls.find(control=>control.key==='mix').max,40);
  assert.equal(room.controls.find(control=>control.key==='size').max,5);
  const settings=defaults();
  settings.modules.room.params.mix=40;
  settings.modules.room.params.size=5;
  const validated=validateSettings(settings);
  assert.equal(validated.modules.room.params.mix,40);
  assert.equal(validated.modules.room.params.size,5);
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

test('Ducking is off by default and its bypass button controls the original reduction',()=>{
  const input=[new Float32Array(8192).fill(.5),new Float32Array(8192).fill(.5)];
  const settings=defaults();
  settings.age=100;
  Object.assign(settings.modules.surface.params,{dust:40,crackle:0,pop:0,scratch:0,deepScratch:0,sample:0});
  settings.modules.ducking.params.duck=100;
  assert.equal(settings.modules.ducking.bypass,true);
  const off=processor('surface',settings).process(.2,input);
  const enabled=structuredClone(settings);
  enabled.modules.ducking.bypass=false;
  const on=processor('surface',enabled).process(.2,input);
  const offNoise=off[0].map(value=>value-.5),onNoise=on[0].map(value=>value-.5);
  assert.ok(rms(onNoise)<rms(offNoise)*.2,'enabled Ducking should retain the established envelope reduction');
});

test('more intensity raises surface noise and reduces enabled ducking smoothly',()=>{
  const input=[new Float32Array(8192).fill(.5),new Float32Array(8192).fill(.5)];
  const settings=defaults();
  settings.age=100;
  Object.assign(settings.modules.surface.params,{dust:40,crackle:0,pop:0,scratch:0,deepScratch:0,sample:0});
  settings.modules.ducking.bypass=false;
  settings.modules.ducking.params.duck=100;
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

test('maximum Age and intensity keep combined wear intelligible behind the output ceiling',()=>{
  const duration=2,frames=sampleRate*duration,blockSize=1024,ceiling=OUTPUT_CEILING;
  const music=[new Float32Array(frames),new Float32Array(frames)];
  for(let i=0;i<frames;i++){
    const t=i/sampleRate;
    const chord=.16*Math.sin(2*Math.PI*220*t)+.12*Math.sin(2*Math.PI*330*t)
      +.10*Math.sin(2*Math.PI*440*t)+.08*Math.sin(2*Math.PI*550*t);
    music[0][i]=chord;
    music[1][i]=chord*.98+.015*Math.sin(2*Math.PI*440*t);
  }
  const settings=defaults();
  settings.age=100;
  settings.intensity=100;
  settings.modules.intro.bypass=true;
  Object.assign(settings.modules.saturation.params,{drive:100,wear:100});
  Object.assign(settings.modules.motion.params,{wow:100,wowRate:5.9,flutter:100,flutterRate:100,drift:100,warp:100});
  Object.assign(settings.modules.surface.params,{
    dust:100,crackle:100,pop:100,scratch:30,scratchLevel:100,clustering:100,
    deepScratch:1,deepScratchLevel:100,color:100,sample:100,
  });
  settings.modules.ducking.bypass=false;
  settings.modules.ducking.params.duck=100;
  Object.assign(settings.modules.hum.params,{hum:100,rumble:100});
  Object.assign(settings.modules.tape.params,{dropouts:100,hiss:100,dub:100});
  const sampleNoise=Float32Array.from({length:sampleRate},(_,i)=>Math.sin(2*Math.PI*8200*i/sampleRate)*.1);

  const renderChain=(source,noise)=>{
    const effects=['saturation','motion','surface','hum','tape']
      .map(kind=>processor(kind,source,{duration,start:0,noise:kind==='surface'?noise:null}));
    const output=[new Float64Array(frames),new Float64Array(frames)];
    let preCeilingPeak=0;
    for(let offset=0;offset<frames;offset+=blockSize){
      let block=sourceMusicBlock(music,offset,Math.min(blockSize,frames-offset));
      for(const effect of effects)block=effect.process(offset/sampleRate,block,block[0].length);
      for(let ch=0;ch<2;ch++)for(let i=0;i<block[ch].length;i++){
        const sample=block[ch][i];
        preCeilingPeak=Math.max(preCeilingPeak,Math.abs(sample));
        output[ch][offset+i]=Math.max(-ceiling,Math.min(ceiling,sample));
      }
    }
    return {output,preCeilingPeak};
  };

  const noisySettings=structuredClone(settings);
  const musicOnlySettings=structuredClone(settings);
  Object.assign(musicOnlySettings.modules.surface.params,{dust:0,crackle:0,pop:0,scratch:0,deepScratch:0,sample:0});
  Object.assign(musicOnlySettings.modules.hum.params,{hum:0,rumble:0});
  Object.assign(musicOnlySettings.modules.tape.params,{dropouts:0,hiss:0,dub:0});
  const noisy=renderChain(noisySettings,sampleNoise);
  const musicOnly=renderChain(musicOnlySettings,null);
  assert.ok(noisy.preCeilingPeak>ceiling,'combined effects exercise the final ceiling rather than staying artificially quiet');

  for(let ch=0;ch<2;ch++){
    let signalEnergy=0,artifactEnergy=0,peak=0;
    for(let i=0;i<frames;i++){
      signalEnergy+=musicOnly.output[ch][i]**2;
      artifactEnergy+=(noisy.output[ch][i]-musicOnly.output[ch][i])**2;
      peak=Math.max(peak,Math.abs(noisy.output[ch][i]));
    }
    const signalToArtifactDb=10*Math.log10(signalEnergy/artifactEnergy);
    assert.ok(signalToArtifactDb>10,`music remains at least 10 dB above combined artifacts (${signalToArtifactDb.toFixed(1)} dB)`);
    assert.ok(peak<=ceiling,`post-ceiling playback samples stay at or below ${ceiling}`);
  }
});

function sourceMusicBlock(channels,offset,length){
  return [channels[0].slice(offset,offset+length),channels[1].slice(offset,offset+length)];
}
