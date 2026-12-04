/* All random decisions happen on the audio thread using independent seeded streams.
   No wall clock or Math.random: rendering the same settings is reproducible. */
class RecordProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const p=options.processorOptions;
    this.s=p.settings; this.kind=p.kind;this.duration=p.duration||1;
    this.offset=p.offset||0;this.start=p.start||0;this.sample=p.noise||null;this.speed=p.speed||1;
    this.frame=0;this.state=(this.s.seed ^ ({width:1,saturation:2,motion:3,surface:4,hum:5,tape:6}[this.kind]*2654435761))>>>0||1;
    this.low=[0,0];this.prev=[0,0];this.rings=[new Float32Array(16384),new Float32Array(16384)];this.write=0;
    this.drift=0;this.target=0;this.clicks=[];this.env=0;this.dip=0;this.noiseLow=0;
    this.edgeState=(this.s.seed^0x51ed270b)>>>0||1;this.edgeLow=0;
    this.turn=this.offset*this.s.rpm/60;this.scratchExcitation=0;
    this.deepScratchWave=this.kind==='surface'?this.makeDeepScratch():null;
    this.needleDrop=this.kind==='surface'?this.makeNeedleDrop():null;
    this.disposed=false;
    this.port.onmessage=e=>{if(e.data.dispose){this.disposed=true;return;}if(e.data.settings){const next=e.data.settings;if(next.seed!==this.s.seed){this.state=(next.seed^({width:1,saturation:2,motion:3,surface:4,hum:5,tape:6}[this.kind]*2654435761))>>>0||1;this.clicks=[];this.scratchExcitation=0;this.edgeState=(next.seed^0x51ed270b)>>>0||1;this.edgeLow=0;if(this.kind==='surface'){this.deepScratchWave=this.makeDeepScratch(next.seed);this.needleDrop=this.makeNeedleDrop(next.seed);}}this.s=next;}};
  }
  makeDeepScratch(seed=this.s.seed){
    // A fixed damaged spot: reuse its waveform on every turn, without consuming
    // the random stream that schedules ordinary scratches and crackle.
    const wave=new Float32Array(Math.floor(sampleRate*.075));
    let state=(seed^0x6d2b79f5)>>>0||1,low=0;
    for(let i=0;i<wave.length;i++){
      state^=state<<13;state^=state>>>17;state^=state<<5;
      const raw=(state>>>0)/4294967296*2-1;
      low+=.12*(raw-low);
      const u=i/wave.length;
      // Keep the mark broadband and rough. A tonal resonance made the repeat
      // sound synthetic; use a brief attack and a tapered high-passed noise burst.
      const attack=Math.min(1,i/(sampleRate*.002));
      wave[i]=(raw-low)*.9*attack*(1-u)*(1-u);
    }
    return wave;
  }
  makeNeedleDrop(seed=this.s.seed){
    const wave=new Float32Array(Math.floor(sampleRate*.18));
    let state=(seed^0x3c6ef372)>>>0||1,low=0;
    for(let i=0;i<wave.length;i++){
      state^=state<<13;state^=state>>>17;state^=state<<5;
      const raw=(state>>>0)/4294967296*2-1;
      low+=.1*(raw-low);
      const t=i/sampleRate,attack=Math.min(1,i/(sampleRate*.001));
      const click=(raw-low)*.72*Math.exp(-t*48);
      const thump=Math.sin(2*Math.PI*115*t)*.4*Math.exp(-t*30);
      const ring=Math.sin(2*Math.PI*1850*t)*.16*Math.exp(-t*58);
      wave[i]=(click+thump+ring)*attack;
    }
    return wave;
  }
  random(){let x=this.state;x^=x<<13;x^=x>>>17;x^=x<<5;this.state=x>>>0;return this.state/4294967296;}
  edgeRandom(){let x=this.edgeState;x^=x<<13;x^=x>>>17;x^=x<<5;this.edgeState=x>>>0;return this.edgeState/4294967296;}
  process(inputs,outputs){
    if(this.disposed)return false;
    const input=inputs[0],out=outputs[0],s=this.s,p=s.modules[this.kind].params,a=s.age/100;
    const recordSpeed=s.modules.recordSpeed,rotationRpm=recordSpeed&&!recordSpeed.bypass?recordSpeed.params.rpm:s.rpm;
    const intensity=Math.max(0,Math.min(1,(s.intensity??0)/100)),intensityGain=1+intensity;
    // Keep the default level unchanged, with extra headroom above it. Apply at
    // render time so moving the slider also changes a scratch already sounding.
    const scratchLevel=Math.max(0,Math.min(100,p.scratchLevel??25))/100;
    const scratchGain=scratchLevel<=.25?scratchLevel*.48:.12+(scratchLevel-.25)*2.24;
    const clustering=this.kind==='surface'?(p.clustering??0)/100*.75:0;
    const clusterDecay=Math.exp(-this.speed/(.4*sampleRate));
    if(!clustering||!p.scratch)this.scratchExcitation=0;
    for(let i=0;i<out[0].length;i++){
      // frame is local to this processor, but start is on the context's clock.
      // Rebuilt graphs must not mistake elapsed context time for a long lead-in.
      const t=this.frame/sampleRate,time=(currentFrame+i)/sampleRate,track=Math.max(0,this.offset+(time-this.start)*this.speed);
      const l=input[0]?.[i]||0,r=input[1]?.[i]??l;
      let L=l,R=r;
      if(this.kind==='width'){
        const mid=(l+r)*.5,side=(l-r)*.5;
        const coeff=1-Math.exp(-2*Math.PI*p.bassMono/sampleRate);
        this.low[0]+=coeff*(side-this.low[0]);
        const width=s.mono?0:(1-a*(1-p.width/100))*(1-p.mono/100);
        const wide=(side-this.low[0]*a)*width;L=mid+wide;R=mid-wide;
      }else if(this.kind==='saturation'){
        const wear=p.wear/100*a*intensityGain*Math.min(1,track/this.duration),drive=1+p.drive/100*a*5*intensityGain+wear*2;
        const norm=Math.tanh(drive);
        const strength=Math.min(1,a*p.drive/100*2*intensityGain+wear);
        const dist=x=>x+strength*(Math.tanh((x+wear*.07*x*x)*drive)/norm-x);
        L=dist(l);R=dist(r);
      }else if(this.kind==='motion'){
        if(this.frame%Math.max(1,Math.floor(sampleRate*.6))===0)this.target=this.random()*2-1;
        this.drift+=(this.target-this.drift)/sampleRate;
        const rev=2*Math.PI*rotationRpm/60*t;
        const wobble=a*intensityGain*(p.wow/100*.004*Math.sin(2*Math.PI*p.wowRate*t)+p.flutter/100*.00025*Math.sin(2*Math.PI*p.flutterRate*t)+p.drift/100*.003*this.drift+p.warp/100*.003*Math.sin(rev));
        const delay=(.014+wobble)*sampleRate;
        let pos=(this.write-delay+16384)%16384,idx=Math.floor(pos),f=pos-idx;
        const level=1-p.warp/100*a*intensityGain*.07*Math.cos(rev);
        for(let ch=0;ch<2;ch++){this.rings[ch][this.write]=ch===0?l:r;const y=this.rings[ch][idx]*(1-f)+this.rings[ch][(idx+1)%16384]*f;out[ch][i]=y*level;}
        this.write=(this.write+1)%16384;this.frame++;continue;
      }else if(this.kind==='surface'){
        const level=Math.max(Math.abs(l),Math.abs(r));this.env+=(level-this.env)*(level>this.env?.02:.0004);
        const ducking=s.modules.ducking;
        const duck=ducking&&!ducking.bypass?1/(1+this.env*ducking.params.duck/100*(1-intensity)*14):1;
        const raw=this.random()*2-1;this.noiseLow+=.04*(raw-this.noiseLow);
        let noise=(raw*(1-p.color/100)+this.noiseLow*2*p.color/100)*p.dust/100*.035;
        // A subcritical self-exciting process creates clumps, not a higher mean rate.
        // Each scratch briefly raises the chance of another; lower the background
        // rate by the branching ratio so frequency still sets the long-run average.
        this.scratchExcitation*=clusterDecay;
        const scratchRate=p.scratch/60*(1-clustering)+this.scratchExcitation,eventRate=p.crackle*.7+scratchRate;
        if(this.random()<1-Math.exp(-eventRate/sampleRate)){
          const scratch=this.random()<scratchRate/(eventRate||1);
          if(scratch)this.scratchExcitation+=clustering/.4;
          const click={age:0,len:Math.max(1,Math.floor(sampleRate*(scratch?.025:.0003+this.random()*.003)/this.speed)),amp:(this.random()*2-1)*(scratch?1:.02+p.pop/100*.42),scratch,shape:Math.floor(this.random()*3)};
          this.clicks.push(click);
        }
        // One persistent mark per revolution, from the beginning to the end of
        // the source. No random arrival, repeat limit, or fading between turns.
        if(time>=this.start&&track<this.duration){
          if(p.deepScratch){
            const markFrame=Math.floor(((this.turn+1e-10)%1)*60/rotationRpm*sampleRate);
            const deepFrame=Math.floor(markFrame*this.speed);
            if(deepFrame<this.deepScratchWave.length)noise+=this.deepScratchWave[deepFrame]*(p.deepScratchLevel??50)/100*.9;
          }
          this.turn+=rotationRpm/(60*sampleRate);
        }
        for(let n=this.clicks.length-1;n>=0;n--){const c=this.clicks[n],u=c.age/c.len;noise+=c.amp*(c.scratch?scratchGain:1)*(c.shape===0?Math.exp(-u*8):c.shape===1?Math.sin(u*Math.PI*6)*Math.exp(-u*6):(1-u)*(c.age%2?1:-1));if(++c.age>=c.len)this.clicks.splice(n,1);}
        if(this.sample?.length)noise+=this.sample[Math.floor(track*sampleRate)%this.sample.length]*p.sample/100*.3;
        // The stylus lands at playback start, before the music when lead-in is set.
        const ip=s.modules.intro,leadIn=Math.max(0,ip.params.leadIn||0),leadOut=Math.max(0,ip.params.leadOut||0);
        const outside=!ip.bypass&&(time<this.start||track>this.duration);
        const dropTime=this.start-(this.offset===0?leadIn:0),dropFrame=Math.floor((time-dropTime)*sampleRate*this.speed);
        const needle=!ip.bypass&&this.offset===0&&dropFrame>=0&&dropFrame<this.needleDrop.length?this.needleDrop[dropFrame]:0;
        const inLeadIn=!ip.bypass&&this.offset===0&&time>=dropTime&&time<this.start;
        const inLeadOut=!ip.bypass&&track>=this.duration&&track<this.duration+leadOut*this.speed;
        let grooveBed=0;
        if(inLeadIn||inLeadOut){
          const edgeRaw=this.edgeRandom()*2-1;
          this.edgeLow+=.018*(edgeRaw-this.edgeLow);
          const level=inLeadOut ? .15 : .11;
          const rumble=inLeadOut ? .05 : .035;
          const revolution=1+.07*Math.sin(2*Math.PI*s.rpm/60*track);
          grooveBed=((edgeRaw-this.edgeLow)*level+this.edgeLow*rumble)*revolution;
        }
        noise=(noise+(outside?raw*.025:0)+grooveBed+needle)*a*intensityGain*duck;
        L=l+noise;R=r+noise*.94;
      }else if(this.kind==='hum'){
        const phase=2*Math.PI*p.frequency*t;
        this.noiseLow+=.002*((this.random()*2-1)-this.noiseLow);
        const n=a*intensityGain*(p.hum/100*.018*(Math.sin(phase)+.3*Math.sin(phase*2)+.14*Math.sin(phase*3))+this.noiseLow*p.rumble/100*.35);
        L=l+n;R=r+n;
      }else if(this.kind==='tape'){
        if(this.random()<Math.min(100,p.dropouts*intensityGain)/100*a*.9/sampleRate)this.dip=Math.floor(sampleRate*(.015+this.random()*.1));
        const dip=this.dip>0?(this.dip--,.35):1;
        const dub=Math.min(100,p.dub*intensityGain)/100*a;
        const coef=1-Math.exp(-2*Math.PI*(18000-dub*14000)*(dip<1?.25:1)/sampleRate);
        this.low[0]+=coef*(l-this.low[0]);this.low[1]+=coef*(r-this.low[1]);
        const h=(this.random()*2-1)*Math.min(100,p.hiss*intensityGain)/100*a*.018;
        L=(l+(this.low[0]-l)*dub)*dip+h;R=(r+(this.low[1]-r)*dub)*dip+h*.8;
      }
      out[0][i]=L;out[1][i]=R;this.frame++;
    }
    return true;
  }
}
for(const kind of ['width','saturation','motion','surface','hum','tape']){
  registerProcessor(`backbin-${kind}`,class extends RecordProcessor{constructor(options){options.processorOptions.kind=kind;super(options);}});
}

// Monitoring only: compare stereo energy before the A/B gains, so switching to
// Original cannot mute the measurement or create gain feedback. Runs on the
// audio thread, independently of waveform rendering and background-tab timers.
class LoudnessMatchProcessor extends AudioWorkletProcessor {
  constructor(options){
    super();
    const p=options.processorOptions;
    this.start=p.start;this.end=p.end;this.enabled=true;this.disposed=false;
    this.dryEnergy=0;this.wetEnergy=0;this.gain=1;this.target=1;
    this.energyBlend=1-Math.exp(-128/(sampleRate*.4));
    this.gainBlend=1-Math.exp(-1/(sampleRate*.15));
    this.port.onmessage=({data})=>{
      if(data.dispose)this.disposed=true;
      if(typeof data.enabled==='boolean')this.enabled=data.enabled;
    };
  }
  process(inputs,outputs){
    if(this.disposed)return false;
    const wet=inputs[0],dry=inputs[1],out=outputs[0],length=out[0].length;
    const time=currentFrame/sampleRate;
    // Do not learn from lead-in/out or silence: those contain intentional noise,
    // not music to normalize. Allow effect latency to settle at playback start.
    if(time>=this.start+.05&&time+length/sampleRate<=this.end){
      let de=0,we=0;
      for(let i=0;i<length;i++){
        const dl=dry[0]?.[i]||0,dr=dry[1]?.[i]??dl;
        const wl=wet[0]?.[i]||0,wr=wet[1]?.[i]??wl;
        de+=(dl*dl+dr*dr)*.5;we+=(wl*wl+wr*wr)*.5;
      }
      de/=length;we/=length;
      if(de>1e-8&&we>1e-10&&Number.isFinite(de)&&Number.isFinite(we)){
        const blend=length===128?this.energyBlend:1-Math.exp(-length/(sampleRate*.4));
        this.dryEnergy+=blend*(de-this.dryEnergy);
        this.wetEnergy+=blend*(we-this.wetEnergy);
        this.target=Math.max(.25,Math.min(4,Math.sqrt(this.dryEnergy/this.wetEnergy)));
      }
    }
    const target=this.enabled?this.target:1;
    for(let i=0;i<length;i++){
      this.gain+=(target-this.gain)*this.gainBlend;
      for(let ch=0;ch<out.length;ch++)out[ch][i]=(wet[ch]?.[i]??wet[0]?.[i]??0)*this.gain;
    }
    return true;
  }
}
registerProcessor('backbin-loudness',LoudnessMatchProcessor);
