import {DSPModule} from './base';
import {playbackRate} from '../settings';
import type {Settings} from '../settings';
export class Ghost extends DSPModule {
  private source:AudioBufferSourceNode;
  private mix:GainNode;
  constructor(c:BaseAudioContext,s:Settings,buffer:AudioBuffer,offset:number,start:number){
    super(c,'ghost',s);this.input.connect(this.wet);this.source=c.createBufferSource();this.source.buffer=buffer;this.source.playbackRate.value=playbackRate(s);this.mix=c.createGain();
    const filter=c.createBiquadFilter();filter.type='lowpass';filter.frequency.value=3500;this.source.connect(filter).connect(this.mix).connect(this.wet);this.nodes.push(this.source,filter,this.mix);
    const look=s.modules.ghost.params.time; if(offset+look<buffer.duration)this.source.start(start,offset+look);
    this.update(s);
  }
  update(s:Settings){super.update(s);this.mix.gain.setTargetAtTime(this.params.mix/100*s.age/100*.35,this.context.currentTime,.02);}
  dispose(){try{this.source.stop();}catch{}this.source.buffer=null;super.dispose();}
}
