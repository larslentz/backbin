import {WorkletModule} from './base';
import type {Settings} from '../settings';
export class Hum extends WorkletModule { constructor(c:BaseAudioContext,s:Settings){super(c,'hum',s);} }
