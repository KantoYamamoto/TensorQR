// experiments/objects90/shape.mjs
// Fixed grayscale descriptors. The classifier in the QR chooses the features,
// split points and weights. All coordinates below use the 48 × 48 grid.
const clip = x => Math.max(0, Math.min(255, Math.round(x)));
const N = 48, area = N * N;

// Pool unsigned gradient directions, edge strength, local tone and curvature.
// Mirror the right half before measuring directions. Pool each pair using the
// mean and the absolute difference to preserve both symmetry and side details.
function cells(out, pixels, gx, gy, step) {
  const count = N / step;
  const bins = new Float64Array(count * count * 16);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = N*y + x;
    const k = 16 * (Math.floor(y / step) * count + Math.floor(x / step));
    const a = x < 24 ? gx[i] : -gx[i], b = gy[i];
    const u = Math.abs(a), v = Math.abs(b);
    // Interpolate between axial and diagonal directions on the octagon.
    const angle = u >= v ? 2*v/(u || 1) : 4-2*u/v;
    const d = a*b < 0 ? 8-angle : angle;
    const bin = Math.floor(d), fraction = d-bin;
    const strength = Math.min(128, Math.sqrt(a*a+b*b));
    bins[k+(bin&7)] += strength*(1-fraction);
    bins[k+((bin+1)&7)] += strength*fraction;
    bins[k+8] += strength;
    bins[k+9] += u;
    bins[k+10] += v;
    bins[k+11] += +(strength > 32);
    const light = pixels[i];
    bins[k+12] += light;
    bins[k+13] += light*light;
    bins[k+14] += a;
    bins[k+15] += Math.abs(4*light - pixels[x ? i-1 : i] - pixels[x<47 ? i+1 : i]
                          - pixels[y ? i-N : i] - pixels[y<47 ? i+N : i]);
  }
  const n = step*step;
  for (let k=0; k<bins.length; k+=16) {
    const total = bins[k+8] + 2*n;
    for (let j=0; j<8; j++) bins[k+j] = 255*Math.sqrt(bins[k+j]/total);
    const sum = bins[k+9]+bins[k+10]+n;
    bins[k+8] *= 3/n;
    bins[k+9] = 255*(bins[k+9]+n/2)/sum;
    bins[k+10] = 255*Math.abs(bins[k+14])/total;
    bins[k+11] *= 255/n;
    bins[k+12] /= n;
    bins[k+13] = 3*Math.sqrt(Math.max(0, bins[k+13]/n-bins[k+12]**2));
    bins[k+14] = 128+127*bins[k+14]/total;
    bins[k+15] *= 2/n;
  }
  let p = step === 6 ? 0 : 1024;
  for (let y=0; y<count; y++) for (let x=0; x<count/2; x++) {
    const left = 16*(y*count+x), right = 16*(y*count+count-1-x);
    for (let j=0; j<16; j++) {
      const a = bins[left+j], b = bins[right+j];
      out[p++] = clip((a+b)/2);
      out[p++] = clip(1.5*Math.abs(a-b));
    }
  }
}

// A long, approximately straight boundary creates a peak in the projection
// perpendicular to it. Compare signed and unsigned responses over each strip.
const sideBands = [[1,7],[6,12],[11,17],[16,22],[3,15],[1,23]];
const rowBands = [[1,10],[8,17],[15,24],[22,31],[29,38],[36,47]];
const verticalSpans = [[5,21],[16,32],[27,43],[10,38]];
const horizontalSpans = [[2,46],[12,36],[17,31],[7,41]];
function lines(out, gx, gy, vertical) {
  const bands = vertical ? sideBands : rowBands;
  const spans = vertical ? verticalSpans : horizontalSpans;
  const grad = vertical ? gx : gy, cross = vertical ? gy : gx;
  const normal = vertical ? 1 : N, along = vertical ? N : 1;
  let p = vertical ? 1280 : 1472;
  for (const [lo,hi] of bands) for (const [start,stop] of spans) {
    let maxEdge=0, maxSigned=0, maxCoverage=0, maxAligned=0;
    let total=0, transverse=0, sumSigned=0, energy=0;
    for (let k=lo; k<hi; k++) for (let side=0; side<(vertical?2:1); side++) {
      let edge=0, signed=0, coverage=0, aligned=0;
      const base = (side ? 47-k : k)*normal;
      for (let j=start; j<stop; j++) {
        const i = base+j*along;
        const a = grad[i], u = Math.abs(a), v = Math.abs(cross[i]);
        edge += u;
        signed += a;
        coverage += +(u > 15 && u > 2*v);
        aligned += Math.max(0,u-v);
        transverse += v;
      }
      maxEdge = Math.max(maxEdge,edge);
      maxSigned = Math.max(maxSigned,Math.abs(signed));
      maxCoverage = Math.max(maxCoverage,coverage);
      maxAligned = Math.max(maxAligned,aligned);
      total += edge;
      sumSigned += Math.abs(signed);
      energy += edge*edge;
    }
    const length = stop-start, width = (hi-lo)*(vertical?2:1);
    out[p++] = clip(1.5*maxEdge/length);
    out[p++] = clip(1.5*maxSigned/length);
    out[p++] = clip(255*maxCoverage/length);
    out[p++] = clip(2*maxAligned/length);
    out[p++] = clip(255*sumSigned/(total+width*length));
    out[p++] = clip(255*total/(total+transverse+width*length));
    out[p++] = clip(64*maxEdge*width/(total+width*length));
    out[p++] = clip(100*Math.sqrt(Math.max(0,width*energy/(total*total+1)-1)));
  }
}

// Sample the outward normal on ellipses. For each contour family, pool the
// best and average match over nearby centers, including both sides for loops.
function contour(rx, ry) {
  const samples = [];
  for (let k=0; k<32; k++) {
    const t = (k+.5)*Math.PI/16;
    const x = Math.cos(t), y = Math.sin(t);
    const norm = Math.hypot(x*ry,y*rx);
    samples.push({x:Math.round(x*rx),y:Math.round(y*ry),nx:x*ry/norm,ny:y*rx/norm});
  }
  return samples;
}
const groups = [];
for (const y of [13,19,33]) for (const rx of [9,13,16]) for (const ry of [3,7]) {
  groups.push({samples:contour(rx,ry),x:[18,22,25,29],y});
}
for (const y of [17,24,31]) for (const ry of [5,9]) {
  groups.push({samples:contour(4,ry),x:[7,11,15,32,36,40],y});
}
function ellipses(out,gx,gy) {
  let p=1664;
  const peaks = new Float64Array(8), sums = new Float64Array(8);
  for (const {samples,x,y} of groups) {
    peaks.fill(0);
    sums.fill(0);
    for (const cx of x) for (let cy=y-4; cy<=y+4; cy+=2) {
      let top=0, bottom=0, left=0, right=0, signed=0, coverage=0, energy=0;
      for (const {x:dx,y:dy,nx,ny} of samples) {
        const i = (cy+dy)*N+cx+dx;
        const a = gx[i], b = gy[i];
        const projection = a*nx+b*ny;
        const strength = Math.abs(projection);
        const aligned = Math.min(96, Math.max(0,strength-.75*Math.abs(a*ny-b*nx)));
        if (ny<0) top+=aligned;
        else bottom+=aligned;
        if (nx<0) left+=aligned;
        else right+=aligned;
        signed += projection;
        coverage += +(aligned>18);
        energy += Math.abs(a)+Math.abs(b);
      }
      const scores = [
        (top+bottom)/8, top/4, bottom/4, Math.min(left,right)/4,
        Math.min(top,bottom)/4, Math.abs(signed)/12,
        255*coverage/32, 255*(top+bottom)/(energy+96)
      ];
      for(let k=0;k<8;k++){
        peaks[k] = Math.max(peaks[k], scores[k]);
        sums[k] += scores[k];
      }
    }
    for(let k=0;k<8;k++){
      out[p++] = clip(peaks[k]);
      out[p++] = clip(2*sums[k]/(5*x.length));
    }
  }
}

export function shape(rgb) {
  if (rgb?.length !== 96*96*3) throw new Error("Expected a 96 × 96 RGB image.");
  const pixels = new Float32Array(area), gx = new Float32Array(area), gy = new Float32Array(area);
  for (let y=0; y<N; y++) for (let x=0; x<N; x++) {
    const i = y*576+x*6;
    let sum = 0;
    for (let j=i; j<=i+288; j+=288) {
      sum += rgb[j]+2*rgb[j+1]+rgb[j+2]+rgb[j+3]+2*rgb[j+4]+rgb[j+5];
    }
    pixels[y*N+x] = sum/16;
  }
  for (let y=0; y<N; y++) for (let x=0; x<N; x++) {
    const i = y*N+x, l = x ? i-1 : i, r = x<47 ? i+1 : i;
    const u = y ? -N : 0, d = y<47 ? N : 0;
    const a = pixels[r+d]-pixels[l+u], b = pixels[r+u]-pixels[l+d];
    gx[i] = (2*(pixels[r]-pixels[l])+a+b)/4;
    gy[i] = (2*(pixels[i+d]-pixels[i+u])+a-b)/4;
  }
  const out = new Uint8Array(2048);
  cells(out,pixels,gx,gy,6);
  cells(out,pixels,gx,gy,12);
  lines(out,gx,gy,true);
  lines(out,gx,gy,false);
  ellipses(out,gx,gy);
  return out;
}
