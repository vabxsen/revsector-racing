// No network. Synthetic fixtures test the selection and header checks, not art quality.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {catalog,collect,inspect,selectFile} from './fetch-assets.mjs';

const glb=(extra={})=>{
  const doc=Buffer.from(JSON.stringify({meshes:[{}],nodes:[{name:'wheel_fl'}],...extra}));
  const header=Buffer.alloc(20);
  header.write('glTF');
  header.writeUInt32LE(2,4);
  header.writeUInt32LE(20+doc.length,8);
  header.writeUInt32LE(doc.length,12);
  header.write('JSON',16);
  return Buffer.concat([header,doc]);
};
const img=Buffer.from('ffd8ffe10000ffd9','hex');
const hdr=Buffer.from('#?RADIANCE\nmock');
const url='https://dl.polyhaven.org/';
function fakeCatalog() {
  const files={};
  for (const key of ['Diffuse','nor_gl','rough','hdri']) {
    const ext=key==='hdri'?'hdr':'jpg';
    files[key]={'1k':{[ext]:{url:url+key+'.'+ext,size:ext==='hdr'?hdr.length:img.length}}};
  }
  return files;
}
test('GLB parsing, bad file rejection and external references',()=>{
  assert.deepEqual(inspect(glb(),'hero.glb').wheelNameHints,['wheel_fl']);
  assert.throws(()=>inspect(Buffer.from('not a model'),'van.glb'));
  assert.throws(()=>inspect(glb().subarray(0,30),'car.glb'));
  assert.throws(()=>inspect(glb({images:[{uri:'other.png'}]}),'car.glb'));
  assert.throws(()=>inspect(Buffer.from('<html>'),'road.jpg'));
});
test('map selection, resolution fallback, rejection of misleading hosts',()=>{
  const data=fakeCatalog();
  assert.equal(selectFile(data,catalog[4]).file,'road-diffuse.jpg');
  assert.equal(selectFile(data,catalog.at(-1)).file,'evening.hdr');
  data.nor_gl={'2K':{png:{url:url+'normal.png'}}};
  assert.equal(selectFile(data,catalog[5]).file,'road-nor_gl.png');
  data.nor_gl['2K'].png.url='https://notpolyhaven.org/no';
  assert.throws(()=>selectFile(data,catalog[5]));
  assert.throws(()=>selectFile({nor_dx:data.nor_gl},catalog[5]));
});
test('handles all 11 files with 3 catalog requests, preserves local data and reports failures',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'vr-assets-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  let calls=0;
  const fixture=async address=>{
    calls++;
    if(address.includes('/api/library/')) return glb();
    if(address.includes('/files/')) return Buffer.from(JSON.stringify(fakeCatalog()));
    return address.endsWith('.hdr')?hdr:img;
  };
  const first=await collect(dir,fixture);
  assert.equal(first.filter(r=>!r.error).length,11);
  assert.equal(calls,14);
  const second=await collect(dir,fixture,true);
  assert.equal(calls,14);
  assert.equal(first[0].sha256,second[0].sha256);
  await writeFile(join(dir,'hero.glb'),'user file');
  await rm(join(dir,'evening.hdr'));
  const partial=await collect(dir,async()=>{throw Error('mock offline')});
  assert.equal(partial.filter(r=>r.error).length,2);
  assert.equal(await readFile(join(dir,'hero.glb'),'utf8'),'user file');
  assert.equal(JSON.parse(await readFile(join(dir,'asset-check.json'),'utf8')).length,11);
});
