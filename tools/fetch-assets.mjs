// Optional development utility for RevSector. Node.js LTS, no npm packages.
// Run from the project root. No source downloads take place in the game.
import {mkdir, readFile, writeFile, stat} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';

const inn = 'https://www.innerscene.com';
const poly = 'https://polyhaven.com/a/';
export const catalog = [
  ['hero', 'generic-mid-engine-supercar-73f252c5'],
  ['sedan', 'four-door-saloon-car-silver-with-interior-0ee4e4ad'],
  ['suv', 'generic-compact-suv-9f157ee5'],
  ['van', 'generic-high-roof-cargo-panel-van-cfef014e']
].map(([name,id]) => ({
  name, id, source:inn + '/tools/library/3d-parts/' + id,
  file:name + '.glb', url:inn + '/api/library/' + id + '/download'
}));
for (const [material,id] of [['road','clean_asphalt'], ['wall','concrete_wall_007']]) {
  for (const map of ['diffuse','nor_gl','rough']) {
    catalog.push({name:material + '-' + map, id, map, source:poly + id});
  }
}
catalog.push({name:'evening',id:'modern_evening_street',map:'hdri',source:poly+'modern_evening_street'});

// The license belongs to the file actually present, not to the slot it sits in.
export const M4_SHA256 = '8ee8e5fbfd1fbe0734c29d07476e72208579a90919bf7f1ca2d288bdc1d30279';
export const M4_RECORD = Object.freeze({
  title:'BMW M4 Competition M Package',
  author:'SRT Performance (@TheRealSRT), https://sketchfab.com/TheRealSRT',
  source:'https://sketchfab.com/3d-models/bmw-m4-competition-m-package-5c0a2dafb1ad408d9fc9eeef9aee531b',
  listedLicense:'CC-BY-4.0', licenseUrl:'https://creativecommons.org/licenses/by/4.0/',
  credits:'M4-CREDITS.txt'
});
// Vehicle pages refuse scripted downloads, so the command line never requests them.
export const MANUAL_ONLY = Object.freeze(['hero','sedan','suv','van']);
export function licenseFor(asset,sha256,extras,downloaded) {
  if (sha256===M4_SHA256) return {...M4_RECORD};
  if (extras?.license) return {title:extras.title, author:extras.author, source:extras.source ?? asset.source, listedLicense:String(extras.license)};
  if (downloaded || asset.map) return {source:asset.source, listedLicense:'CC0-1.0'};
  return {source:asset.source, listedLicense:'UNCONFIRMED. The suggested page lists CC0-1.0, check that this file came from it.'};
}

const normalKey = value => value.toLowerCase().replace(/[^a-z0-9]/g,'');
function keyOf(object,options) {
  for (const wanted of options) {
    const match = Object.keys(object ?? {}).find(k => normalKey(k)===normalKey(wanted));
    if (match) return object[match];
  }
}
export function selectFile(data,asset) {
  const aliases = {diffuse:['diffuse','diff','albedo'],nor_gl:['nor_gl','normal_gl','normalopengl'],rough:['rough','roughness'],hdri:['hdri']};
  const formats = asset.map==='hdri' ? ['hdr'] : ['jpg','jpeg','png'];
  const choices = keyOf(data,aliases[asset.map]);
  for (const res of ['1k','2k']) {
    const available = keyOf(choices,[res]);
    for (const ext of formats) {
      const info = keyOf(available,[ext]);
      if (!info?.url) continue;
      const target = new URL(info.url);
      if (target.protocol!=='https:' || !/(^|\.)polyhaven\.(org|com)$/.test(target.hostname)) {
        throw Error('Unexpected Poly Haven URL. Review the asset page manually.');
      }
      return {file:asset.name + '.' + ext, url:info.url, bytes:Number(info.size)||undefined, resolution:res};
    }
  }
  throw Error('Missing ' + asset.map + ' format in the current catalog');
}
export function inspect(data,filename) {
  const ext = filename.split('.').at(-1);
  if (ext==='glb') {
    if (data.length<24 || data.toString('ascii',0,4)!=='glTF' || data.readUInt32LE(4)!==2 ||
        data.readUInt32LE(8)!==data.length || data.toString('ascii',16,20)!=='JSON') throw Error('Invalid GLB 2 header or length');
    const end = 20+data.readUInt32LE(12);
    if (end>data.length) throw Error('Truncated GLB metadata');
    const doc = JSON.parse(data.toString('utf8',20,end));
    if (!doc.meshes?.length) throw Error('No meshes in model');
    if (/BULK DOWNLOADS ARE NOT ALLOWED/i.test(JSON.stringify(doc.asset ?? {}))) throw Error('Placeholder plaque, not a vehicle. Download this model by hand from its page.');
    if ([...doc.buffers??[], ...doc.images??[]].some(x=>x.uri && !x.uri.startsWith('data:'))) throw Error('External GLB dependency. Inspect manually.');
    return {meshCount:doc.meshes.length, materials:(doc.materials??[]).map(m=>m.name??''),
      wheelNameHints:(doc.nodes??[]).map(n=>n.name).filter(n=>n && /wheel|rim|t[iy]re/i.test(n)).slice(0,40),
      requiredExtensions:doc.extensionsRequired??[], extras:doc.asset?.extras};
  }
  if (ext==='hdr' && /^#\?(RADIANCE|RGBE)/.test(data.toString('ascii',0,12))) return {};
  if (ext==='png' && data.subarray(0,8).toString('hex')==='89504e470d0a1a0a') return {};
  if ((ext==='jpg'||ext==='jpeg') && data.subarray(0,3).toString('hex')==='ffd8ff') return {};
  throw Error('Unexpected file header. Check for HTML or failed download.');
}
async function download(url,limit) {
  const res = await fetch(url,{headers:{'User-Agent':'AssetPrep/1.0 (offline driving game asset preparation)'},signal:AbortSignal.timeout(60000)});
  if (!res.ok || !res.body) throw Error('HTTP '+res.status);
  if (Number(res.headers.get('content-length'))>limit) throw Error('File exceeds size limit');
  const chunks = [];
  let bytes=0;
  for await (const chunk of res.body) {
    bytes+=chunk.byteLength;
    if (bytes>limit) throw Error('File exceeds size limit');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
async function exists(file) {
  try { return (await stat(file)).isFile(); }
  catch (error) { if (error.code==='ENOENT') return false; throw error; }
}
export async function collect(dir, get=download, localOnly=false, manual=[]) {
  await mkdir(dir,{recursive:true});
  const index = [];
  const cache = new Map();
  for (const asset of catalog) {
    const {source,name,map,id} = asset;
    const row={name,source};
    try {
      const options = asset.file ? [asset.file] : map==='hdri' ? [name+'.hdr'] : ['jpg','jpeg','png'].map(e=>name+'.'+e);
      const local=[];
      for (const file of options) if (await exists(resolve(dir,file))) local.push(file);
      let data;
      if (local.length>1) throw Error('Multiple possible local files. Keep one format.');
      if (local.length) {
        row.file=local[0];
        row.origin='local file, confirm source before release';
        data=await readFile(resolve(dir,row.file));
      } else {
        if (localOnly) throw Error('Missing local asset');
        if (manual.includes(name)) throw Error('Not fetched. Download by hand from the source page.');
        let pick=asset;
        if (map) {
          if (!cache.has(id)) cache.set(id,get('https://api.polyhaven.com/files/'+id,4*1024*1024).then(buf=>JSON.parse(buf.toString('utf8'))));
          pick=selectFile(await cache.get(id),asset);
        }
        row.file=pick.file;
        row.origin=pick.url;
        row.resolution=pick.resolution;
        data=await get(pick.url,32*1024*1024);
        if (pick.bytes && pick.bytes!==data.length) throw Error('File size differs from source metadata');
      }
      const {extras,...details}=inspect(data,row.file);
      Object.assign(row,details);
      if (!local.length) await writeFile(resolve(dir,row.file),data,{flag:'wx'});
      row.bytes=data.length;
      row.sha256=createHash('sha256').update(data).digest('hex');
      Object.assign(row,licenseFor(asset,row.sha256,extras,!local.length));
      console.log('OK',row.file,row.bytes,'bytes');
    } catch (error) {
      row.error=error.message;
      console.warn('SKIP',name,row.error,'\n  Manual source:',source);
    }
    index.push(row);
  }
  // A replaceable report of this run, separate from the final project credits.
  await writeFile(resolve(dir,'asset-check.json'),JSON.stringify(index,null,2)+'\n');
  return index;
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const flag=process.argv[2];
  if (flag==='--list') {
    for (const a of catalog) console.log(a.name, a.source);
  } else if (flag==='--fetch' || flag==='--check') {
    const rows=await collect(resolve('art-source'),download,flag==='--check',MANUAL_ONLY);
    const missing=rows.filter(r=>r.error).length;
    console.log(rows.length-missing,'of',rows.length,'file headers checked. See art-source/asset-check.json.');
    if (missing) process.exitCode=1;
  } else {
    console.log('node tools/fetch-assets.mjs --list | --fetch | --check');
  }
}
