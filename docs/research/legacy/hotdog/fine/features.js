// Research reader adapted from experiments/hotdog90/fine/features.mjs.
import {texture} from "./texture.js";
import {descriptor} from "../alt/vote.js";

export function downsample(rgb){
  const out=new Uint8Array(3072);
  for(let y=0;y<96;y+=3)for(let x=0;x<96;x+=3)for(let c=0;c<3;c++){
    let s=0;
    for(let j=0;j<3;j++)for(let i=0;i<3;i++)s+=rgb[288*(y+j)+3*(x+i)+c];
    out[(32*y/3+x/3)*3+c]=Math.round(s/9);
  }
  return out;
}

// Within each intensity band, compare local changes at short and long distances.
// Colors are normalized per pixel to limit the effects of illumination.
export function fineFeatures(rgb){
  if(rgb?.length!==27648)throw Error("Expected 96 × 96 RGB pixels.");
  const out=new Uint8Array(2048);
  out.set(descriptor(downsample(rgb)));
  out.set(texture(rgb),1024);
  const bands=Array.from({length:4},()=>new Float32Array(9216));
  for(let i=0;i<9216;i++){
    const r=rgb[i*3],g=rgb[i*3+1],b=rgb[i*3+2];
    const scale=210/(Math.max(r,g,b)+24);
    bands[0][i]=(r+2*g+b)/4-128;
    bands[1][i]=(r-g)*scale;
    bands[2][i]=(g-b)*scale;
    bands[3][i]=(r-2*g+b)*scale;
  }
  let pos=1536;
  for(const [k,band] of bands.entries())for(const inset of [4,23]){
    const bins=new Float64Array(8*8);
    for(let y=inset;y<96-inset;y++)for(let x=inset;x<96-inset;x++){
      const i=96*y+x,v=band[i];
      const offset=8*Math.max(0,Math.min(7,Math.floor(v/(k===0?28:13)+4)));
      const dx=band[i+1]-band[i-1],dy=band[i+96]-band[i-96];
      const grad=Math.abs(dx)+Math.abs(dy);
      const far=Math.abs(band[i+4]-band[i-4])+Math.abs(band[i+384]-band[i-384]);
      const residual=Math.abs(4*v-band[i+1]-band[i-1]-band[i+96]-band[i-96]);
      bins[offset]++;
      bins[offset+1]+=grad;bins[offset+2]+=far;
      bins[offset+3]+=residual;
      bins[offset+4]+=+(grad>far);
      bins[offset+5]+=+(residual>48);
      bins[offset+6]+=dx*dx-dy*dy;
      bins[offset+7]+=2*dx*dy;
    }
    const clip=x=>Math.max(0,Math.min(255,Math.round(x)));
    for(let p=0;p<64;p+=8){
      const n=bins[p]||1;
      out[pos++]=clip(255*Math.sqrt(bins[p])/(96-2*inset));
      out[pos++]=clip(3*bins[p+1]/n);
      out[pos++]=clip(2*bins[p+2]/n);
      out[pos++]=clip(3*bins[p+3]/n);
      out[pos++]=clip(255*bins[p+4]/n);
      out[pos++]=clip(255*bins[p+5]/n);
      out[pos++]=clip(6*Math.sqrt(Math.hypot(bins[p+6],bins[p+7])/n));
      out[pos++]=clip(128*bins[p+1]/(bins[p+2]+1));
    }
  }
  return out;
}

export function fineScore(weights,rgb){
  const features=fineFeatures(rgb);
  let sum=0;
  for(let i=0;i<weights.length;i+=3){
    const column=weights[i]+((weights[i+1]&7)<<8);
    sum+=((weights[i+1]>>3)-16)*(features[column]<=weights[i+2]?1:-1);
  }
  return sum/64;
}
