// Research reader adapted from experiments/hotdog90/texture.mjs.
// Spatial statistics in luminance and two opponent-color channels.
// The same computations apply to any subject. No learned palettes.
export function texture(rgb) {
  const channels=[new Float64Array(1024),new Float64Array(1024),new Float64Array(1024)];
  for(let i=0;i<1024;i++){
    const r=rgb[3*i],g=rgb[3*i+1],b=rgb[3*i+2];
    channels[0][i]=(r+2*g+b)/4;
    channels[1][i]=r-g;
    channels[2][i]=g-b;
  }
  const result=[], pattern=[], tone=[];
  for(const [k,a] of channels.entries()) {
    const hist=new Float64Array(64);
    for(const radius of [1,3]){
      const region=new Float64Array(12);
      const bins=new Float64Array(20);
      let n=0;
      for(let y=radius;y<32-radius;y++)for(let x=radius;x<32-radius;x++){
        const i=y*32+x;
        const right=a[i+radius]-a[i],left=a[i]-a[i-radius];
        const up=a[i]-a[i-32*radius],down=a[i+32*radius]-a[i];
        const gx=left+right,gy=up+down;
        const edge=Math.sqrt(gx*gx+gy*gy);
        const curve=Math.abs(right-left)+Math.abs(up-down);
        const q=Math.min(4,Math.floor(edge/20));
        const r=Math.min(3,Math.floor(curve/32));
        bins[4*q+r]++;
        const z=channels[1][i]-channels[2][i];
        if(radius===1){
          const group=Math.min(7,Math.max(0,Math.floor(z/18+4)));
          const bright=Math.min(3,channels[0][i]>>6);
          hist[group*8+bright+4*(edge>32)]++;
        }
        const h=Math.max(Math.abs(x-15.5),Math.abs(y-15.5))<9?0:6;
        region[h]+=edge;
        region[h+1]+=curve;
        region[h+2]+=Math.abs(gx);
        region[h+3]+=Math.abs(gy);
        region[h+4]+=Math.abs(gx+gy);
        region[h+5]+=Math.abs(gx-gy);
        n++;
      }
      for(const v of region)result.push(v/(n*48));
      for(const v of bins)pattern.push(Math.sqrt(v/n));
    }
    for(const v of hist)tone.push(Math.sqrt(v/900));
    for(const side of [4,8]){
      const means=[],sd=[];
      for(let y=0;y<32;y+=side)for(let x=0;x<32;x+=side){
        let sum=0,sq=0;
        for(let v=0;v<side;v++)for(let u=0;u<side;u++){
          const t=a[(y+v)*32+x+u];sum+=t;sq+=t*t;
        }
        sum/=side*side;
        means.push(sum/128);
        sd.push(Math.sqrt(Math.max(0,sq/(side*side)-sum*sum))/64);
      }
      for(const arr of [means,sd]){
        arr.sort((a,b)=>a-b);
        for(const p of [0,.1,.25,.5,.75,.9,1])result.push(arr[Math.round(p*(arr.length-1))]);
      }
    }
  }
  return {t:result,p:pattern,o:tone};
}
