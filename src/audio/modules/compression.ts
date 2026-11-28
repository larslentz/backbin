import {DSPModule} from './base';
import type {Settings} from '../settings';
export class Compression extends DSPModule {
  compressor:DynamicsCompressorNode;
  constructor(c:BaseAudioContext,s:Settings){super(c,'compression',s);this.compressor=c.createDynamicsCompressor();this.effect(this.compressor);this.update(s);}
  update(s:Settings){super.update(s);const a=this.params.glue/100*s.age/100;this.compressor.threshold.value=-4-26*a;this.compressor.ratio.value=1+5*a;this.compressor.knee.value=14;this.compressor.attack.value=.012;this.compressor.release.value=.19;}
}
