import workletUrl from './record-worklets.js?url';
import {playbackRate as getPlaybackRate} from './settings';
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
export interface Graph { modules:DSPModule[]; source:AudioBufferSourceNode; dry:GainNode; wet:GainNode; loudness:AudioWorkletNode|null; analyser:AnalyserNode; contentStart:number; endTime:number; playbackRate:number; dispose:()=>void }
export async function createGraph(c:BaseAudioContext,buffer:AudioBuffer,s:Settings,offset=0,noise:AudioBuffer|null=null,offline=false,timeline:{timelineOffset?:number;trackDuration?:number}={}):Promise<Graph>{
  await initialize(c);
  const intro=s.modules.intro,enabled=!intro.bypass;
  const lead=enabled&&offset===0?intro.params.leadIn:0;
  const tail=enabled?intro.params.leadOut:0;
  const speed=getPlaybackRate(s);
  const start=c.currentTime+(offline?lead:Math.max(.025,lead));
  const end=start+Math.max(0,buffer.duration-offset)/speed,endTime=end+tail;
  const extra={duration:timeline.trackDuration??buffer.duration,offset:offset+(timeline.timelineOffset??0),start,speed};
  const modules:DSPModule[]=[new Width(c,s),new Saturation(c,s,extra),new Motion(c,s,extra),new EQ(c,s),new Compression(c,s),new Ghost(c,s,buffer,offset,start),new Surface(c,s,{...extra,noise:noise?.getChannelData(0)||null}),new Hum(c,s),new Tape(c,s),new Room(c,s),new Intro(c,s)];
  const source=c.createBufferSource();source.buffer=buffer;source.playbackRate.value=speed;
  const dry=c.createGain(),wet=c.createGain(),analyser=c.createAnalyser();analyser.fftSize=2048;
  const limiter=c.createDynamicsCompressor();limiter.threshold.value=-1;limiter.knee.value=0;limiter.ratio.value=20;limiter.attack.value=.001;limiter.release.value=.06;
  // Final hard ceiling catches intersample overshoot left by the compressor.
  const ceiling=c.createWaveShaper(),curve=new Float32Array(65537);for(let i=0;i<curve.length;i++)curve[i]=clampOutputSample(i/(curve.length-1)*2-1);
  ceiling.curve=curve;
  const sourceLevel=c.createGain();
  source.connect(sourceLevel);sourceLevel.connect(dry);sourceLevel.connect(modules[0].input);
  const loudness=offline?null:new AudioWorkletNode(c,'backbin-loudness',{numberOfInputs:2,numberOfOutputs:1,outputChannelCount:[2],processorOptions:{start,end}});
  modules.forEach((m,i)=>m.output.connect(modules[i+1]?.input||loudness||wet));
  if(loudness){sourceLevel.connect(loudness,0,1);loudness.connect(wet);}
  dry.connect(analyser);wet.connect(analyser);analyser.connect(limiter).connect(ceiling).connect(c.destination);
  dry.gain.value=0;wet.gain.value=1;
  source.start(start,Math.min(offset,buffer.duration-.001));
  if(enabled&&intro.params.spindown){
    const remaining=(buffer.duration-offset)/speed,end=start+remaining,spin=Math.min(2,remaining),fade=Math.min(1,remaining);
    source.playbackRate.setValueAtTime(speed,end-spin);
    source.playbackRate.exponentialRampToValueAtTime(speed*.08,end);
    sourceLevel.gain.setValueAtTime(1,end-fade);
    sourceLevel.gain.linearRampToValueAtTime(0,end);
    source.stop(end+.01);
  }
  return {modules,source,dry,wet,loudness,analyser,contentStart:start,endTime,playbackRate:speed,dispose(){try{source.stop();}catch{}source.disconnect();source.buffer=null;sourceLevel.disconnect();dry.disconnect();wet.disconnect();if(loudness){loudness.port.postMessage({dispose:true});loudness.port.close();loudness.disconnect();}analyser.disconnect();limiter.disconnect();ceiling.disconnect();modules.forEach(m=>m.dispose());}};
}
export async function render(buffer:AudioBuffer,s:Settings,noise:AudioBuffer|null,onProgress:(p:number)=>void,preview=false){
  const speed=getPlaybackRate(s);
  const intro=s.modules.intro;
  const lead=!preview&&!intro.bypass?intro.params.leadIn:0,tail=!preview&&!intro.bypass?intro.params.leadOut:0;
  const context=new OfflineAudioContext(2,Math.ceil((buffer.duration/speed+lead+tail+.04)*buffer.sampleRate),buffer.sampleRate);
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
