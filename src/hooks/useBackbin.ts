import {useCallback,useEffect,useRef,useState} from 'react';
import {BUILTIN_PRESETS,defaults,eraSettings,validateSettings,playbackStructureKey,normalizeRpm,type Settings,type Preset} from '../audio/settings';
import {createGraph,render,rms,type Graph} from '../audio/engine';
import {download,mp3,wav24} from '../audio/export';
import {renderWaveform,type WaveformOverview} from '../audio/waveform';
import {createDecodeContext,decodeLocalAudio} from '../audio/decode';
import {recordOperation,completeOperation,takeRecoveryMessage} from '../audio/recovery';

const sampleAudioUrl = new URL('../assets/sample-session.mp3', import.meta.url).href;

export function useBackbin(){
  const [settings,setSettings]=useState<Settings>(()=>structuredClone(BUILTIN_PRESETS[1].settings));
  const [buffer,setBuffer]=useState<AudioBuffer|null>(null),[processed,setProcessed]=useState<WaveformOverview|null>(null);
  const [fileName,setFileName]=useState(''),[playing,setPlaying]=useState(false),[position,setPosition]=useState(0);
  const [original,setOriginal]=useState(false),[loudnessMatch,setLoudnessMatch]=useState(true),[loop,setLoop]=useState(false);
  const [peak,setPeak]=useState(-Infinity),[clipping,setClipping]=useState(false),[busy,setBusy]=useState(''),[progress,setProgress]=useState(0),[error,setError]=useState(takeRecoveryMessage);
  const [waveformRequested,setWaveformRequested]=useState(false);
  const [waveformStatus,setWaveformStatus]=useState<'idle'|'rendering'|'ready'|'stale'|'error'>('idle');
  const [selectedPreset,setSelectedPreset]=useState('thrift'),[noiseName,setNoiseName]=useState('');
  const [customPresets,setCustomPresets]=useState<Preset[]>(()=>{try{const raw=JSON.parse(localStorage.getItem('backbin-presets')||'[]');return Array.isArray(raw)?raw.map((p:Preset)=>({id:String(p.id),name:String(p.name).slice(0,100),settings:validateSettings(p.settings)})):[];}catch{return [];}});
  const context=useRef<AudioContext|null>(null),graph=useRef<Graph|null>(null),noise=useRef<AudioBuffer|null>(null);
  const state=useRef({settings,buffer,processed,playing,position,original,loudnessMatch,loop});
  state.current={settings,buffer,processed,playing,position,original,loudnessMatch,loop};
  const started=useRef(0),offset=useRef(0),playToken=useRef(0),operation=useRef(false),alive=useRef(true);
  const waveformAbort=useRef<AbortController|null>(null),waveformJob=useRef<Promise<void>|null>(null);
  const structural=useRef('');
  const getContext=()=>{if(!context.current)context.current=new AudioContext({sampleRate:44100});return context.current;};
  const fail=(e:unknown)=>setError(e instanceof Error?e.message:String(e));
  useEffect(()=>{try{localStorage.setItem('backbin-presets',JSON.stringify(customPresets));}catch{setError('Your browser could not save presets. Export them as JSON to keep a copy.');}},[customPresets]);
  const currentPosition=()=>graph.current&&context.current?Math.min(state.current.buffer?.duration||0,offset.current+Math.max(0,context.current.currentTime-started.current)*graph.current.playbackRate):state.current.position;
  const stop=useCallback(()=>{playToken.current++;const p=currentPosition();graph.current?.dispose();graph.current=null;setPlaying(false);setPosition(p);recordOperation(state.current.buffer?'ready':'idle');},[]);
  const compare=()=>{const g=graph.current,c=context.current,s=state.current;if(!g||!c)return;
    const ratio=s.loudnessMatch&&s.buffer&&s.processed?Math.max(.25,Math.min(4,rms(s.buffer)/Math.max(.00001,s.processed.rms))):1;
    g.dry.gain.setTargetAtTime(s.original?1:0,c.currentTime,.015);g.wet.gain.setTargetAtTime(s.original?0:ratio,c.currentTime,.015);
  };
  const start=async(at=state.current.position)=>{
    if(!state.current.buffer||operation.current)return;const token=++playToken.current;
    recordOperation('playback');
    try{const c=getContext();const resumed=c.resume();
      waveformAbort.current?.abort();setWaveformRequested(false);
      setWaveformStatus(current=>current==='rendering'?(state.current.processed?'stale':'idle'):current);
      await resumed;await waveformJob.current;graph.current?.dispose();graph.current=null;
      const pos=at>=state.current.buffer.duration-.02?0:Math.max(0,at),s=state.current;
      const g=await createGraph(c,s.buffer!,s.settings,pos,noise.current);
      if(token!==playToken.current){g.dispose();return;}
      graph.current=g;offset.current=pos;started.current=g.contentStart;setPlaying(true);compare();
    }catch(e){fail(e);setPlaying(false);recordOperation('ready');}
  };
  const togglePlay=()=>{if(state.current.playing)stop();else void start();};
  const seek=(seconds:number)=>{const pos=Math.max(0,Math.min(state.current.buffer?.duration||0,seconds));setPosition(pos);if(state.current.playing)void start(pos);};
  useEffect(()=>{compare();},[original,loudnessMatch,processed]);
  useEffect(()=>{
    const key=playbackStructureKey(settings);
    const g=graph.current;
    if(g&&structural.current&&structural.current!==key)void start(currentPosition());
    else if(g)g.modules.forEach(m=>m.update(settings));
    structural.current=key;
    setSelectedPreset(current=>{const p=[...BUILTIN_PRESETS,...customPresets].find(p=>p.id===current);const normalized=(s:Settings)=>JSON.stringify({...s,seed:0,lockSeed:false});return p&&normalized(p.settings)===normalized(settings)?current:'';});
  },[settings]);
  // Opening a file or changing settings must NEVER start native audio DSP.
  // A phone can terminate the whole renderer process; no JS catch can recover it.
  useEffect(()=>{
    setWaveformRequested(false);
    setWaveformStatus(current=>current==='ready'||current==='stale'?'stale':'idle');
  },[buffer,settings,noiseName]);
  // Optional waveform rendering starts only after an explicit user action.
  useEffect(()=>{
    if(!buffer||busy||!waveformRequested)return;
    const controller=new AbortController();
    waveformAbort.current=controller;
    const timer=setTimeout(async()=>{
      const previous=waveformJob.current;
      const job=(async()=>{
        await previous;
        if(controller.signal.aborted)return;
        try{
          recordOperation('waveform');
          setWaveformStatus('rendering');
          const result=await renderWaveform(buffer,settings,noise.current,controller.signal);
          if(alive.current&&!controller.signal.aborted){setProcessed(result);setWaveformStatus('ready');}
        }catch(e){if(alive.current&&!controller.signal.aborted){fail(e);setWaveformStatus('error');}}
        finally {
          if(alive.current){
            completeOperation('waveform');
            if(!controller.signal.aborted)setWaveformRequested(false);
          }
        }
      })();
      waveformJob.current=job;
      await job;
    },650);
    return()=>{clearTimeout(timer);controller.abort();};
  },[buffer,settings,noiseName,busy,waveformRequested]);
  useEffect(()=>{
    let raf=0,frame=0,clipUntil=0;const data=new Float32Array(2048);
    const tick=()=>{
      const g=graph.current,c=context.current,s=state.current;
      if(g&&c&&s.buffer){
        const pos=currentPosition();setPosition(pos);
        if(c.currentTime>=g.endTime-.02){if(s.loop)void start(0);else{stop();setPosition(s.buffer.duration);}}
        if(frame++%3===0){g.analyser.getFloatTimeDomainData(data);let p=0;for(const x of data)p=Math.max(p,Math.abs(x));setPeak(20*Math.log10(Math.max(1e-8,p)));if(p>=.998)clipUntil=performance.now()+900;setClipping(performance.now()<clipUntil);}
      }else {setPeak(-Infinity);}
      raf=requestAnimationFrame(tick);
    };raf=requestAnimationFrame(tick);
    return()=>cancelAnimationFrame(raf);
  },[]);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;waveformAbort.current?.abort();playToken.current++;graph.current?.dispose();void context.current?.close();};},[]);
  async function loadFile(file:File){
    if(operation.current)return;operation.current=true;setError('');setBusy('Decoding audio locally');setProgress(0);
    try{if(!/\.(wav|mp3|flac|aif|aiff|m4a|ogg)$/i.test(file.name))throw Error('Choose a WAV, MP3, FLAC, AIFF, M4A or OGG audio file.');
      if(file.size>350*1024*1024)throw Error('This file is too large for safe in-browser processing (350 MB maximum).');
      waveformAbort.current?.abort();await waveformJob.current;
      stop();setWaveformRequested(false);setWaveformStatus('idle');
      recordOperation('decoding');
      let decoded:AudioBuffer;
      try{decoded=await decodeLocalAudio(file);}catch{throw Error('This browser could not decode that audio format. Try a WAV or MP3 version of your track.');}
      if(decoded.duration>900)throw Error('Tracks must be 15 minutes or shorter.');
      rms(decoded);
      stop();setBuffer(decoded);setProcessed(null);setFileName(file.name);setPosition(0);setProgress(1);
      recordOperation('ready');
    }catch(e){fail(e);recordOperation(state.current.buffer?'ready':'idle');}finally{setBusy('');operation.current=false;}
  }
  async function loadSampleSession(){
    if(operation.current)return;
    operation.current=true;setError('');setBusy('Loading the sample audio locally');setProgress(0);
    try{
      waveformAbort.current?.abort();await waveformJob.current;
      stop();setWaveformRequested(false);setWaveformStatus('idle');
      recordOperation('decoding');
      const response=await fetch(sampleAudioUrl);
      if(!response.ok)throw Error('The built-in sample could not be loaded. Check your connection and try again.');
      let sample:AudioBuffer;
      try{sample=await createDecodeContext().decodeAudioData(await response.arrayBuffer());}
      catch{throw Error('This browser could not decode the built-in sample audio.');}
      rms(sample);
      stop();setBuffer(sample);setProcessed(null);setFileName('Clean Final Chord.mp3');setPosition(0);setProgress(1);
      recordOperation('ready');
    }catch(e){
      fail(e);
      recordOperation(state.current.buffer?'ready':'idle');
    }finally{setBusy('');operation.current=false;}
  }
  function generateWaveform(){
    if(!state.current.buffer||operation.current||waveformStatus==='rendering')return;
    stop();setWaveformRequested(true);
  }
  const change=(fn:(s:Settings)=>void)=>setSettings(s=>{const n=structuredClone(s);fn(n);return n;});
  function setParam(id:string,key:string,value:number){change(s=>{s.modules[id].params[key]=value;});}
  function applyPreset(id:string){const p=[...BUILTIN_PRESETS,...customPresets].find(p=>p.id===id);if(p){const n=structuredClone(p.settings);if(settings.lockSeed){n.seed=settings.seed;n.lockSeed=true;}setSettings(n);setSelectedPreset(id);}}
  function savePreset(name:string){if(!name.trim())return;const p={id:crypto.randomUUID(),name:name.trim().slice(0,100),settings:structuredClone(settings)};setCustomPresets(x=>[...x,p]);setSelectedPreset(p.id);}
  function renamePreset(id:string,name:string){if(name.trim())setCustomPresets(x=>x.map(p=>p.id===id?{...p,name:name.trim().slice(0,100)}:p));}
  function deletePreset(id:string){setCustomPresets(x=>x.filter(p=>p.id!==id));if(selectedPreset===id)setSelectedPreset('');}
  async function importPresets(file:File){try{if(file.size>2*1024*1024)throw Error('Preset JSON must be under 2 MB.');const json=JSON.parse(await file.text()),items=Array.isArray(json)?json:json.presets||[json];if(!Array.isArray(items)||items.length>100)throw Error('Import up to 100 presets at a time.');const imported=items.map((p:Preset)=>{if(typeof p.name!=='string'||!p.name.trim())throw Error('Each preset needs a name.');return {id:crypto.randomUUID(),name:p.name.slice(0,100),settings:validateSettings(p.settings)};});setCustomPresets(p=>[...p,...imported]);}catch(e){fail(e);}}
  function exportPresets(){download(new Blob([JSON.stringify({app:'Backbin',version:1,presets:customPresets},null,2)],{type:'application/json'}),'backbin-presets.json');}
  async function loadNoise(file:File){try{if(file.size>30*1024*1024)throw Error('Choose a noise sample under 30 MB.');const b=await decodeLocalAudio(file);if(b.duration>60)throw Error('Noise samples must be 60 seconds or shorter.');noise.current=b;setNoiseName(file.name);if(state.current.playing)void start(currentPosition());}catch(e){fail(e);}}
  async function exportAudio(format:'wav'|'mp3'){
    const s=state.current;if(!s.buffer||operation.current)return;operation.current=true;stop();setError('');setProgress(0);setBusy('Rendering your pressing');
    try{
      waveformAbort.current?.abort();
      await waveformJob.current;
      setWaveformRequested(false);
      setWaveformStatus(current=>current==='rendering'?(state.current.processed?'stale':'idle'):current);
      recordOperation('export');
      const snapshot=structuredClone(s.settings);
      if(!snapshot.lockSeed){snapshot.seed=crypto.getRandomValues(new Uint32Array(1))[0];setSettings(snapshot);}
      let result=await render(s.buffer,snapshot,noise.current,n=>setProgress(n*.8));
      if(format==='mp3'&&![32000,44100,48000].includes(result.sampleRate)){setBusy('Preparing MP3 sample rate');const c=new OfflineAudioContext(2,Math.ceil(result.duration*44100),44100),src=c.createBufferSource();src.buffer=result;src.connect(c.destination);src.start();result=await c.startRendering();}
      setBusy(format==='mp3'?'Encoding MP3 · 320 kbps':'Encoding 24-bit WAV');
      await new Promise(r=>setTimeout(r,0));
      const blob=format==='wav'?wav24(result):await mp3(result,n=>setProgress(.8+n*.2));
      download(blob,`${fileName.replace(/\.[^.]+$/,'')||'track'}-backbin-${snapshot.seed}.${format}`);setProgress(1);
    }catch(e){fail(e);}finally{operation.current=false;setBusy('');recordOperation('ready');}
  }
  return {settings,fileName,buffer,processed,playing,position,duration:buffer?.duration||0,original,loudnessMatch,loop,peak,clipping,busy,progress,error,customPresets,selectedPreset,noiseName,waveformStatus,generateWaveform,
      loadFile,loadSampleSession,togglePlay,seek,setOriginal,setLoudnessMatch,setLoop,setAge:(n:number)=>change(s=>{s.age=n;}),setIntensity:(n:number)=>change(s=>{s.intensity=Math.max(0,Math.min(100,n));}),setEra:(era:string)=>setSettings(s=>eraSettings(s,era)),setRpm:(n:number)=>change(s=>{const previous=s.rpm,next=normalizeRpm(n)??previous;s.rpm=next;if(s.modules.recordSpeed.bypass&&Math.abs(s.modules.recordSpeed.params.rpm-previous)<.51)s.modules.recordSpeed.params.rpm=next;}),setMono:(n:boolean)=>change(s=>{s.mono=n;}),setSeed:(n:number)=>change(s=>{s.seed=n>>>0;}),setLockSeed:(n:boolean)=>change(s=>{s.lockSeed=n;}),reroll:()=>{if(!settings.lockSeed)change(s=>{s.seed=crypto.getRandomValues(new Uint32Array(1))[0];});},setParam,toggleBypass:(id:string)=>change(s=>{s.modules[id].bypass=!s.modules[id].bypass;}),applyPreset,savePreset,renamePreset,deletePreset,importPresets,exportPresets,exportAudio,loadNoise,clearError:()=>setError('')};
}
