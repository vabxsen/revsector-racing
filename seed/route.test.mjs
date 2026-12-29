import test from 'node:test';
import assert from 'node:assert/strict';
import {LENGTH,LANE_CENTERS,EDGE,closureError,sampleRoad,deltaS} from './route.mjs';
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
test('route is closed and wraps in both directions',()=>{
  assert.ok(closureError<1e-6,String(closureError));
  assert.deepEqual(sampleRoad(0),sampleRoad(LENGTH));
  assert.deepEqual(sampleRoad(-10),sampleRoad(LENGTH-10));
  assert.ok(dist(sampleRoad(-.1),sampleRoad(.1))<.201);
  assert.equal(deltaS(LENGTH-5,10),15);
  assert.equal(deltaS(10,LENGTH-5),-15);
});
test('lane offsets are continuous, frames usable and curvature bounded',()=>{
  let peak=0,grade=0,meters=0,straight=0;
  for(let s=0;s<LENGTH;s+=.5) {
    const p=sampleRoad(s), q=sampleRoad(s+.5);
    meters+=dist(p,q);
    peak=Math.max(peak,Math.abs(p.curvature)); grade=Math.max(grade,Math.abs(p.grade));
    if(Math.abs(p.curvature)<1/3000) straight+=.5;
    assert.ok(Math.abs(p.fx*p.rx + p.fz*p.rz)<1e-8);
    assert.ok(Math.abs(p.fx*p.ux+p.fy*p.uy+p.fz*p.uz)<1e-8);
    assert.ok(Math.abs(Math.hypot(p.fx,p.fy,p.fz)-1)<1e-8);
    assert.ok(p.uy>.99);
    if(s%100===0) for(const d of [...LANE_CENTERS,EDGE,-EDGE]) assert.ok(Math.abs(dist(p,sampleRoad(s,d))-Math.abs(d))<1e-6);
  }
  console.log('3D centreline',meters.toFixed(1),'m, straight',(100*straight/LENGTH).toFixed(1)+'%, minimum radius',(1/peak).toFixed(0),'m, peak grade',(100*grade).toFixed(2)+'%, at 280 km/h',((280/3.6)**2*peak/9.81).toFixed(2),'g lateral');
  assert.ok(straight/LENGTH>.75 && 1/peak>650 && grade<.03 && meters>LENGTH && meters<LENGTH+5);
});
test('the road never comes near itself',()=>{
  const p=[]; for(let s=0;s<LENGTH;s+=50) p.push([s,sampleRoad(s)]);
  let near=1e9; for(const [a,u] of p) for(const [b,v] of p) if(Math.abs(deltaS(a,b))>1500) near=Math.min(near,Math.hypot(u.x-v.x,u.z-v.z));
  assert.ok(near>1000,String(near));
});
