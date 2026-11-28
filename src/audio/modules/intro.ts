import {DSPModule} from './base';
import type {Settings} from '../settings';
// Lead-in/out timing and spindown are scheduled by the transport, not a feedback effect.
export class Intro extends DSPModule {
  constructor(c:BaseAudioContext,s:Settings){super(c,'intro',s);this.input.connect(this.wet);}
}
