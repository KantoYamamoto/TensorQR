// Research reader adapted from experiments/hotdog90/detail.mjs.
// Fixed histograms of local structure, with separate color and lightness channels.
export function details(rgb) {
  const output=[];
  const levels=[new Float64Array(1024),new Float64Array(1024),new Float64Array(1024)];
  for(let i=0;i<1024;i++) {
    const r=rgb[i*3],g=rgb[i*3+1],b=rgb[i*3+2];
    levels[0][i]=(r+g*2+b)/4;
    levels[1][i]=r-g;
    levels[2][i]=r+b-2*g;
  }
  for(const a of levels)for(const gap of [1,2,4]) {
    const hist=new Float64Array(32);
    for(let y=gap;y<32-gap;y++)for(let x=gap;x<32-gap;x++){
      const i=y*32+x, c=a[i];
      const ring=[1,33,32,31,-1,-33,-32,-31].map(j=>a[i+j*gap]-c);
      let on=0,changes=0,energy=0;
      for(let k=0;k<8;k++){
        const d=ring[k];
        on+=+(d>4);
        changes+=+((d>4)!==(ring[(k+1)%8]>4));
        energy+=Math.abs(d);
      }
      hist[changes>2?9:on]++;
      const edge=Math.hypot(ring[0]-ring[4],ring[2]-ring[6]);
      const ridge=Math.hypot(ring[0]+ring[4],ring[2]+ring[6]);
      const group=Math.min(4,Math.floor(energy/96));
      hist[10+group*3+(edge>2*ridge?2:ridge>edge?1:0)]++;
      const orientation=Math.atan2(ring[0]-ring[4],ring[2]-ring[6]);
      hist[25+Math.min(6,Math.floor((orientation/Math.PI+1)%1*7))]+=Math.min(edge/64,1);
    }
    for(const n of hist)output.push(Math.sqrt(n)/(32-2*gap));
  }
  return output;
}
