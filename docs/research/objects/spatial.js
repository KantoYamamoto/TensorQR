// experiments/objects90/rethink/conv/codec.mjs
// Reversible rANS for the seven signed quantization levels. The first
// header byte uses bit 7 for compression. Bit 2 of the second header byte
// omits the chromatic kernels only when every one of them is exactly zero.
const cdf=[0,3,9,23,41,55,61,64];
const digits=Array.from({length:64},(_,i)=>cdf.findIndex(n=>n>i)-1);
const requireValid=ok=>{if(!ok)throw Error("Invalid compact spatial CNN");};
function info(bytes){
  const a=(bytes[0]>>4)&7,b=bytes[0]&15;
  const count=135*a+9*a*b+9*b;
  const start=2+4*(a+b+1);
  const end=start+Math.ceil(3*count/8);
  return {a,b,count,start,end};
}
const chroma=(j,a)=>j<135*a&&j%15>=12;
export function expand(bytes){
  if(!(bytes[0]&128))return bytes;
  const {a,b,start,end,count}=info(bytes);
  requireValid(a>=2&&b>=2&&bytes[1]<8&&end<=655&&bytes.length<end&&bytes.length>start&&bytes[start]!==0);
  const gray=(bytes[1]&4)!==0;
  const result=new Uint8Array(end);
  result.set(bytes.subarray(0,start));
  result[0]&=127;
  result[1]&=3;
  let x=0n;
  for(let j=start;j<bytes.length;j++)x=(x<<8n)+BigInt(bytes[j]);
  for(let j=count-1;j>=0;j--){
    let v=3;
    if(!gray||!chroma(j,a)){
      const slot=Number(x&63n);
      v=digits[slot];
      x=(x>>6n)*BigInt(cdf[v+1]-cdf[v])+BigInt(slot-cdf[v]);
    }
    const p=start+(3*j>>3),val=v<<(3*j&7);
    result[p]|=val&255;
    if(val>=256)result[p+1]|=val>>8;
  }
  requireValid(x===256n);
  return result;
}

// experiments/objects90/rethink/conv/features.mjs
// 12 × 12 oriented gradient histograms and local color/contrast summaries.
// No learned constants. Both training and QR inference use this routine.
const lut=new Float32Array(511*511);
for(let gy=-255;gy<=255;gy++)for(let gx=-255;gx<=255;gx++){
  const a=Math.atan2(gy,gx)*(8/Math.PI);
  lut[(gy+255)*511+gx+255]=a<0?a+8:a;
}
const clamp=x=>Math.min(1,Math.max(-1,x));
function features(rgb){
  if(rgb?.length!==27648)throw Error("Expected a 96 × 96 RGB image");
  const lum=new Uint8Array(9216);
  for(let p=0;p<9216;p++){
    const j=p*3;
    lum[p]=(rgb[j]+2*rgb[j+1]+rgb[j+2]+2)>>2;
  }
  const cells=new Float32Array(12*12*15);
  for(let y=0;y<12;y++)for(let x=0;x<12;x++){
    const off=(12*y+x)*15;
    let mag=0,avg=0,dx=0,dy=0,rg=0,gb=0,chroma=0;
    for(let j=0;j<8;j++)for(let i=0;i<8;i++){
      const xx=8*x+i, yy=8*y+j, p=96*yy+xx;
      const a=lum[p+(xx<94?2:0)]-lum[p-(xx>=2?2:0)];
      const b=lum[p+(yy<94?192:0)]-lum[p-(yy>=2?192:0)];
      const angle=lut[(b+255)*511+a+255], bin=Math.floor(angle);
      const frac=angle-bin;
      const m=Math.sqrt(a*a+b*b);
      cells[off+(bin&7)]+=m*(1-frac);
      cells[off+((bin+1)&7)]+=m*frac;
      mag+=m;avg+=lum[p];dx+=a;dy+=b;
      const q=p*3,r=rgb[q],g=rgb[q+1],blue=rgb[q+2];
      rg+=r-g;gb+=g-blue;chroma+=Math.max(r,g,blue)-Math.min(r,g,blue);
    }
    const scale=1/(mag+256);
    for(let k=0;k<8;k++)cells[off+k]=Math.sqrt(cells[off+k]*scale)-.25;
    cells[off+8]=Math.min(1,Math.log1p(mag/640)*.6)-.65;
    cells[off+9]=avg/8192-1;
    cells[off+10]=dx*scale;
    cells[off+11]=dy*scale;
    cells[off+12]=clamp(rg/4096);
    cells[off+13]=clamp(gb/4096);
    cells[off+14]=chroma/8192-.35;
  }
  return cells;
}

// experiments/objects90/rethink/conv/model.mjs
// Fixed spatial feature map followed by either a linear control or a 2D CNN.
// All coefficients, channel scales and biases are carried in the byte stream.

const layouts={
  0:[[],[1]],
  1:[[],[1],[0,3,0],[1,3,0],[0,0,3],[1,0,3],[0,-3,0],[1,-3,0],[0,0,-3],[1,0,-3]],
  2:[[],[1],[0,0,0,90],[1,0,0,90],[0,0,0,102],[1,0,0,102]],
  3:[[]]
};
function viewFeatures(rgb,[flip=0,dx=0,dy=0,side=96]){
  if(!flip&&!dx&&!dy&&side===96)return features(rgb);
  const shifted=new Uint8Array(27648);
  const coord=(x,offset)=>{
    const p=Math.floor((x-47.5)*side/96+48+offset);
    return Math.min(Math.abs(p),190-p);
  };
  for(let y=0;y<96;y++)for(let x=0;x<96;x++){
    const src=3*(coord(flip?95-x:x,dx)+96*coord(y,dy));
    const dst=3*(x+96*y);
    for(let j=0;j<3;j++)shifted[dst+j]=rgb[src+j];
  }
  return features(shifted);
}
const valid=ok=>{if(!ok)throw Error("Invalid spatial classifier");};
function ranges(a,b){
  const j=135*a,k=j+9*a*b,p=k+9*b;
  return {j,k,p,n:a+b+1,start:i=>i<a?135*i:i<a+b?j+(i-a)*9*a:i===a+b?k:p};
}
function decode(bytes){
  valid(bytes instanceof Uint8Array && bytes.length<=655 && bytes.length>=10 && bytes[1]<4);
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const mode=bytes[1],a=bytes[0]>>4,b=bytes[0]&15;
  if(!bytes[0]){
    valid(bytes.length===550);
    const scale=view.getFloat32(2,true),bias=view.getFloat32(6,true);
    valid(scale>0&&scale<64&&Math.abs(bias)<512);
    return {mode,a,w:Float32Array.from(bytes.subarray(10),v=>(v-128)*scale),bias};
  }
  valid(a>=2&&b>=2);
  const {p,n,start}=ranges(a,b);
  const offset=2+4*n;
  valid(bytes.length===offset+Math.ceil(p*3/8));
  const w=new Float32Array(n+p);
  for(let i=0;i<n;i++){
    const scale=view.getUint16(2+4*i,true)/32768;
    valid(scale>0);
    w[p+i]=view.getInt16(4+4*i,true)/4096;
    for(let t=start(i);t<start(i+1);t++){
      const ptr=offset+(3*t>>3),bits=(bytes[ptr]|(bytes[ptr+1]<<8))>>(3*t&7);
      valid((bits&7)<7);
      w[t]=((bits&7)-3)*scale;
    }
  }
  if(p*3%8)valid(bytes.at(-1)>>(p*3%8)===0);
  return {mode,a,b,w};
}
export function check(bytes){decode(bytes);}
function pooled(input){
  const f=new Float32Array(540);
  for(let y=0;y<12;y++)for(let x=0;x<12;x++)for(let i=0;i<15;i++)
    f[15*(6*(y>>1)+(x>>1))+i]+=.25*input[15*(12*y+x)+i];
  return f;
}
function layer(size,inCh,outCh,x,w,kernel,bias){
  const stride=size+2,half=size>>1;
  const padded=new Float32Array(stride*stride*inCh);
  for(let y=0;y<size;y++)padded.set(x.subarray(y*size*inCh,(y+1)*size*inCh),((y+1)*stride+1)*inCh);
  const out=new Float32Array(half*half*outCh);
  for(let y=0;y<half;y++)for(let x=0;x<half;x++)for(let o=0;o<outCh;o++){
    let peak=-Infinity;
    for(let i=0;i<2;i++)for(let j=0;j<2;j++){
      let v=w[bias+o],t=kernel+9*inCh*o;
      for(let k=0;k<3;k++){
        const start=((y*2+i+k)*stride+x*2+j)*inCh;
        for(let c=0;c<3*inCh;c++)v+=w[t++]*padded[start+c];
      }
      peak=Math.max(peak,v);
    }
    out[(y*half+x)*outCh+o]=peak>0?peak:.12*peak;
  }
  return out;
}
function predict(model,input){
  const {a,b,w}=model;
  if(!a){
    const x=pooled(input);
    let z=model.bias;
    for(let i=0;i<540;i++)z+=w[i]*x[i];
    return z/4;
  }
  const {j,k,p}=ranges(a,b);
  const first=layer(12,15,a,input,w,0,p);
  const last=layer(6,a,b,first,w,j,p+a);
  let z=w[p+a+b];
  for(let i=0;i<last.length;i++)z+=last[i]*w[k+i];
  return z/4;
}
export function score(bytes,rgb){
  const model=decode(bytes);
  const views=layouts[model.mode];
  let sum=0;
  for(const v of views)sum+=predict(model,viewFeatures(rgb,v));
  return sum/views.length;
}
