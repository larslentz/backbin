import {DSPModule} from './base';
import type {Settings} from '../settings';
export class Room extends DSPModule {
  reverb:ConvolverNode;mix:GainNode;clean:GainNode;
  constructor(c:BaseAudioContext,s:Settings){
    super(c,'room',s);this.reverb=c.createConvolver();this.mix=c.createGain();this.clean=c.createGain();this.input.connect(this.clean).connect(this.wet);this.input.connect(this.reverb).connect(this.mix).connect(this.wet);
    const length=Math.ceil(c.sampleRate*s.modules.room.params.size),impulse=c.createBuffer(2,length,c.sampleRate);let seed=s.seed^73499;
    for(let ch=0;ch<2;ch++){const d=impulse.getChannelData(ch);for(let i=0;i<length;i++){seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;d[i]=((seed>>>0)/4294967296*2-1)*Math.pow(1-i/length,3)*.5;}}
    this.reverb.buffer=impulse;this.nodes.push(this.reverb,this.mix,this.clean);this.update(s);
  }
  update(s:Settings){super.update(s);const a=this.params.mix/100*s.age/100;this.mix.gain.value=a;this.clean.gain.value=1-a*.3;}
}
