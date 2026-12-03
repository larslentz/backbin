import workletUrl from './record-worklets.js?url';
import type {Settings} from './settings';
import {Width} from './modules/width';
import {Saturation} from './modules/saturation';
import {Motion} from './modules/motion';
import {EQ} from './modules/eq';
import {Compression} from './modules/compression';
import {Ghost} from './modules/ghost';
import {Surface} from './modules/surface';
import {Hum} from './modules/hum';
import {Tape} from './modules/tape';
import {Room} from './modules/room';
import {Intro} from './modules/intro';
import {clampOutputSample} from './output-ceiling';
import type {DSPModule} from './modules/base';
const initialized=new WeakSet<BaseAudioContext>();
async function initialize(c:BaseAudioContext){
  if(initialized.has(c))return;
  if(!c.audioWorklet)throw Error('AudioWorklet is unavailable. Open Backbin in a current browser over HTTPS.');
  await c.audioWorklet.addModule(workletUrl);initialized.add(c);
}
export interface Graph { modules:DSPModule[]; source:AudioBufferSourceNode; dry:GainNode; wet:GainNode; analyser:AnalyserNode; contentStart:number; endTime:number; dispose:()=>void }
export async function createGraph(c:BaseAudioContext,buffer:AudioBuffer,s:Settings,offset=0,noise:AudioBuffer|null=null,offline=false,timeline:{timelineOffset?:number;trackDuration?:number}={}):Promise<Graph>{
  await initialize(c);
  const intro=s.modules.intro,enabled=!intro.bypass;
  const lead=enabled&&offset===0?intro.params.leadIn:0;
  const tail=enabled?intro.params.leadOut:0;
  const start=c.currentTime+(offline?lead:Math.max(.025,lead));
  const end=start+Math.max(0,buffer.duration-offset),endTime=end+tail;
  const extra={duration:timeline.trackDuration??buffer.duration,offset:offset+(timeline.timelineOffset??0),start};
  const modules:DSPModule[]=[new Width(c,s),new Saturation(c,s,extra),new Motion(c,s,extra),new EQ(c,s),new Compression(c,s),new Ghost(c,s,buffer,offset,start),new Surface(c,s,{...extra,noise:noise?.getChannelData(0)||null}),new Hum(c,s),new Tape(c,s),new Room(c,s),new Intro(c,s)];
  const source=c.createBufferSource();source.buffer=buffer;
  const dry=c.createGain(),wet=c.createGain(),analyser=c.createAnalyser();analyser.fftSize=2048;
  const limiter=c.createDynamicsCompressor();limiter.threshold.value=-1;limiter.knee.value=0;limiter.ratio.value=20;limiter.attack.value=.001;limiter.release.value=.06;
  // Final hard ceiling catches intersample overshoot left by the compressor.
  const ceiling=c.createWaveShaper(),curve=new Float32Array(65537);for(let i=0;i<curve.length;i++)curve[i]=clampOutputSample(i/(curve.length-1)*2-1);
  ceiling.curve=curve;
  const sourceLevel=c.createGain();
  source.connect(sourceLevel);sourceLevel.connect(dry);sourceLevel.connect(modules[0].input);
  modules.forEach((m,i)=>m.output.connect(modules[i+1]?.input||wet));
  dry.connect(analyser);wet.connect(analyser);analyser.connect(limiter).connect(ceiling).connect(c.destination);
  dry.gain.value=0;wet.gain.value=1;
  source.start(start,Math.min(offset,buffer.duration-.001));
  if(enabled&&intro.params.spindown){
    const remaining=buffer.duration-offset,end=start+remaining,spin=Math.min(2,remaining),fade=Math.min(1,remaining);
    source.playbackRate.setValueAtTime(1,end-spin);
    source.playbackRate.exponentialRampToValueAtTime(.08,end);
    sourceLevel.gain.setValueAtTime(1,end-fade);
    sourceLevel.gain.linearRampToValueAtTime(0,end);
    source.stop(end+.01);
  }
  return {modules,source,dry,wet,analyser,contentStart:start,endTime,dispose(){try{source.stop();}catch{}source.disconnect();source.buffer=null;sourceLevel.disconnect();dry.disconnect();wet.disconnect();analyser.disconnect();limiter.disconnect();ceiling.disconnect();modules.forEach(m=>m.dispose());}};
}
export async function render(buffer:AudioBuffer,s:Settings,noise:AudioBuffer|null,onProgress:(p:number)=>void,preview=false){
  const intro=s.modules.intro;
  const lead=!preview&&!intro.bypass?intro.params.leadIn:0,tail=!preview&&!intro.bypass?intro.params.leadOut:0;
  const context=new OfflineAudioContext(2,Math.ceil((buffer.duration+lead+tail+.04)*buffer.sampleRate),buffer.sampleRate);
  const graph=await createGraph(context,buffer,preview?{...s,modules:{...s.modules,intro:{...intro,bypass:true}}}:s,0,noise,true);
  // OfflineAudioContext.suspend provides actual render-position progress, never a fake timer.
  const duration=context.length/context.sampleRate;
  const step=Math.max(.5,duration/40);
  for(let t=step;t<duration;t+=step){void context.suspend(t).then(()=>{onProgress(context.currentTime/duration);return context.resume();});}
  try {const result=await context.startRendering();onProgress(1);return result;}finally{graph.dispose();}
}
const measuredRms = new WeakMap<AudioBuffer,number>();
export function rms(buffer:AudioBuffer){
  const cached=measuredRms.get(buffer);if(cached!==undefined)return cached;
  let sum=0,count=0;for(let ch=0;ch<buffer.numberOfChannels;ch++){const d=buffer.getChannelData(ch);for(let i=0;i<d.length;i+=32){sum+=d[i]*d[i];count++;}}
  const result=Math.sqrt(sum/Math.max(count,1));measuredRms.set(buffer,result);return result;
}
export function makeDemo(c:BaseAudioContext){
  const b=c.createBuffer(2,c.sampleRate*16,c.sampleRate);
  const chords=[[130.81,164.81,196,246.94],[110,130.81,164.81,196],[146.83,174.61,220,261.63],[98,123.47,146.83,174.61]];
  let seed=41;const rand=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return(seed>>>0)/4294967296*2-1;};
  for(let i=0;i<b.length;i++){const t=i/c.sampleRate,chord=chords[Math.floor(t/2)%4],beat=t%.5;
    let v=0;for(const f of chord)v+=(Math.sin(t*f*2*Math.PI)+.24*Math.sin(t*f*4*Math.PI))*.04*(.45+.55*Math.exp(-(t%2)*2));
    v+=.2*Math.sin(2*Math.PI*chord[0]/2*t)*Math.exp(-beat*7);
    v+=.15*Math.sin(2*Math.PI*(48*beat+2*(1-Math.exp(-beat*30))))*Math.exp(-beat*22);
    v+=rand()*.055*Math.exp(-(t%.25)*85);
    const melody=chord[(Math.floor(t*2)+1)%4]*2;v+=.055*Math.sin(2*Math.PI*melody*t)*Math.exp(-beat*5);
    const fade=Math.min(1,t*3,(16-t)*3);b.getChannelData(0)[i]=v*fade;b.getChannelData(1)[i]=(v+.018*Math.sin(t*2*Math.PI*chord[2]))*fade;
  }return b;
}
