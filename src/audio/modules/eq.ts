import {DSPModule} from './base';
import type {Settings} from '../settings';
export class EQ extends DSPModule {
  filters:BiquadFilterNode[];
  constructor(c:BaseAudioContext,s:Settings){super(c,'eq',s);this.filters=['highpass','lowpass','lowshelf','peaking'].map(type=>{const f=c.createBiquadFilter();f.type=type as BiquadFilterType;return f;});this.input.connect(this.filters[0]);this.filters.forEach((f,i)=>f.connect(this.filters[i+1]||this.wet));this.nodes.push(...this.filters);this.update(s);}
  update(s:Settings){super.update(s);const a=s.age/100,p=this.params,t=this.context.currentTime;const [hp,lp,tilt,mid]=this.filters;
    hp.frequency.setTargetAtTime(20+(p.highpass-20)*a,t,.02);lp.frequency.setTargetAtTime(Math.min(this.context.sampleRate*.48,20000+(p.lowpass-20000)*a),t,.02);
    tilt.frequency.value=650;tilt.gain.setTargetAtTime(p.tilt*a,t,.02);mid.frequency.value=1800;mid.Q.value=.8;mid.gain.setTargetAtTime(p.presence*a,t,.02);
  }
}
