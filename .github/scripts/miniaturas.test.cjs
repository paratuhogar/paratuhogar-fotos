const assert = require('node:assert/strict');
const test = require('node:test');
const {select,id,key} = require('./miniaturas.cjs');
const entry = (mode,name,hash) => mode+' blob '+hash.repeat(40)+'\timg_productos/'+name+'\0';

test('subida con caracteres invisibles y selección del nombre canónico',()=>{
  const files=select(entry('100644','Foto Nueva.webp','a')+entry('100644','FotoNueva.webp','b'));
  assert.equal(files.size,1);
  assert.equal(files.get('FotoNueva.webp').blob,'b'.repeat(40));
  assert.equal(id(key('\u200eFoto%20Nueva.webp')),'f05e847b41a6c3342bc8f84bc050a3254b19f073acfb07dfb1b1bc23b33dcae4');
});
test('no se siguen enlaces ni se procesan rutas anidadas o tipos no admitidos',()=>{
  const files=select(entry('120000','foto.jpeg','a')+entry('100644','sub/foto.png','b')+
    entry('100644','sub%2Ffoto.jpg','c')+entry('100644','datos.txt','d'));
  assert.equal(files.size,0);
});
