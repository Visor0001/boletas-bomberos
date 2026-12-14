const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const crypto=require('node:crypto');
const source=fs.readFileSync(require('node:path').join(__dirname,'../apps-script/Code.gs'),'utf8');

function blob(bytes=[137,80,78,71,13,10,26,10,0,0,0,0],type='image/png') {
  return {bytes,type,name:'boleta.png',getBytes(){return this.bytes;},getContentType(){return this.type;},
    setContentType(value){this.type=value;return this;},setName(value){this.name=value;return this;},
    copyBlob(){return blob([...this.bytes],this.type);}};
}
function fixture(overrides={}) {
  return {requestId:'11111111-1111-4111-8111-111111111111',fullName:'María Soto Pérez',purchaseDate:'2026-11-18',receiptNumber:'000123',
    amount:'15990',description:'Material para la compañía',receiptFile:blob(),website:'',...overrides};
}
function runtime() {
  const state={rows:[Array.from({length:16},(_,i)=>'header'+i)],mail:[],files:[],pdfCalls:0,failPdf:0,failMail:0,quota:100,locked:false};
  const properties={FOLDER_ID:'private-folder',NOTIFICATION_EMAIL:'tesoreria@example.invalid',REGISTRY_ID:'registry'};
  const iterator=items=>({hasNext:()=>items.length>0,next:()=>items.shift()});
  const folder=(name)=>({name,folders:[],files:[],getUrl(){return 'https://drive.example.invalid/'+this.name;},
    getFoldersByName(n){return iterator(this.folders.filter(f=>f.name===n));},
    createFolder(n){const f=folder(n);this.folders.push(f);return f;},
    getFilesByName(n){return iterator(this.files.filter(f=>f.name===n));},
    createFile(b){const f={name:b.name,getUrl(){return 'https://drive.example.invalid/file/'+this.name;}};this.files.push(f);state.files.push(f);return f;}});
  const root=folder('root');
  const sheet={getDataRange:()=>({getValues:()=>state.rows.map(r=>[...r])}),
    appendRow(row){state.rows.push([...row]);},getLastRow:()=>state.rows.length,
    getRange(index,column,height,width){
      return {setValues(values){values.forEach((r,i)=>{state.rows[index-1+i]=[...r];});return this;}};
    }};
  const book={getSheetByName:name=>name==='Boletas'?sheet:null};
  const context=vm.createContext({Date,console:{log(){},error(){}},PropertiesService:{getScriptProperties:()=>({getProperty:key=>properties[key]||'',setProperty:(k,v)=>properties[k]=v})},
    Utilities:{formatDate:(date,timezone,format)=>new Intl.DateTimeFormat('en-CA',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit'}).format(date),
      getUuid:()=>crypto.randomUUID(),DigestAlgorithm:{SHA_256:'SHA_256'},Charset:{UTF_8:'UTF_8'},
      computeDigest(algorithm,data){return Array.from(crypto.createHash('sha256').update(typeof data==='string'?data:Buffer.from(data)).digest()).map(n=>n>127?n-256:n);}},
    LockService:{getScriptLock:()=>({tryLock(){if(state.locked)return false;state.locked=true;return true;},releaseLock(){state.locked=false;}})},
    SpreadsheetApp:{openById:()=>book,flush(){}},DriveApp:{getFolderById:()=>root},
    MailApp:{getRemainingDailyQuota:()=>state.quota,sendEmail(message){if(state.failMail){state.failMail--;throw new Error('Mail failed');}state.mail.push(message);state.quota--;}}
  });
  vm.runInContext(source,context);
  context.createPdf_=function(folder,name,row){state.pdfCalls++;if(state.failPdf){state.failPdf--;throw new Error('PDF failed');}assert(row[8]);return folder.createFile({...blob(),name});};
  return {state,context,properties,root};
}
test('valida fechas reales y el día vigente en Santiago, sin aceptar fechas futuras',()=>{
 const {context}=runtime();
 assert.equal(context.validate_(fixture(),new Date('2026-11-19T00:30:00Z')).purchaseDate,'2026-11-18');
 for(const date of ['2026-02-30','2026-11-19','2026-13-01','1999-12-31'])assert.throws(()=>context.validate_(fixture({purchaseDate:date}),new Date('2026-11-19T00:30:00Z')),/fecha/i);
 assert.equal(context.validate_(fixture({purchaseDate:'2024-02-29'}),new Date('2026-11-19T00:30:00Z')).purchaseDate,'2024-02-29');
});
test('exige datos completos, pesos enteros y un archivo real del formato permitido',()=>{
 const {context}=runtime();const now=new Date('2026-12-13T16:00:00Z');
 for(const overrides of [{fullName:'María'},{receiptNumber:''},{amount:'1e4'},{amount:'15.990'},{amount:'0'},{amount:'1.5'},{requestId:'invalid'},{website:'spam'},
   {receiptFile:blob([])},{receiptFile:blob([60,104,116,109,108],'image/png')},{receiptFile:undefined}])assert.throws(()=>context.validate_(fixture(overrides),now));
 const pdf=blob(Array.from(Buffer.from('%PDF-1.7')), 'application/octet-stream');
 assert.equal(context.validate_(fixture({receiptFile:pdf}),now).mime,'application/pdf');
 assert.equal(context.validate_(fixture(),now).receiptNumber,'000123');
});
test('los datos de texto no inyectan fórmulas y los nombres no crean rutas',()=>{
 const {context}=runtime();
 for(const value of ['=IMPORTXML("x")','+123','@SUM(1)','-1'])assert.equal(context.cellText_(value),"'"+value);
 assert.equal(context.cellText_('000123'),'000123');
 assert.equal(context.slug_('../../José / Pérez'),'Jose-Perez');
});
test('el resumen mensual suma solo respaldos completos y ordena por mes',()=>{
 const {context}=runtime();
 const row=(date,amount,status)=>{const r=Array(16).fill('');r[4]=date;r[6]=amount;r[12]=status;return r;};
 const result=context.monthlyTotals_([Array(16),row('2026-12-01',15990,'Listo'),row('2026-11-02',1000,'Listo'),row('2026-12-03',500,'Listo'),row('2026-12-05',300,'Error')]);
 assert.deepEqual(JSON.parse(JSON.stringify(result)),[['2026-11',1000,1],['2026-12',16490,2]]);
});

test('las fechas que Sheets convierte en Date conservan el mes y el formato del aviso',()=>{
 const {context,state}=runtime();
 const row=Array(16).fill('');row[4]=new Date('2026-12-13T03:00:00Z');row[6]=1000;row[12]='Listo';row[13]='Pendiente';
 assert.deepEqual(JSON.parse(JSON.stringify(context.monthlyTotals_([Array(16),row]))),[['2026-12',1000,1]]);
 context.notify_(row,{recipient:'tesoreria@example.invalid',companyName:'Bomberos'});
 assert.match(state.mail[0].body,/Fecha de compra: 2026-12-13/);
});
test('una recepción completa guarda un original y un PDF y avisa únicamente a Tesorería',()=>{
 const {context,state}=runtime();const result=context.enviarBoleta(fixture());
 assert.equal(result.ok,true);assert.match(result.receiptId,/^B-\d{8}-[A-F0-9]{8}$/);
 assert.equal(state.rows.length,2);assert.equal(state.files.length,2);assert.equal(state.rows[1][12],'Listo');
 assert.equal(state.rows[1][5],'000123');assert.equal(state.rows[1][6],15990);
 assert.equal(state.mail.length,1);assert.equal(state.mail[0].to,'tesoreria@example.invalid');
 assert.equal(result.notificationPending,false);assert.equal(state.locked,false);
 assert(!JSON.stringify(result).includes('drive.example.invalid'),'El visitante no debe recibir enlaces privados.');
});
test('reintentar una solicitud o un contenido idéntico no duplica archivos, filas ni correos',()=>{
 const {context,state}=runtime();const first=context.enviarBoleta(fixture());
 const second=context.enviarBoleta(fixture());
 const third=context.enviarBoleta(fixture({requestId:'22222222-2222-4222-8222-222222222222'}));
 assert.equal(second.receiptId,first.receiptId);assert.equal(third.receiptId,first.receiptId);
 assert.equal(second.alreadyReceived,true);assert.equal(state.files.length,2);assert.equal(state.rows.length,2);assert.equal(state.mail.length,1);
 assert.throws(()=>context.enviarBoleta(fixture({amount:'20000'})),/cambió/);
 assert.equal(state.rows[1][12],'Listo');
});
test('si falla el PDF no se confirma ni avisa; el mismo envío retoma el original ya guardado',()=>{
 const {context,state}=runtime();state.failPdf=1;
 assert.throws(()=>context.enviarBoleta(fixture()),/PDF failed/);
 assert.equal(state.files.length,1);assert.equal(state.rows[1][12],'Error');assert.equal(state.mail.length,0);
 const result=context.enviarBoleta(fixture());
 assert.equal(result.ok,true);assert.equal(state.rows.length,2);assert.equal(state.files.length,2);assert.equal(state.mail.length,1);
});
test('el fallo del correo conserva el respaldo y el reintento programado completa el aviso',()=>{
 const {context,state}=runtime();state.failMail=1;
 const result=context.enviarBoleta(fixture());assert.equal(result.notificationPending,true);assert.equal(state.rows[1][12],'Listo');
 assert.equal(state.rows[1][13],'Pendiente');assert.equal(state.mail.length,0);
 context.reenviarAvisosPendientes_();assert.equal(state.mail.length,1);assert.equal(state.rows[1][13],'Enviado');assert.equal(state.files.length,2);
 context.reenviarAvisosPendientes_();assert.equal(state.mail.length,1);
});
test('sin conexión preparada o con otro envío en curso no crea registros',()=>{
 const {context,state,properties}=runtime();properties.REGISTRY_ID='';assert.throws(()=>context.enviarBoleta(fixture()),/habilita/);assert.equal(state.rows.length,1);
 properties.REGISTRY_ID='registry';state.locked=true;assert.throws(()=>context.enviarBoleta(fixture()),/otro envío/);assert.equal(state.rows.length,1);
});
test('la preparación pública no puede ejecutarse con una sesión anónima',()=>{
 const {context}=runtime();context.Session={getActiveUser:()=>({getEmail:()=>''}),getEffectiveUser:()=>({getEmail:()=> 'tesoreria@example.invalid'})};
 assert.throws(()=>context.prepararTesoreria(),/solo puede ejecutarla/);
});

test('la preparación reutiliza la planilla con setters de Google sin valor de retorno',()=>{
 const {context}=runtime();const configured={};let released=0;
 const email=()=>({getEmail:()=> 'tesoreria@example.invalid'});
 context.Session={getActiveUser:email,getEffectiveUser:email};
 context.LockService={getScriptLock:()=>({waitLock(){},releaseLock(){released++;}})};
 const sheet={getLastRow:()=>1,getDataRange:()=>({getValues:()=>[Array(16)]})};
 const summary={getLastRow:()=>5};
 const book={setSpreadsheetTimeZone(value){configured.timezone=value;return null;},
   setSpreadsheetLocale(value){configured.locale=value;return null;},
   getSheetByName:name=>name==='Boletas'?sheet:summary,getUrl:()=> 'https://sheets.example.invalid/registry'};
 context.SpreadsheetApp={openById:()=>book};
 context.ScriptApp={getProjectTriggers:()=>[{getHandlerFunction:()=> 'reenviarAvisosPendientes_'}]};
 const result=context.prepararTesoreria();
 assert.equal(result.registryUrl,'https://sheets.example.invalid/registry');
 assert.deepEqual(configured,{timezone:'America/Santiago',locale:'es_CL'});assert.equal(released,1);
});
