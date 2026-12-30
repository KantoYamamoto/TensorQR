// Research reader adapted from experiments/hotdog90/features.mjs.
import {descriptor} from "./alt/vote.js";
import { details } from "./detail.js";
import { texture } from "./texture.js";
// Fixed transforms only. Every fitted parameter lives in the symbol.
export function features(rgb) {
  if(rgb.length!==3072) throw Error("Expected 32 x 32 pixels.");
  const hue = new Float64Array(36);
  const bins = new Float64Array(72);
  const chroma = new Float64Array(100);
  const joint = new Float64Array(256);
  const stats = new Float64Array(120);
  const gray = new Float64Array(1024);
  const small = new Float64Array(12);
  for(let i=0;i<1024;i++){
    const j=i*3, x=i%32, y=i>>5;
    const far=Math.max(Math.abs(x-15.5),Math.abs(y-15.5));
    const r=rgb[j], g=rgb[j+1], b=rgb[j+2];
    const light=(r+2*g+b)/4;
    gray[i]=light;
    const max=Math.max(r,g,b), min=Math.min(r,g,b), c=max-min;
    const h=c===0?0:((max===r?(g-b)/c:max===g?2+(b-r)/c:4+(r-g)/c)+6)%6;
    const value=Math.min(c/48,1);
    hue[Math.floor(h*6)]+=value;
    const pos=far<10?0:36;
    bins[pos+Math.floor(h*3) + (c>80?18:0)] += value;
    const u=r-g, v=g-b;
    const q=n=>Math.max(0,Math.min(9,Math.floor(n/24+4)));
    chroma[q(u)*10+q(v)]++;
    const a=Math.floor(h*4)+(c<20?24:0);
    joint[(c<20?24:Math.min(23,a)) + 32*((light>>6)+(far<10?4:0))]++;
    const rg=u/(max+32),gb=v/(max+32);
    const dy=y?Math.abs(light-gray[i-32]):0,dx=x?Math.abs(light-gray[i-1]):0;
    const f=[rg,gb,(rg-gb)/2,light/255,c/255,Math.max(0,rg),Math.max(0,gb-rg),Math.min(c/96,1),dx/64,dy/64];
    for(let k=0;k<10;k++)for(let zone=0;zone<3;zone++){
      if(far>=16-zone*4)continue;
      const p=zone*40+k*4;
      stats[p]+=f[k]; stats[p+1]+=f[k]*f[k];stats[p+2]+=Math.abs(f[k]);
      stats[p+3]+=+(f[k]>.2);
    }
    if(far<12) {
      small[0]+=Math.max(0,rg);small[1]+=Math.max(0,gb-rg);
      small[2]+=+(rg>.08 && gb>-.1);small[3]+=+(gb>rg+.06);
      small[4]+=+(rg>.2);small[5]+=+(rg<-.03);small[6]+=+(gb<0);
      small[7]+=+(Math.abs(gb-rg)<.08);
      small[8]+=light/255;small[9]+=c/255;small[10]+=dx/64;small[11]+=dy/64;
    }
  }
  for(let i=0;i<stats.length;i+=4) {
    const n=(32-8*Math.floor(i/40))**2;
    for(let k=0;k<4;k++)stats[i+k]/=n;
    stats[i+1]=Math.sqrt(Math.max(0,stats[i+1]-stats[i]**2));
  }
  const root=a=>Array.from(a,x=>Math.sqrt(x/1024));
  return {get g(){return Array.from(descriptor(rgb).slice(0,940),v=>(v-128)/128);},e:details(rgb),...texture(rgb),s:Array.from(small,v=>v/576), h:root(hue), b:root(bins), c:root(chroma),
      l:root(joint), d:Array.from(stats)};
}

export const families=["s","h","b","c","d","hc","bcd","hbcdl","hbs","hbd","s4","s8","t","tp","o","otp","toc","td","bcdt","bcdotp","bctop","shtp","te","bce","tpe","bcte","bcdte","bcotpe","hodte","g","gt","gbcd","gbcdte"];
export function design(f, id) {
  const spec=families[id];
  if(spec==="s4"||spec==="s8")return f.s.slice(0,Number(spec[1]));
  return Array.from(spec).flatMap(key=>f[key]);
}
