// Original Objects codes, including their losslessly compacted variants.
import {decodeCNN,scoreCNN} from "../legacy/hotdog/cnn/model.js";
import {downsample,fineFeatures} from "../legacy/hotdog/fine/features.js";
import {shape} from "./shape.js";

// experiments/objects90/model.mjs
// The QR stores a small data record, with no URL, class lookup or executable code.

const formats=["votes","linear","cnn","votes+linear","votes+cnn","linear+cnn"];
const labels={votes:"Boosted trees",linear:"4-bit linear",cnn:"Tiny CNN"};
const text=new TextDecoder("utf-8",{fatal:true});
function check(condition){if(!condition)throw Error("Use a valid TensorQR Objects code.");}
function cutoffScale(kind){return kind.startsWith("cnn")?4096:64;}
export function unpack(bytes){
  check(bytes instanceof Uint8Array&&bytes.length>=8&&bytes.length<=666&&bytes[0]===79);
  const kind=formats[bytes[1]-48],len=bytes[2]&63,hue=!!(bytes[2]&64);
  check(kind&&!(bytes[2]&128)&&len>=1&&len<=32&&bytes.length>5+len);
  check(!hue||kind.startsWith("votes"));
  const name=text.decode(bytes.subarray(3,3+len));
  check(name===name.trim()&&name&&!/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(name));
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const cut=view.getInt16(3+len,true)/cutoffScale(kind);
  const parts=kind.split("+");
  let offset=5+len,alpha=1,n=bytes.length-offset;
  if(parts.length>1){
    check(bytes.length>offset+7);
    n=view.getUint16(offset,true);
    alpha=view.getFloat32(offset+2,true);
    offset+=6;
    check(n>0&&offset+n<bytes.length&&alpha>0&&alpha<1e6);
  }
  const components=parts.map((part,i)=>{
    const payload=i?bytes.subarray(offset+n):bytes.subarray(offset,offset+n);
    if(part==="cnn")return {cnn:decodeCNN(payload)};
    if(part==="linear"){checkLinear(payload);return {linear:payload};}
    check(payload.length>0&&payload.length%3===0);
    for(let j=1;j<payload.length;j+=3)check((payload[j]>>4)!==8);
    return {votes:payload};
  });
  return {name,description:parts.map(k=>labels[k]).join(" + "),hue,cut,components,alpha};
}

export function classify(model,rgb){
  check(rgb?.length===27648);
  const scores=model.components.map(m=>m.cnn?scoreCNN(m.cnn,downsample(rgb)):
    m.linear?linearScore(m.linear,rgb):voteScore(m.votes,features(rgb,model.hue)));
  const score=scores[0]+model.alpha*(scores[1]??0);
  check(Number.isFinite(score));
  const index=+(score>model.cut);
  return {score,index,label:(index?"":"not ")+model.name};
}

// experiments/objects90/rethink/compact.mjs
// Keep the original label, cutoff, blend multiplier and all learned parameters.
// Only the integer encoding of the sparse terms changes.

function ensure(ok){if(!ok)throw Error("Invalid compact QR.");}
export function expand(bytes){
  if(bytes[0]!==67)return bytes;
  const kind=bytes[1]-48;
  ensure((kind===1||kind===3||kind===5)&&bytes.length>=8&&bytes.length<=666);
  const header=(bytes[2]&63)+5;
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const count=kind===1?0:view.getUint16(header,true);
  const start=header+(kind===1?0:6)+(kind===3?count:0);
  const end=kind===5?start+count:bytes.length;
  ensure(start<end&&end<=bytes.length);
  const terms=bytes.subarray(start,end);
  const packed=restoreLinear(terms);
  const length=bytes.length+packed.length-terms.length;
  ensure(length<=666);
  const out=new Uint8Array(length);
  out.set(bytes.subarray(0,start));
  out.set(packed,start);
  out.set(bytes.subarray(end),start+packed.length);
  out[0]=79;
  if(kind===5)new DataView(out.buffer).setUint16(header,packed.length,true);
  return out;
}

// experiments/objects90/rethink/representation/codec.mjs
// Lossless codec for the original 12-bit column + signed 4-bit coefficient
// pairs. All data needed to restore the original sequence is in the payload.
function valid(ok){if(!ok)throw Error("Invalid compact linear model.");}
function restoreLinear(bytes){
  valid(bytes instanceof Uint8Array && bytes.length>=3 && bytes.length<=655);
  let p=0;
  function read(n){
    valid(p+n<=bytes.length*8);
    let x=0;
    for(let i=0;i<n;i++,p++)x|=((bytes[p>>3]>>(p&7))&1)<<i;
    return x;
  }
  const count=read(9),k=read(4),high=read(1),mode=read(2);
  valid(count>=1&&count<=327&&k<=12);
  const out=new Uint8Array(count*2);
  let previous=high?2047:-1;
  for(let i=0;i<count;i++){
    let run=0;
    while(read(1))run++;
    const id=previous+1+(run<<k)+read(k);
    valid(id<4096);
    let weight;
    if(mode===0){
      const word=read(4);
      weight=word>=8?word-16:word;
    }else{
      const sign=read(1)?-1:1;
      let magnitude=1;
      if(mode===1){while(magnitude<8 && read(1))magnitude++;}
      else magnitude+=read(mode-1);
      weight=sign*magnitude;
    }
    valid(weight!==0&&weight<=7);
    out[2*i]=id&255;
    out[2*i+1]=(id>>8)|((weight&15)<<4);
    previous=id;
  }
  valid(bytes.length*8-p<8&&read(bytes.length*8-p)===0);
  return out;
}

// experiments/objects90/linear/model.mjs
// Each little-endian record stores a 12-bit feature index and a signed
// 4-bit coefficient. The outer QR payload supplies the decision threshold.
function checkLinear(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length<2 || bytes.length>654 || bytes.length%2) {
    throw Error("Invalid linear classifier length.");
  }
  let previous=-1;
  for(let i=0;i<bytes.length;i+=2){
    const j=bytes[i]+256*(bytes[i+1]&15);
    if(j<=previous || !(bytes[i+1]>>4))throw Error("Invalid linear classifier entry.");
    previous=j;
  }
}
function linearScore(bytes, rgb) {
  checkLinear(bytes);
  let fine,geometry,sum=0;
  for(let i=0;i<bytes.length;i+=2){
    const j=bytes[i]+256*(bytes[i+1]&15);
    const w=(bytes[i+1]<<24)>>28;
    const x=j<2048 ? (fine??=fineFeatures(rgb))[j] : (geometry??=shape(rgb))[j-2048];
    sum+=(x-96)*w;
  }
  return sum/64;
}

// experiments/objects90/votes.mjs
function features(rgb,hue=false){
  const x=new Uint8Array(4096);
  x.set(fineFeatures(rgb));
  x.set(hue?color(rgb):shape(rgb),2048);
  return x;
}
// A rule is a 12-bit feature number, 4-bit signed weight and an 8-bit split.
function voteScore(votes,x){
  let sum=0;
  for(let i=0;i<votes.length;i+=3){
    const k=votes[i]+((votes[i+1]&15)<<8);
    const w=(votes[i+1]>>4)-8;
    sum+=(x[k]<=votes[i+2]?1:-1)*w;
  }
  return sum/64;
}

// experiments/objects90/color.mjs
// Summarize hue, chroma and the shape of similarly colored regions. Each
// 32-bin histogram stores moments in concentric crops at two resolutions.
function color(rgb){
  const side=96;
  const out=new Uint8ClampedArray(2048);
  let off=0;
  for(const step of [1,3]){
    const n=side/step;
    const bands=Array.from({length:4},()=>new Float64Array(32*10));
    for(let y=0;y<n;y++)for(let x=0;x<n;x++){
      let r=0,g=0,b=0;
      for(let j=0;j<step;j++)for(let k=0;k<step;k++){
        const p=3*(side*(y*step+j)+x*step+k);
        r+=rgb[p];g+=rgb[p+1];b+=rgb[p+2];
      }
      const max=Math.max(r,g,b),c=max-Math.min(r,g,b);
      const h=c===0?0:((max===r?(g-b)/c:max===g?2+(b-r)/c:4+(r-g)/c)+6)%6;
      const sat=c/(max+step*step*20),v=max/(255*step*step);
      const u=2*(x+.5)/n-1,w=2*(y+.5)/n-1;
      const radius=Math.max(Math.abs(u),Math.abs(w));
      const bucket=sat<.16?24+Math.min(7,Math.floor(v*8)):Math.floor(h*4)%24;
      const bucket2=sat<.3?24+Math.min(7,Math.floor(sat*26)):Math.floor(h*4+.5)%24;
      for(let k=0;k<4;k++){
        if(k%2&&radius>.57)continue;
        const row=bands[k],i=10*(k<2?bucket:bucket2);
        row[i]++;row[i+1]+=v;row[i+2]+=sat;row[i+3]+=u;row[i+4]+=w;
        row[i+5]+=u*u;row[i+6]+=w*w;row[i+7]+=u*w;row[i+8]+=v*v;row[i+9]+=sat*sat;
      }
    }
    for(const row of bands)for(let p=0;p<320;p+=10){
      const count=row[p]||1,x=row[p+3]/count,y=row[p+4]/count;
      const a=row[p+5]/count-x*x,b=row[p+6]/count-y*y,d=row[p+7]/count-x*y;
      const v=row[p+1]/count,s=row[p+2]/count;
      out[off++]=800*Math.sqrt(row[p])/n;
      out[off++]=255*v;
      out[off++]=255*s;
      out[off++]=195*Math.hypot(x,y);
      out[off++]=260*(a+b);
      out[off++]=255*Math.hypot(a-b,2*d)/(a+b+.001);
      out[off++]=700*Math.sqrt(Math.max(0,row[p+8]/count-v*v));
      out[off++]=700*Math.sqrt(Math.max(0,row[p+9]/count-s*s));
    }
  }
  return new Uint8Array(out.buffer);
}
