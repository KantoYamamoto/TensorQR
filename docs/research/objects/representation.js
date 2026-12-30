import {shape} from "./shape.js";
import {fineFeatures} from "../legacy/hotdog/fine/features.js";

// experiments/objects90/rethink/representation/descriptor.mjs
// Fold mirrored cells. Local luminance patterns, gradients and chromaticity
// share the same spatial pyramid. Apply a square root per histogram bin.
const N=96;
const lbp=Uint8Array.from({length:256},(_,bits)=>{
 let count=0,transitions=0;
 for(let b=0;b<8;b++){
   count+=(bits>>b)&1;
   transitions+=((bits>>b)^(bits>>((b+1)%8)))&1;
 }
 return transitions>2?9:count;
});
function orientation(a,b){
 const x=Math.abs(a), y=Math.abs(b);
 const d=x>=y?2*y/(x||1):4-2*x/y;
 return Math.round(a*b<0 ? 8-d : d)&7;
}
// 32 cells × 64 channels, including local directional consistency and
// curvature. Normalization is image-only, with no learned codebook.
function histogram(rgb){
 if(rgb?.length!==27648)throw Error("Expected 96 × 96 pixels");
 const p=new Uint16Array(N*N),out=new Uint8Array(2048);
 for(let i=0;i<p.length;i++)p[i]=(rgb[3*i]+2*rgb[3*i+1]+rgb[3*i+2])>>2;
 const hist=new Float64Array(2048), totals=new Float64Array(32);
 for(let y=3;y<N-3;y++)for(let x=3;x<N-3;x++){
   const i=N*y+x,v=p[i],sign=x<48?1:-1,xf=x<48?x:95-x;
   const cell=4*Math.floor(y/12)+Math.floor(xf/12);
   const base=cell*64;totals[cell]++;
   const a=sign*(p[i+1]-p[i-1]),b=p[i+N]-p[i-N];
   const c=sign*(p[i+3]-p[i-3]),d=p[i+3*N]-p[i-3*N];
   const near=Math.min(Math.hypot(a,b),120);
   const far=Math.min(Math.hypot(c,d),120);
   hist[base+orientation(a,b)] += near;
   hist[base+8+orientation(c,d)] += far;
   // Directions of second differences separate ridges and edges.
   const xx=p[i+3]+p[i-3]-2*v,yy=p[i+288]+p[i-288]-2*v;
   const xy=sign*(p[i+291]+p[i-291]-p[i+285]-p[i-285])/2;
   hist[base+16+orientation(xx-yy,xy)] += Math.min(120,Math.hypot(xx-yy,xy));
   const contrast=near+far,edge=contrast>20;
   hist[base+24+(edge?4:0)+(near>far?2:0)+(a*c+b*d>0?1:0)]++;
   const z=v+2;
   const bits=(p[i-97]>z)|((p[i-96]>z)<<1)|((p[i-95]>z)<<2)|((p[i+1]>z)<<3)
     |((p[i+97]>z)<<4)|((p[i+96]>z)<<5)|((p[i+95]>z)<<6)|((p[i-1]>z)<<7);
   hist[base+32+lbp[bits]]++;
   hist[base+42+Math.floor(v*6/256)]++;
   const r=rgb[3*i],g=rgb[3*i+1],blue=rgb[3*i+2];
   const hi=Math.max(r,g,blue),lo=Math.min(r,g,blue),sat=hi-lo;
   const hue=sat===0?0:((hi===r?(g-blue)/sat:hi===g?2+(blue-r)/sat:4+(r-g)/sat)+6)%6;
   const idx=sat<12+.05*hi?12+(v>>6):Math.floor(2*hue);
   hist[base+48+idx]++;
 }
 for(let i=0;i<2048;i+=64){
   const n=totals[i>>6];
   for(let j=0;j<24;j+=8){
     let mass=5*n;
     for(let k=0;k<8;k++)mass+=hist[i+j+k];
     for(let k=0;k<8;k++)out[i+j+k]=Math.round(255*Math.sqrt(hist[i+j+k]/mass));
   }
   for(let k=24;k<64;k++)out[i+k]=Math.round(255*Math.sqrt(hist[i+k]/n));
 }
 return out;
}

// A second spatial layout pools over broad, overlapping blocks and rings.
// The mean and spatial standard deviation use no learned centroids.
const groups=Array.from({length:16},(_,k)=>{
 const ids=[];
 for(let y=0;y<8;y++)for(let x=0;x<4;x++){
  const r2=(7-2*x)**2+(7-2*y)**2;
  const keep=k===0 || (k===1 && r2<26) || (k===2 && r2>=26)
    || (k===3 && x>=2) || (k===4 && x<2)
    || (k===5 && r2<10) || (k===6 && r2>=10 && r2<38)
    || (k===7 && r2>=38) || (k>=8 && k<12 && Math.floor(y/2)===k-8)
    || (k>=12 && Math.floor(y/2)===k-12 && x>=2);
  if(keep)ids.push((y*4+x)*64);
 }
 return ids;
});
function pooled(hist){
 const out=new Uint8Array(2048);
 let p=0;
 for(const group of groups)for(let j=0;j<64;j++){
   let s=0,v=0;
   for(const id of group){const x=hist[id+j];s+=x;v+=x*x;}
   const m=s/group.length;
   out[p++]=Math.round(m);
   out[p++]=Math.round(2*Math.sqrt(Math.max(0,v/group.length-m*m)));
 }
 return out;
}

// experiments/objects90/rethink/representation/model.mjs
// Bank order is part of the data format. No fitted numbers live here.
const banks=[[0],[1],[2],[0,1],[0,2],[1,2],[3],[0,3]];
function ensure(ok){if(!ok)throw Error("Invalid representation model");}
function decode(bytes){
 ensure(bytes instanceof Uint8Array&&bytes.length>=3&&bytes.length<=655);
 const family=bytes[0]&7, type=bytes[0]>>3;
 ensure(family<banks.length&&type<=3);
 const q=new Int8Array(2048*banks[family].length);
 let p=8,prev=-1;
 function read(n){
   ensure(p+n<=bytes.length*8);
   let value=0;
   for(let i=0;i<n;i++,p++)value|=((bytes[p>>3]>>(p&7))&1)<<i;
   return value;
 }
 if(type===0){
   ensure(bytes.length%2===1);
   while(p<bytes.length*8){
     const col=read(12),weight=read(4)-8;
     ensure(col>prev&&col<q.length&&weight!==0);
     prev=col;q[col]=weight;
   }
 } else if(type===2){
   ensure(q.length===2048);
   for(let i=0;i<q.length;i+=3){
     const n=Math.min(3,q.length-i);
     let value=read(n===3?7:5);
     ensure(value<5**n);
     for(let j=0;j<n;j++){
       q[i+j]=value%5-2;
       value=Math.floor(value/5);
     }
   }
 }else{
   const count=read(12),k=read(3);
   ensure(count>=1&&count<=q.length);
   for(let i=0;i<count;i++){
     let run=0;
     while(read(1))run++;
     const col=prev+1+(run<<k)+read(k);
     const weight=type===1?read(4)-8:(read(1)?1:-1);
     ensure(col<q.length&&weight!==0);
     q[col]=weight;prev=col;
   }
 }
 ensure(bytes.length*8-p<8&&read(bytes.length*8-p)===0);
 return {family,q};
}
export function check(bytes){decode(bytes);}
export function score(bytes,rgb,cache=[]){
 const {family,q}=decode(bytes);
 let sum=0;
 for(const [b,id] of banks[family].entries()){
  const x=cache[id]??=(id===3?pooled(cache[2]??=histogram(rgb)):[fineFeatures,shape,histogram][id](rgb));
  for(let j=0;j<2048;j++)sum+=q[b*2048+j]*(x[j]-96);
 }
 return sum/64;
}
