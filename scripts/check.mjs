import {readFile,readdir} from 'node:fs/promises';
import {Script} from 'node:vm';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
const root=fileURLToPath(new URL('../',import.meta.url));
for(const path of ['apps-script/Code.gs','src/form.js','portal.js','config.js']) {
  new Script(await readFile(root+path,'utf8'),{filename:path});
}
const html=await readFile(root+'apps-script/Index.html','utf8');
assert(!html.includes('/* SCRIPT */')&&!html.includes('/* STYLES */'),'Falta compilar el formulario.');
const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
assert.equal(new Set(ids).size,ids.length,'Hay identificadores duplicados.');
const js=await readFile(root+'src/form.js','utf8');
for(const m of js.matchAll(/\$\('([^']+)'\)/g))assert(ids.includes(m[1]),'Falta el elemento '+m[1]);
JSON.parse(await readFile(root+'apps-script/appsscript.json','utf8'));
const privatePatterns=[/-----BEGIN (?:RSA |EC )?PRIVATE KEY-----/];
const privateConfig=JSON.parse(await readFile(root+'.local/setup.private.json','utf8').catch(()=>'{}'));
const privateValues=Object.values(privateConfig).filter(value=>typeof value==='string'&&value.length>12);
async function inspect(dir='') {
 for(const item of await readdir(root+dir,{withFileTypes:true})) {
  if(['.local','.git','node_modules'].includes(item.name))continue;
  const path=dir+item.name;
  if(item.isDirectory())await inspect(path+'/');
  else if(/\.(gs|js|mjs|cjs|html|md|json|css)$/.test(path)) {
   const content=await readFile(root+path,'utf8');
   for(const pattern of privatePatterns)assert(!pattern.test(content),'Dato privado en '+path);
   for(const value of privateValues)assert(!content.includes(value),'Configuración privada en '+path);
  }
 }
}
await inspect();
console.log('Sintaxis, formulario, configuración y separación de datos privados: correctos.');
