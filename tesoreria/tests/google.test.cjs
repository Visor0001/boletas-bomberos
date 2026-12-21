// Ejecuta el archivo final de Apps Script con una imitación de los servicios de Google.
const {test} = require('node:test'), assert = require('node:assert/strict'), vm = require('node:vm'), fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const codigo = fs.readFileSync(path.join(__dirname, '../apps-script/Codigo.gs'), 'utf8');
function google() {
  const P = {FOLDER_ID: 'raiz', NOTIFICATION_EMAIL: 'tesorero@ejemplo.cl', CLAVE_TESORERO: 'clave-larga-1', CLAVE_PROTESORERO: 'clave-larga-2'}, correos = [], trig = [], cache = {}, libros = {};
  const it = l => { let i = 0; return {hasNext: () => i < l.length, next: () => l[i++]}; };
  const carpeta = n => ({n, sub: [], arch: [], getFoldersByName(x) { return it(this.sub.filter(f => f.n === x)); }, createFolder(x) { const f = carpeta(x); this.sub.push(f); return f; }, createFile(b) { this.arch.push(b); return {getUrl: () => 'https://drive.example/' + b.nombre}; }});
  const raiz = carpeta('raiz');
  const hoja = n => { const c = []; const h = {n, c, getName: () => n, getMaxRows: () => 1000, getLastRow: () => c.length, insertRowsAfter() {}, setFrozenRows() {}, getRange(f, k, a = 1, w = 1) { const r = {setNumberFormat: () => r, setBackground: () => r, setFontColor: () => r, setFontWeight: () => r, setValues(v) { assert.equal(v[0].length, w); v.forEach((x, i) => { while (c.length < f + i) c.push([]); c[f - 1 + i] = x.map(y => typeof y === 'string' && y[0] === "'" ? y.slice(1) : y); }); return r; }, getValues: () => c.slice(f - 1, f - 1 + a).map(x => x.slice(k - 1, k - 1 + w))}; return r; }}; return h; };
  const blob = (d, m, n) => ({d, m, nombre: n, getAs: t => blob(d, t, n), setName(x) { this.nombre = x; return this; }});
  const fmt = (d, z, f) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {timeZone: z, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}).formatToParts(d).map(x => [x.type, x.value])); return f.replace('yyyy', p.year).replace('MM', p.month).replace('dd', p.day).replace('HH', p.hour).replace('mm', p.minute); };
  const g = vm.createContext({console: {log() {}, error() {}}, Date, Uint8Array, Int8Array, unescape, encodeURIComponent, Intl,
    PropertiesService: {getScriptProperties: () => ({getProperty: k => P[k] ?? null, setProperty: (k, v) => { P[k] = v; }, deleteProperty: k => { delete P[k]; }})},
    CacheService: {getScriptCache: () => ({get: k => cache[k] ?? null, put: (k, v) => { cache[k] = v; }, remove: k => { delete cache[k]; }})},
    LockService: {getScriptLock: () => ({tryLock: () => true, releaseLock() {}})}, Session: {getActiveUser: () => ({getEmail: () => 'tesorero@ejemplo.cl'}), getEffectiveUser: () => ({getEmail: () => 'tesorero@ejemplo.cl'})},
    Utilities: {DigestAlgorithm: {SHA_256: 1}, Charset: {UTF_8: 1}, formatDate: fmt, getUuid: () => crypto.randomUUID(), computeDigest: (a, s) => [...crypto.createHash('sha256').update(s).digest()].map(n => n > 127 ? n - 256 : n), base64Decode: s => [...Buffer.from(s, 'base64')], newBlob: blob},
    SpreadsheetApp: {flush() {}, openById: id => libros[id], create: () => { const hs = [hoja('Hoja 1')]; return libros.L1 = {hs, getId: () => 'L1', getUrl: () => 'https://sheet', setSpreadsheetTimeZone() {}, getSheetByName: n => hs.find(h => h.n === n) || null, insertSheet: n => { const h = hoja(n); hs.push(h); return h; }, getSheets: () => [...hs], deleteSheet: h => hs.splice(hs.indexOf(h), 1)}; }},
    DriveApp: {getFolderById: () => raiz, getFileById: () => ({moveTo() {}})}, MailApp: {getRemainingDailyQuota: () => 50, sendEmail: m => correos.push(m)},
    ContentService: {MimeType: {JSON: 'json'}, createTextOutput: t => ({t, setMimeType() { return this; }})},
    ScriptApp: {WeekDay: {MONDAY: 1}, getProjectTriggers: () => trig.map(h => ({getHandlerFunction: () => h})), newTrigger: h => { const b = new Proxy({}, {get: (_, k) => k === 'create' ? () => trig.push(h) : () => b}); return b; }}});
  vm.runInContext(codigo, g);
  return {g, P, correos, trig, raiz, libros, pedir: p => JSON.parse(g.doPost({postData: {contents: JSON.stringify(p)}}).t)};
}
test('instalación, pago, aprobación, comprobante y cierre mensual', () => {
  const x = google(); assert.match(x.pedir({op: 'publico'}).error, /no termina de activar/);
  x.g.prepararTesoreria(); x.g.prepararTesoreria();
  assert.equal(x.P.CLAVE_TESORERO, undefined, 'la clave no debe quedar guardada'); assert.equal(x.P.HUELLA_TESORERO.length, 64); assert.deepEqual(x.trig, ['cierreMensual', 'avisoSemanal']); assert.equal(x.libros.L1.hs.length, 9);
  assert.equal(x.pedir({op: 'entrar', clave: 'otra'}).ok, false); assert.equal(x.pedir({op: 'entrar', clave: 'clave-larga-2'}).datos.rol, 'Protesorero');
  const token = x.pedir({op: 'entrar', clave: 'clave-larga-1'}).datos.token, ok = p => { const r = x.pedir({token, ...p}); assert.equal(r.ok, true, r.error); return r.datos; };
  ok({op: 'ficha', tabla: 'Config', ficha: {clave: 'cuotaMensual', valor: '4000'}});
  const v = ok({op: 'ficha', tabla: 'Voluntarios', ficha: {nombre: '=Ana Pérez', correo: 'ana@ejemplo.cl', desde: '2026-01', cuota: ''}});
  const hoy = ok({op: 'admin'}).hoy, s = crypto.randomUUID(), envio = {op: 'enviar', voluntario: v.id, clase: 'cuota', medio: 'Transferencia', meses: ['2026-01', '2026-02'], fecha: hoy, solicitud: s, archivo: {base64: '/9j/4AAQ'}};
  const m = ok(envio); assert.equal(ok(envio).repetido, true); assert.equal(x.correos.length, 1);
  assert.equal(ok({op: 'resolver', id: m.id, aprobar: true, caja: 'Banco'}).correo, true); assert.equal(x.correos[1].to, 'ana@ejemplo.cl'); assert.equal(x.correos[1].attachments[0].m, 'application/pdf');
  const p = ok({op: 'publico'}); assert.equal(p.saldo, 8000); assert.equal(ok({op: 'miCuenta', voluntario: v.id}).nombre, '=Ana Pérez');
  assert.deepEqual(x.raiz.sub.map(f => f.n), ['Respaldos', 'Comprobantes']);
  ok({op: 'cobrar', voluntarios: [v.id], concepto: 'bonos', monto: '20000'}); assert.equal(ok({op: 'miCuenta', voluntario: v.id}).otras, 20000);
  const lote = crypto.randomUUID(), filas = [1, 2, 3].map(n => ({n, tipo: n === 3 ? 'Egreso' : 'Ingreso', fecha: '2026-03-0' + n, monto: 1000 * n, concepto: n === 3 ? 'supermercado' : 'bingo', caja: 'Banco', detalle: '-texto', documento: '007'}));
  assert.equal(ok({op: 'importar', lote, archivo: 'a.xlsx', filas}).cargados, 3); assert.equal(ok({op: 'publico'}).saldo, 8000); assert.equal(ok({op: 'admin'}).estado.Movimientos.at(-1).documento, '007'); assert.equal(ok({op: 'deshacerCarga', lote}).anulados, 3); assert.equal(ok({op: 'admin'}).estado.Movimientos.length, 4);
  const dc = {clase: 'movs', sub: 'caja', periodo: '2026-02', numero: 21, titulo: 'Caja', archivo: 'c.xlsm', filas: [{n: 1, tipo: 'Egreso', fecha: '2026-02-03', monto: 500, concepto: 'gas', detalle: 'Gas'}]}, l2 = crypto.randomUUID();
  assert.equal(ok({op: 'cargarDoc', lote: l2, doc: dc}).cargados, 1); assert.equal(ok({op: 'cargarDoc', lote: crypto.randomUUID(), doc: dc}).cargados, 0); assert.equal(ok({op: 'admin'}).estado.Cargas[0].periodo, '2026-02'); assert.equal(ok({op: 'deshacerCarga', lote: l2}).anulados, 1);
  x.g.cierreMensual(); const xl = x.correos.at(-1).attachments[0]; assert.match(xl.nombre, /^Rendicion_\d{4}-\d{2}\.xlsx$/); assert.deepEqual([...xl.d].slice(0, 4), [80, 75, 3, 4]); assert.ok([...xl.d].every(n => n >= -128 && n <= 127));
  x.g.avisoSemanal(); assert.match(x.correos.at(-1).subject, /alerta/);
});
