// Research reader adapted from experiments/hotdog90/model.mjs.
import {fineScore} from "./fine/features.js";
import {voteScore} from "./alt/vote.js";
import {decodeCNN,scoreCNN} from "./cnn/model.js";
import {design,features,families} from "./features.js";

// H6–H9 binary layouts. Everything after the header is model data, never code.
const widths=[2,3,4,6,8];
const decoder=new TextDecoder("utf-8",{fatal:true});
const fh=features(new Uint8Array(3072));
function check(v){if(!v)throw new Error("Unsupported or damaged classifier QR.");}

export function unpack(bytes){
  check(bytes instanceof Uint8Array&&bytes.length<=666&&bytes.length>6);
  check(bytes[0]===72 && (bytes[1]===57||bytes[1]===56||bytes[1]===55||bytes[1]===54) && bytes[3]<=32 && bytes[3]>0);
  const fine=bytes[1]===54;
  if(fine)check(bytes[2]===126);
  const hasCNN=bytes[2]>=128;
  let code=bytes[2]&127;
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  let at=bytes[3]+6;
  check(bytes.length>at);
  const name=decoder.decode(bytes.subarray(4,at-2));
  check(name.length>0&&name===name.trim()&&!/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(name));
  const cut=view.getInt16(at-2,true)/(hasCNN?4096:64);
  let linear,cnn,votes,alpha=1;
  const blend=bytes[1]===55;
  if(blend){
    const n=3*bytes[at++];
    check(n>0&&at+4+n<bytes.length);
    alpha=view.getFloat32(at,true);
    check(alpha>0&&alpha<1e6);
    at+=4;
    votes=bytes.slice(at,at+n);
    at+=n;
  } else if(code===126){
    check((fine||bytes[1]===56)&&!hasCNN&&(bytes.length-at)%3===0);
    return {name,full:true,fine,votes:bytes.slice(at),cut,alpha:1,description:fine?"96 × 96 boosted trees":"Boosted trees"};
  }
  if(code===125){code=bytes[at++];check(code>=125);}
  else if(code===127){check(hasCNN);code=-1;}
  if(code!==-1){
    const id=Math.floor(code/5),bits=widths[code%5];
    check(id<families.length);
    const weights=new Int16Array(design(fh,id).length);
    let p=0;
    check(at+Math.ceil(bits*weights.length/8)<=bytes.length);
    for(let i=0;i<weights.length;i++){
      let v=0;
      for(let b=0;b<bits;b++,p++) v|=((bytes[at+(p>>3)]>>(p&7))&1)<<b;
      weights[i]=v-(1<<(bits-1));
    }
    if(p&7)check(bytes[at+(p>>3)]>>(p&7)===0);
    at+=Math.ceil(p/8);
    linear={id,weights,bits};
    if(hasCNN) {
      check(!blend&&at+4<bytes.length);
      alpha=view.getFloat32(at,true);
      check(alpha>0&&alpha<1e6);
      at+=4;
    }
  }
  if(hasCNN)cnn=decodeCNN(bytes.subarray(at));
  else check(linear&&at===bytes.length);
  const description=[votes&&"Boosted trees",cnn&&("CNN · "+cnn.width+" channels"),linear&&(linear.bits+"-bit linear")].filter(Boolean).join(" + ");
  return {name,cut,linear,cnn,alpha,votes,description,full:bytes[1]!==57};
}

function scoreLinear(f,linear){
  const input=design(f,linear.id);
  let score=0;
  for(let i=0;i<input.length;i++)score+=input[i]*linear.weights[i];
  return score;
}
export function classify(model,rgb) {
  const neural=model.cnn?scoreCNN(model.cnn,rgb):0;
  const linear=model.linear?scoreLinear(features(rgb),model.linear):0;
  const score=model.votes ? (model.fine?fineScore:voteScore)(model.votes,rgb)+model.alpha*(neural+linear)
    : neural+model.alpha*linear;
  const index=+(score>model.cut);
  return {score,index,label:(index?"":"not ")+model.name};
}
