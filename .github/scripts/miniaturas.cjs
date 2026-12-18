// Build only new or modified product photos from this checkout. Source files
// stay untouched. The shop resolves a preview using the normalized filename.
const fs = require('node:fs');
const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const sharp = require('sharp');
const folder = 'miniaturas';
const index = folder + '/fuentes.json';

function key(filename) {
  try {
    return decodeURIComponent(filename).replace(/[\s'"\u200B\u200E\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/g,'');
  } catch (_) { return ''; }
}
function id(name) {
  return createHash('sha256').update(name).digest('hex');
}
function select(tree) {
  const files = new Map();
  for (const entry of tree.split('\0')) {
    const match = /^100(?:644|755) blob ([a-f0-9]{40})\timg_productos\/([^/\r\n\t]+\.(?:png|jpe?g|webp))$/i.exec(entry);
    if (!match) continue;
    const [,blob,filename] = match;
    const name = key(filename);
    if (!name || /[/\\?#\x00-\x1f]/.test(name)) continue;
    // The exact filename wins over old aliases containing spaces.
    if (name===filename || !files.has(name)) files.set(name,{filename,blob});
    else if (files.get(name)?.filename!==name) files.set(name,null);
  }
  return files;
}
async function compress(filename) {
  const path = 'img_productos/'+filename;
  const info = fs.lstatSync(path);
  if (!info.isFile() || info.size > 32*1024*1024) throw Error('Tamaño o tipo de archivo no admitido');
  const source = sharp(path,{limitInputPixels:50000000});
  if (!['webp','jpeg','png'].includes((await source.metadata()).format)) throw Error('Formato no admitido');
  const small = await source.rotate().flatten({background:'#fff'})
    .resize(144,144,{fit:'inside',withoutEnlargement:true}).png().toBuffer();
  for (const [size,quality] of [[144,60],[144,46],[128,42],[112,38],[96,34],[80,28],[64,22]]) {
    const data = await sharp(small).resize(size,size,{fit:'inside',withoutEnlargement:true})
      .webp({quality,effort:5}).toBuffer();
    if (data.length<=2200) return data;
  }
  throw Error('La miniatura supera el límite de 2200 bytes');
}
async function build() {
  const tree = execFileSync('git',['ls-tree','-rz','HEAD','--','img_productos/'],{encoding:'utf8',maxBuffer:8388608});
  const files = select(tree);
  fs.mkdirSync(folder,{recursive:true});
  if (!fs.lstatSync(folder).isDirectory()) throw Error('Carpeta no válida');
  const previous = fs.existsSync(index) ? JSON.parse(fs.readFileSync(index,'utf8')) : {};
  const next = Object.create(null);
  let generated=0, unchanged=0, errors=0;
  for (const [name,file] of files) {
    const hash = id(name);
    const path = folder+'/'+hash+'.webp';
    try {
      if (!file) throw Error('Nombre ambiguo');
      if (previous[hash]===file.blob && fs.existsSync(path) && fs.lstatSync(path).isFile()) {
        unchanged++;
      } else {
        const data = await compress(file.filename);
        fs.writeFileSync(path+'.tmp',data,{flag:'wx'});
        fs.renameSync(path+'.tmp',path);
        generated++;
      }
      next[hash] = file.blob;
    } catch (error) {
      // Keep unrelated images working and retry this one on the next run.
      console.warn('No se generó '+hash+': '+error.message.split('\n')[0]);
      errors++;
    }
  }
  fs.writeFileSync(index+'.tmp',JSON.stringify(next,null,2)+'\n',{flag:'wx'});
  fs.renameSync(index+'.tmp',index);
  console.log('Nuevas o modificadas: '+generated+'. Sin cambios: '+unchanged+'. Pendientes: '+errors+'.');
  if (errors) console.log('::warning::Hay '+errors+' fotos pendientes de revisión.');
}
if(require.main===module)build().catch(error=>{console.error(error);process.exitCode=1;});
module.exports={select,compress,id,key};
