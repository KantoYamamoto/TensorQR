// Public reader for the two Objects experiments. The QR supplies all parameters.
// unpack takes the raw QR bytes. classify takes 96 × 96 interleaved RGB.
import {expand as expandConv,check as checkCNN,score as cnnScore} from "./spatial.js";
import {unpack as original,classify as prior,expand} from "./legacy.js";
import {check as checkRep,score as repScore} from "./representation.js";

// experiments/objects90/rethink/model.mjs
function valid(ok){if(!ok)throw Error("Invalid TensorQR Objects code.");}
const decoder=new TextDecoder("utf-8",{fatal:true});
export function unpack(bytes){
  valid(bytes instanceof Uint8Array&&bytes.length>=8&&bytes.length<=666);
  if(bytes[0]!==82){
    const legacy=original(expand(bytes));
    return {name:legacy.name,description:legacy.description,legacy};
  }
  const code=bytes[1],len=bytes[2],pair=!!(code&2),average=!!(code&4);
  valid(code<8&&len>0&&len<=32&&len+5<bytes.length);
  const name=decoder.decode(bytes.subarray(3,len+3));
  valid(name&&name.trim()===name&&!/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(name));
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const cut=view.getInt16(len+3,true)/64;
  let at=len+5,alpha=0;
  const blocks=[];
  if(pair){
    valid(at+6<bytes.length);
    const n=view.getUint16(at,true);
    alpha=view.getFloat32(at+2,true);
    at+=6;
    valid(n>0&&at+n<bytes.length&&alpha>0&&alpha<1e5);
    blocks.push({data:bytes.subarray(at,at+n),cnn:false});
    at+=n;
  }
  blocks.push({data:bytes.subarray(at),cnn:!!(code&1)});
  for(const b of blocks){
    if(b.cnn)b.data=expandConv(b.data);
    (b.cnn?checkCNN:checkRep)(b.data);
  }
  const desc=blocks.map(b=>b.cnn?"Spatial CNN":"Linear").join(" + ");
  return {name,description:desc+(average?" · 5 views":""),blocks,cut,alpha,average};
}
// Shift the observation window by 4% of the original width. Reflect edges.
function shift(rgb,dx,dy){
  const out=new Uint8Array(27648);
  const edge=i=>Math.min(Math.abs(i),190-i);
  for(let y=0;y<96;y++)for(let x=0;x<96;x++){
    const p=3*(edge(y+dy)*96+edge(x+dx)),j=3*(y*96+x);
    out[j]=rgb[p];out[j+1]=rgb[p+1];out[j+2]=rgb[p+2];
  }
  return out;
}
const offsets=[[0,0],[-4,0],[4,0],[0,-4],[0,4]];
export function classify(model,rgb){
  valid(rgb?.length===27648);
  if(model.legacy)return prior(model.legacy,rgb);
  const inputs=model.average?offsets.map(([x,y])=>x||y?shift(rgb,x,y):rgb):[rgb];
  const raw=model.blocks.map(b=>{
    let sum=0;
    for(const image of inputs)sum+=(b.cnn?cnnScore:repScore)(b.data,image);
    return sum/inputs.length;
  });
  const score=raw[0]+model.alpha*(raw[1]??0);
  valid(Number.isFinite(score));
  const index=+(score>model.cut);
  return {label:(index?"":"not ")+model.name,index,score};
}
