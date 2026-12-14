import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const types={html:'text/html; charset=utf-8',css:'text/css; charset=utf-8',js:'text/javascript; charset=utf-8',svg:'image/svg+xml'};
const allowed=new Set(['index.html','portal.js','portal.css','config.js','assets/favicon.svg','.local/formulario-vista-previa.html']);
const server=http.createServer(async(req,res)=>{
 let path=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname).slice(1);
 if(!path)path='.local/formulario-vista-previa.html';
 if(!allowed.has(path)){res.writeHead(404);res.end('No disponible');return;}
 try {
  const data=await readFile(root+path);
  res.writeHead(200,{'Content-Type':types[path.split('.').at(-1)]||'application/octet-stream','Cache-Control':'no-store'});res.end(data);
 }catch{res.writeHead(404);res.end('No disponible');}
});
server.listen(8766,'127.0.0.1',()=>console.log('Vista previa local: http://127.0.0.1:8766/'));
