import {WorkletModule} from './base';
import type {Settings} from '../settings';
export class Surface extends WorkletModule { constructor(c:BaseAudioContext,s:Settings,extra:Record<string,unknown>){super(c,'surface',s,extra);} }
