import type {ModuleSettings, Settings} from '../settings';
export class DSPModule {
  input: GainNode;
  output: GainNode;
  params: Record<string,number>;
  bypass:boolean;
  protected dry:GainNode;
  protected wet:GainNode;
  protected nodes:AudioNode[]=[];
  constructor(protected context:BaseAudioContext,public id:string,protected settings:Settings) {
    const state=settings.modules[id];this.params={...state.params};this.bypass=state.bypass;
    this.input=context.createGain();this.output=context.createGain();this.dry=context.createGain();this.wet=context.createGain();
    this.input.connect(this.dry).connect(this.output);this.wet.connect(this.output);
    this.dry.gain.value=this.bypass?1:0;this.wet.gain.value=this.bypass?0:1;
  }
  protected effect(node:AudioNode){this.input.connect(node);node.connect(this.wet);this.nodes.push(node);}
  serialize():ModuleSettings{return {bypass:this.bypass,params:{...this.params}};}
  deserialize(state:ModuleSettings){this.bypass=state.bypass;this.params={...state.params};this.settings.modules[this.id]=this.serialize();this.update(this.settings);}
  update(settings:Settings){this.settings=settings;this.bypass=settings.modules[this.id].bypass;this.params={...settings.modules[this.id].params};const t=this.context.currentTime;this.dry.gain.setTargetAtTime(this.bypass?1:0,t,.008);this.wet.gain.setTargetAtTime(this.bypass?0:1,t,.008);}
  dispose(){for(const n of [this.input,this.output,this.dry,this.wet,...this.nodes])n.disconnect();}
}
export class WorkletModule extends DSPModule {
  node:AudioWorkletNode;
  constructor(context:BaseAudioContext,id:string,settings:Settings,extra:Record<string,unknown>={}){
    super(context,id,settings);
    this.node=new AudioWorkletNode(context,`backbin-${id}`,{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[2],processorOptions:{settings,...extra}});
    this.effect(this.node);
  }
  update(s:Settings){super.update(s);this.node.port.postMessage({settings:s});}
  dispose(){
    // Returning false lets the audio thread retire the processor and its buffers.
    this.node.port.postMessage({dispose:true});
    this.node.port.close();
    super.dispose();
  }
}
