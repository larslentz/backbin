import {WorkletModule} from './base';
import type {Settings} from '../settings';
export class Tape extends WorkletModule { constructor(c:BaseAudioContext,s:Settings){super(c,'tape',s);} }
