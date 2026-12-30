// Research reader adapted from experiments/hotdog90/alt/vote.mjs.
// Fixed feature bank for a boosted classifier. No fitted data in the descriptor.
export function descriptor(rgb) {
  if (rgb?.length !== 3072) throw Error("Expected 32 × 32 RGB pixels.");
  const out=[];
  const clamp=v=>Math.min(255,Math.max(0,Math.round(v)));
  const channels=Array.from({length:10},()=>new Float32Array(1024));
  for(let i=0;i<1024;i++) {
    const r=rgb[i*3],g=rgb[i*3+1],b=rgb[i*3+2], hi=Math.max(r,g,b);
    const u=220*(r-g)/(hi+16),v=220*(g-b)/(hi+16);
    channels[0][i]=(r+g*2+b)/4-128;
    channels[1][i]=u;
    channels[2][i]=v;
    channels[3][i]=u-v;
    channels[4][i]=2*u-v;
    channels[5][i]=2*v-u;
    channels[6][i]=(r-g)*1.4;
    channels[7][i]=r-2*g+b;
    channels[8][i]=Math.max(r,g,b)-Math.min(r,g,b)-64;
    channels[9][i]=220*(r-b)/(hi+16)-50;
  }
  // For each channel, collect 47 features in each of two centered windows.
  // The first 11 describe the distribution, then six per intensity band
  // describe the shape and texture of pixels belonging to that band.
  for(const ch of channels) {
    for(const inset of [0,7]) {
      const bins=new Int32Array(256);
      const moments=new Float64Array(6*8);
      const n=(32-2*inset)**2;
      let sum=0,sq=0;
      for(let y=inset;y<32-inset;y++)for(let x=inset;x<32-inset;x++){
        const p=x+32*y,z=ch[p];
        sum+=z; sq+=z*z;
        bins[clamp(z+128)]++;
        const dx=x-15.5,dy=y-15.5;
        const ni=Math.max(0,Math.min(5,Math.floor((z+50)/20)))*8;
        moments[ni]++;moments[ni+1]+=dx;moments[ni+2]+=dy;
        moments[ni+3]+=dx*dx;moments[ni+4]+=dy*dy;moments[ni+5]+=dx*dy;
        if(x&&y){
          const edge=Math.abs(z-ch[p-1])+Math.abs(z-ch[p-32]);
          moments[ni+6]+=edge;moments[ni+7]+=+(edge>38);
        }
      }
      out.push(clamp(128+sum/n),clamp(2*Math.sqrt(Math.max(0,sq/n-(sum/n)**2))));
      let c=0,p=0;
      for(const f of [.01,.05,.15,.25,.5,.75,.85,.95,.99]) {
        while(c<n*f)c+=bins[p++];
        out.push(p-1);
      }
      for(let j=0;j<48;j+=8){
        const q=moments[j],m=q||1;
        const x=moments[j+1]/m,y=moments[j+2]/m;
        const a=moments[j+3]/m-x*x,b=moments[j+4]/m-y*y,xy=moments[j+5]/m-x*y;
        // Radial spread and elongation are invariant to reflection and rotation.
        out.push(clamp(255*Math.sqrt(q/n)),clamp(12*Math.hypot(x,y)),
          clamp(a+b),clamp(255*Math.hypot(a-b,2*xy)/(a+b+1)),
          clamp(moments[j+6]*2/m),clamp(255*moments[j+7]/m));
      }
    }
  }
  // Pool gradient orientation coherence and the share of strong ridges.
  for (const ch of channels) for(const jump of [1,3]){
    let xx=0,yy=0,xy=0,sharp=0;
    for(let y=jump;y<32-jump;y++)for(let x=jump;x<32-jump;x++){
      const i=y*32+x, a=ch[i+jump]-ch[i-jump], b=ch[i+32*jump]-ch[i-32*jump];
      xx+=a*a; yy+=b*b; xy+=a*b;
      sharp+=+(a*a+b*b>1024);
    }
    out.push(clamp(255*Math.hypot(xx-yy,2*xy)/(1+xx+yy)),clamp(255*sharp/(32-2*jump)**2));
  }
  // Hue histograms for central and outer regions, with a low-chroma bin.
  const hues=new Float64Array(44);
  for(let i=0;i<1024;i++){
    const r=rgb[3*i],g=rgb[3*i+1],b=rgb[3*i+2];
    const hi=Math.max(r,g,b),lo=Math.min(r,g,b),s=hi-lo;
    const zone=Math.max(Math.abs(i%32-15.5),Math.abs((i>>5)-15.5))<10?0:22;
    const hue=s===0?0:((hi===r?(g-b)/s:hi===g?2+(b-r)/s:4+(r-g)/s)+6)%6;
    hues[zone+(s<22?21:Math.floor(3.5*hue))]++;
  }
  for(const value of hues)out.push(clamp(12*Math.sqrt(value)));
  return Uint8Array.from(out);
}

// Three bytes per decision: 10-bit feature index, 8-bit split point, 6-bit signed vote.
export function voteScore(weights,rgb) {
  if(!weights.length || weights.length%3)throw Error('Invalid vote table.');
  const x=descriptor(rgb);
  let sum=0;
  for(let i=0;i<weights.length;i+=3) {
    const col=weights[i]|((weights[i+1]&3)<<8);
    const q=(weights[i+1]>>2)-32;
    sum+=(x[col]<=weights[i+2]?1:-1)*q;
  }
  return sum/64;
}
