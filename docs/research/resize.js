// Integrate all source pixels covered by each output cell.
export function resize(rgba,w,h,side,full,channels=4){
  const sw=full?w:Math.min(w,h),sh=full?h:Math.min(w,h);
  const dx=sw/side,dy=sh/side;
  const area=dx*dy;
  const rgb=new Uint8ClampedArray(3*side*side);
  let j=0;
  for(let y=0;y<side;y++)for(let x=0;x<side;x++){
    const x0=(w-sw)/2+x*dx,x1=Math.min(w,x0+dx);
    const y0=(h-sh)/2+y*dy,y1=Math.min(h,y0+dy);
    let r=0,g=0,b=0;
    for(let row=Math.floor(y0);row<y1;row++){
      const v=Math.min(row+1,y1)-Math.max(row,y0);
      for(let col=Math.floor(x0);col<x1;col++){
        const i=channels*(w*row+col);
        const weight=v*(Math.min(col+1,x1)-Math.max(col,x0));
        r+=rgba[i]*weight;g+=rgba[i+1]*weight;b+=rgba[i+2]*weight;
      }
    }
    rgb[j++]=Math.round(r/area);
    rgb[j++]=Math.round(g/area);
    rgb[j++]=Math.round(b/area);
  }
  return new Uint8Array(rgb.buffer);
}
