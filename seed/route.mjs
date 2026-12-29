// RevSector | Original closed highway. Plain ES module, no packages.
// A rounded rectangle: two long straights, two short ones and four wide corners, with a few almost
// unnoticeable bends and soft crests so the straights never look ruled.
// Distances are plan-view metres. +Y is up. A positive lateral offset is driver's right.
// Example: const {x,y,z} = sampleRoad(500, LANE_CENTERS[1])
export const LENGTH = 24000;
export const LANE_WIDTH = 3.65;
export const LANE_CENTERS = Object.freeze([-1.5,-0.5,0.5,1.5].map(i=>i*LANE_WIDTH));
export const SHOULDER = 2.5;
export const EDGE = LANE_WIDTH*2+SHOULDER;
const HALF = LENGTH/2, STEP = .5, count = LENGTH/STEP;
/** Bends in one half of the loop: start, ramp length, plateau length, heading change in radians. The other half repeats them, which closes the loop. */
export const BENDS = Object.freeze([
  [1500,320,260,.075],[2700,320,380,-.12],[4300,320,300,.095],[5700,300,200,-.05],
  [7300,300,750,Math.PI/2],
  [9300,260,200,-.06],[9900,260,200,.06],
  [10650,300,750,Math.PI/2],
]);
const smooth = t => t*t*(3-2*t);
/** Curvature within one half. Ramps are smooth, so steering never has to jump. */
function bend(s) {
  let k=0;
  for (const [from,ramp,hold,turn] of BENDS) {
    const t=s-from; if (t<=0||t>=2*ramp+hold) continue;
    k+=turn/(ramp+hold)*(t<ramp?smooth(t/ramp):t<ramp+hold?1:smooth((2*ramp+hold-t)/ramp));
  }
  return k;
}
const TAU = 2*Math.PI/LENGTH;
/** Long rolls and shorter crests: height amplitude, waves per lap, phase. */
const WAVES = [[7,5,.4],[3.2,13,1.9],[.9,37,.7]];
const xs = new Float64Array(count+1), zs = new Float64Array(count+1), hs = new Float64Array(count+1);
for (let i=0;i<count;i++) {
  // Simpson's rule over the step keeps the total turn exact.
  const s=(i*STEP)%HALF, dh=STEP/6*(bend(s)+4*bend(s+STEP/2)+bend(s+STEP)), mid=hs[i]+STEP/12*(2*bend(s)+4*bend(s+STEP/4));
  hs[i+1]=hs[i]+dh;
  xs[i+1]=xs[i]+STEP*Math.sin(mid); zs[i+1]=zs[i]-STEP*Math.cos(mid);
}
export const closureError = Math.hypot(xs[count],zs[count])+Math.abs(hs[count]-2*Math.PI);
// What is left is rounding. Spread it out so the seam is exact.
{ const ex=xs[count], ez=zs[count], eh=hs[count]-2*Math.PI; for (let i=0;i<=count;i++) { const t=i/count; xs[i]-=ex*t; zs[i]-=ez*t; hs[i]-=eh*t; } }
const cx=xs[count/2]/2, cz=zs[count/2]/2;

/** @param {number} s */
export const wrapS = s => ((s%LENGTH)+LENGTH)%LENGTH;
/** Shortest signed displacement from a to b. @param {number} a @param {number} b */
export const deltaS = (a,b) => wrapS(b-a+LENGTH/2)-LENGTH/2;

/**
 * This is a placement reference. The player's pose comes from physics.
 * Reuse out to avoid allocating a new object in a tight loop.
 * heading is measured from -Z towards +X. Convert basis vectors to your own rotation.
 * @param {number} s
 * @param {number} [d]
 * @param {Record<string,number>} [out]
 */
export function sampleRoad(s,d=0,out={}) {
  const meters=wrapS(s), t=meters/STEP, i=Math.min(count-1,Math.floor(t)), f=t-i;
  const h=hs[i]+f*(hs[i+1]-hs[i]), sn=Math.sin(h), cs=Math.cos(h), curvature=bend(meters%HALF);
  let y=0, grade=0;
  for (const [a,n,p] of WAVES) { const w=n*TAU; y+=a*Math.sin(w*meters+p); grade+=a*w*Math.cos(w*meters+p); }
  const slope=grade/(1-d*curvature), inv=1/Math.hypot(1,slope);
  out.x=xs[i]+f*(xs[i+1]-xs[i])-cx+d*cs;
  out.y=y;
  out.z=zs[i]+f*(zs[i+1]-zs[i])-cz+d*sn;
  out.fx=sn*inv; out.fy=slope*inv; out.fz=-cs*inv;
  out.rx=cs; out.ry=0; out.rz=sn;
  out.ux=-sn*slope*inv; out.uy=inv; out.uz=cs*slope*inv;
  out.heading=h; out.curvature=curvature; out.grade=grade;
  return out;
}
