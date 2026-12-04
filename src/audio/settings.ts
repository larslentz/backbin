export interface ModuleSettings { bypass: boolean; params: Record<string, number> }
export interface Settings { age: number; intensity: number; seed: number; lockSeed: boolean; era: string; rpm: number; mono: boolean; modules: Record<string, ModuleSettings> }
export interface Preset { id: string; name: string; description?: string; settings: Settings }
const c = (key: string, label: string, min: number, max: number, step = 1, unit = '%') => ({key,label,min,max,step,unit});
export const ERAS = ['1930s–40s shellac 78','1950s','1960s','1970s','1980s','1990s'];
export const RPM_OPTIONS = [
  {value:16.666667,label:'16⅔'},
  {value:33.333333,label:'33⅓'},
  {value:45,label:'45'},
  {value:78,label:'78'},
] as const;
export function normalizeRpm(value:number):number|undefined {
  const nearest=RPM_OPTIONS.reduce((best,current)=>Math.abs(current.value-value)<Math.abs(best.value-value)?current:best);
  return Math.abs(nearest.value-value)<.51?nearest.value:undefined;
}
export function playbackRate(s:Settings):number {
  const record=s.modules.recordSpeed;
  const target=record?.params?.rpm;
  return record&&!record.bypass&&s.rpm>0&&Number.isFinite(target)?target/s.rpm:1;
}
export function playbackRpm(s:Settings):number {
  const record=s.modules.recordSpeed;
  return record&&!record.bypass&&Number.isFinite(record.params?.rpm)?record.params.rpm:s.rpm;
}
export const MODULES = [
  {id:'width',name:'Stereo width',description:'Narrow the image. Keep the low end in the center.',controls:[c('width','Width',0,100),c('bassMono','Bass-to-mono',40,400,1,'Hz'),c('mono','Mono sum',0,100,1,'%')]},
  {id:'saturation',name:'Saturation and groove wear',description:'Soft groove overload and increasing inner-groove wear.',controls:[c('drive','Drive',0,100),c('wear','Inner-groove wear',0,100)]},
  {id:'motion',name:'Wow, flutter and warp',description:'Fractional-delay pitch movement, drift and RPM-synced warp.',controls:[c('wow','Wow depth',0,100),c('wowRate','Wow rate',0.1,5.9,0.1,'Hz'),c('flutter','Flutter depth',0,100),c('flutterRate','Flutter rate',6,100,1,'Hz'),c('drift','Slow drift',0,100),c('warp','Record warp',0,100)]},
  {id:'eq',name:'Band-limit and EQ',description:'Era-shaped bandwidth with an imperfect playback curve.',controls:[c('highpass','High-pass',40,350,1,'Hz'),c('lowpass','Low-pass',2000,16000,100,'Hz'),c('tilt','RIAA mismatch',-3,3,0.1,'dB'),c('presence','Mid presence',0,6,0.1,'dB')]},
  {id:'compression',name:'Pressing glue',description:'One-knob dynamics for a more cohesive pressing.',controls:[c('glue','Glue',0,100)]},
  {id:'ghost',name:'Ghost / pre-echo',description:'A faint impression of material from the next groove.',controls:[c('mix','Pre-echo',0,20,0.1),c('time','Look-ahead',0.05,1.8,0.05,'s')]},
  {id:'surface',name:'Surface noise',description:'Seeded dust, clicks, pops and RPM-synced scratches.',controls:[c('dust','Dust',0,100),c('crackle','Crackle density',0,100),c('pop','Pop level',0,100),c('scratch','Scratch frequency',0,30,0.1,'events/min'),c('scratchLevel','Scratch level',0,100),c('clustering','Clustering',0,100),c('deepScratch','Long Deep Scratch',0,1,1,''),c('deepScratchLevel','Long Deep Scratch level',0,100),c('color','Dust noise color',0,100),c('sample','Uploaded noise mix',0,100)]},
  {id:'hum',name:'Hum and rumble',description:'Mains hum, harmonics and low turntable rumble.',controls:[c('hum','Hum level',0,100),c('frequency','Mains frequency',50,60,10,'Hz'),c('rumble','Rumble',0,100)]},
  {id:'tape',name:'Dropouts and cassette',description:'Momentary tone/level dips and a dubbed cassette texture.',controls:[c('dropouts','Dropouts',0,100),c('hiss','Tape hiss',0,100),c('dub','Cassette dub',0,100)]},
  {id:'room',name:'Small room',description:'A short, quiet room at the end of the chain.',controls:[c('mix','Room mix',0,40),c('size','Decay',0.1,5,0.05,'s')]},
  {id:'intro',name:'Needle drop and lead-out',description:'Hear the lead-in, lead-out groove, and spindown in playback and export.',controls:[c('leadIn','Needle lead-in',0,3,0.25,'s'),c('leadOut','Lead-out groove',0,5,0.25,'s'),c('spindown','Spindown',0,1,1,'')]},
  {id:'ducking',name:'Ducking',description:'Real records don’t lower surface noise under music; leave Ducking off for natural playback.',controls:[c('duck','Noise ducking',0,100)]},
  {id:'recordSpeed',name:'Record playback speed',description:'Change playback pitch and duration relative to Normal Speed.',controls:[c('rpm','Playback speed',16.666667,78,0.01,'RPM')]},
];
// These settings schedule source automation or rebuild nodes rather than only updating module parameters.
export function playbackStructureKey(s:Settings):string {
  return JSON.stringify([s.seed,s.modules.room.params.size,s.modules.ghost.params.time,s.modules.intro.bypass,s.modules.intro.params.leadIn,s.modules.intro.params.leadOut,s.modules.intro.params.spindown,playbackRate(s)]);
}
export function defaults(): Settings {
  const values: Record<string,number[]> = {width:[72,120,0],saturation:[30,18],motion:[20,0.65,12,28,10,8],eq:[65,11000,-0.6,1.2],compression:[22],ghost:[2,0.2],surface:[23,22,14,12,25,0,0,50,65,25],hum:[4,60,8],tape:[8,6,0],room:[4,0.4],ducking:[60],intro:[0,0,0],recordSpeed:[33.333333]};
  return {age:55,intensity:0,seed:1973,lockSeed:true,era:'1970s',rpm:33.333333,mono:false,modules:Object.fromEntries(MODULES.map(m=>[m.id,{bypass:m.id==='intro'||m.id==='room'||m.id==='ducking'||m.id==='recordSpeed',params:Object.fromEntries(m.controls.map((p,i)=>[p.key,values[m.id][i]]))}]))};
}
export function eraSettings(s:Settings,era:string):Settings {
  const n=structuredClone(s), i=ERAS.indexOf(era); if(i<0)return n;
  const previousRpm=n.rpm;
  const speedModule=n.modules.recordSpeed;
  const followNormalSpeed=!!speedModule?.bypass&&Math.abs(speedModule.params.rpm-previousRpm)<.51;
  n.era=era; n.rpm=i===0?78:33.333333; n.mono=i<2;
  if(followNormalSpeed&&speedModule)speedModule.params.rpm=n.rpm;
  Object.assign(n.modules.eq.params,{highpass:[180,130,85,65,45,40][i],lowpass:[4500,6500,9000,11000,14000,16000][i]});
  n.modules.width.params.width=[0,10,50,72,90,100][i];
  n.modules.surface.params.dust=[70,48,34,23,14,7][i]; return n;
}
const preset=(id:string,name:string,description:string,age:number,era:string,changes:Record<string,Record<string,number>>={},intensity=0):Preset=>{
  const s=eraSettings(defaults(),era);s.age=age;s.intensity=intensity;s.modules.room.bypass=true;s.modules.ducking.bypass=true;
  s.modules.recordSpeed.bypass=true;
  for(const [id,p]of Object.entries(changes))Object.assign(s.modules[id].params,p);
  return {id,name,description,settings:s};
};
export const BUILTIN_PRESETS:Preset[]=[
  preset('shellac','1950s Shellac 78','Narrow, smoky and beautifully imperfect.',82,ERAS[0],{surface:{scratch:24}}),
  preset('thrift','70s Thrift-Store LP','A little dust. A lot of character.',58,'1970s'),
  preset('warped','Warped Library Record','Sun-warped grooves and drifting pitch.',80,'1960s',{motion:{wow:66,warp:70,drift:45},surface:{scratch:8}}),
  preset('jazz','Dusty Jazz Find','Warm mids, soft edges, late-night crackle.',64,'1960s',{eq:{presence:2.8,lowpass:8500},surface:{dust:36,crackle:32,scratch:5}}),
  preset('cassette','Basement Cassette Dub','A record, a tape deck, a generation lost.',74,'1980s',{tape:{hiss:50,dub:70,dropouts:40},motion:{flutter:35},surface:{scratch:3}}),
  preset('mint','Barely Played Mint Copy','Subtle warmth. Carefully kept.',18,'1990s',{surface:{dust:7,crackle:4,pop:0,scratch:0},saturation:{drive:12,wear:3}}),
  preset('gentle-wear','Gentle Wear','A lightly played copy with soft, subtle wear.',30,'1990s',{surface:{dust:14,crackle:10,pop:4,scratch:1.5},saturation:{drive:15,wear:8}},20),
  preset('heavy-wear','Heavy Wear','A rough bin find with pronounced groove wear.',88,'1970s',{surface:{dust:65,crackle:58,pop:35,scratch:20},saturation:{drive:50,wear:55},motion:{wow:35,flutter:32,drift:25,warp:30}},80),
];
// Imported presets are rebuilt from the known schema; arbitrary properties never enter DSP.
export function validateSettings(value:unknown):Settings {
  if(!value||typeof value!=='object')throw Error('Invalid preset settings.');
  const v=value as Settings,n=defaults();
  if(typeof v.age!=='number'||!Number.isFinite(v.age))throw Error('Preset must contain a valid Age.');
  n.age=Math.max(0,Math.min(100,v.age)); n.seed=Number(v.seed)>>>0;n.lockSeed=v.lockSeed!==false;
  n.intensity=typeof v.intensity==='number'&&Number.isFinite(v.intensity)?Math.max(0,Math.min(100,v.intensity)):0;
  if(ERAS.includes(v.era))n.era=v.era;
  if(typeof v.rpm==='number'&&Number.isFinite(v.rpm))n.rpm=normalizeRpm(v.rpm)??n.rpm;
  n.mono=!!v.mono;
  for(const m of MODULES){
    const src=v.modules?.[m.id];
    if(!src)continue;
    n.modules[m.id].bypass=!!src.bypass;
    for(const control of m.controls){
      let x=src.params?.[control.key];
      if(typeof x!=='number'||!Number.isFinite(x))continue;
      if(m.id==='width'&&control.key==='mono'&&x===1)x=100;
      n.modules[m.id].params[control.key]=Math.max(control.min,Math.min(control.max,x));
    }
  }
  const importedPlaybackRpm=v.modules?.recordSpeed?.params?.rpm;
  const validPlaybackRpm=typeof importedPlaybackRpm==='number'&&Number.isFinite(importedPlaybackRpm)?normalizeRpm(importedPlaybackRpm):undefined;
  n.modules.recordSpeed.params.rpm=validPlaybackRpm??n.rpm;
  if(!v.modules?.ducking||Object.prototype.hasOwnProperty.call(v.modules.ducking.params||{},'enabled')){n.modules.ducking.bypass=true;n.modules.room.bypass=true;}
  return n;
}
