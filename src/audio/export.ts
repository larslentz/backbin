import {OUTPUT_CEILING,clampOutputSample} from './output-ceiling';

export function download(blob:Blob,name:string){
  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
/** 24-bit little-endian PCM, interleaved stereo, no lossy intermediate. */
export function wav24(buffer:AudioBuffer):Blob{
  const channels=buffer.numberOfChannels,bytes=buffer.length*channels*3;
  const raw=new ArrayBuffer(44+bytes),v=new DataView(raw);
  const str=(p:number,s:string)=>{for(let i=0;i<s.length;i++)v.setUint8(p+i,s.charCodeAt(i));};
  str(0,'RIFF');v.setUint32(4,36+bytes,true);str(8,'WAVE');str(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,channels,true);v.setUint32(24,buffer.sampleRate,true);v.setUint32(28,buffer.sampleRate*channels*3,true);v.setUint16(32,channels*3,true);v.setUint16(34,24,true);str(36,'data');v.setUint32(40,bytes,true);
  const data=Array.from({length:channels},(_,i)=>buffer.getChannelData(i));let p=44;
  for(let i=0;i<buffer.length;i++)for(let c=0;c<channels;c++){const x=clampOutputSample(data[c][i]),n=Math.round(x*(x<0?8388608:8388607));v.setUint8(p++,n&255);v.setUint8(p++,(n>>8)&255);v.setUint8(p++,(n>>16)&255);}
  return new Blob([raw],{type:'audio/wav'});
}
export async function mp3(buffer:AudioBuffer,onProgress:(n:number)=>void):Promise<Blob>{
  const {Mp3Encoder}=await import('@breezystack/lamejs');
  const left=buffer.getChannelData(0),right=buffer.getChannelData(Math.min(1,buffer.numberOfChannels-1));
  const decoder=new OfflineAudioContext(1,1,buffer.sampleRate);
  let gain=1,lastPeak=0;
  for(let attempt=0;attempt<4;attempt++){
    const encoder=new Mp3Encoder(2,buffer.sampleRate,320),parts:Uint8Array<ArrayBuffer>[]=[];
    for(let i=0;i<buffer.length;i+=1152){
      const l=new Int16Array(Math.min(1152,buffer.length-i)),r=new Int16Array(l.length);
      for(let j=0;j<l.length;j++){l[j]=clampOutputSample(left[i+j]*gain)*32767;r[j]=clampOutputSample(right[i+j]*gain)*32767;}
      const bytes=encoder.encodeBuffer(l,r);if(bytes.length)parts.push(new Uint8Array(bytes));
      if(i%(1152*60)===0){onProgress((attempt+i/buffer.length)/4);await new Promise(resolve=>setTimeout(resolve,0));}
    }
    const end=encoder.flush();if(end.length)parts.push(new Uint8Array(end));
    const encoded=new Blob(parts,{type:'audio/mpeg'});
    const decoded=await decoder.decodeAudioData(await encoded.arrayBuffer());
    let peak=0;
    for(let ch=0;ch<decoded.numberOfChannels;ch++){
      const samples=decoded.getChannelData(ch);
      for(let i=0;i<samples.length;i++)peak=Math.max(peak,Math.abs(samples[i]));
    }
    lastPeak=peak;
    if(peak<=OUTPUT_CEILING){onProgress(1);return encoded;}
    gain*=OUTPUT_CEILING/peak*.999;
  }
  throw Error(`Could not keep the decoded MP3 within the output ceiling (decoded peak ${lastPeak.toFixed(4)}).`);
}
