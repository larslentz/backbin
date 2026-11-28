import {WorkletModule} from './base';
import type {Settings} from '../settings';
export class Motion extends WorkletModule { constructor(c:BaseAudioContext,s:Settings,extra:Record<string,unknown>){super(c,'motion',s,extra);} }
