const {test} = require('node:test'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const N = require('../src/nucleo.js'), Servicio = require('../src/servicio.js');
const JPG = '/9j/4AAQSkZJRgABAQ==', HOY = '2026-12-21';

function montar() {
  const datos = {Config: [{clave: 'cuotaMensual', valor: '5000'}], Movimientos: [], Bitacora: [], Actividades: [{id: 'cena', nombre: 'Cena 2026', anio: '2026', activo: 'Sí'}],
    Conceptos: N.CONCEPTOS_INICIALES.map(c => ({id: c[0], nombre: c[1], tipo: c[2], activo: 'Sí'})),
    Voluntarios: [{id: 'v1', nombre: 'Ana Pérez', codigo: 'AAAA-1111', correo: 'ana@ejemplo.cl', desde: '2026-08', cuota: '', activo: 'Sí'}, {id: 'v2', nombre: 'Luis Soto', codigo: 'BBBB-2222', correo: '', desde: '2026-12', cuota: '', activo: 'Sí'}]};
  const correos = [], archivos = [], ses = {}, lim = {}; let falla = false;
  const copia = x => JSON.parse(JSON.stringify(x));
  const s = Servicio.crear({leer: t => copia(datos[t]), agregar: (t, f) => datos[t].push(copia(f)), guardar: (t, f) => { const k = t === 'Config' ? 'clave' : 'id'; datos[t] = datos[t].map(x => x[k] === f[k] ? copia(f) : x); }}, {
    hoy: () => HOY, ahora: () => HOY + ' 10:00', uuid: () => crypto.randomUUID(), codigo: () => 'CCCC-3333', guardarArchivo: a => { archivos.push(a); return 'https://drive.example/' + archivos.length; },
    correo: c => { if (falla) throw new Error('sin correo'); correos.push(c); }, comprobantePdf: () => 'pdf', sesion: {crear: r => { const t = crypto.randomUUID(); ses[t] = r; return t; }, leer: t => ses[t], cerrar: t => delete ses[t]},
    verificarClave: c => c === 'buena' ? 'Tesorero' : '', limite: (n, m, _, mirar) => { if ((lim[n] || 0) >= m) { const e = new Error('Demasiados intentos'); e.visible = true; throw e; } if (!mirar) lim[n] = (lim[n] || 0) + 1; }});
  const ok = p => { const r = s.atender(p); assert.equal(r.ok, true, r.error); return r.datos; }, mal = (p, re) => { const r = s.atender(p); assert.equal(r.ok, false, 'debía fallar'); assert.match(r.error, re); };
  return {datos, correos, archivos, ok, mal, cortarCorreo: () => { falla = true; }, token: () => ok({op: 'entrar', clave: 'buena'}).token};
}
const cuota = (x = {}) => ({op: 'enviar', clase: 'cuota', codigo: 'aaaa1111', solicitud: crypto.randomUUID(), medio: 'Efectivo', recibe: 'protesorero', fecha: HOY, meses: ['2026-08', '2026-09'], ...x});
const compra = (x = {}) => ({op: 'enviar', clase: 'compra', codigo: 'AAAA-1111', solicitud: crypto.randomUUID(), fecha: HOY, monto: '15990', documento: '00123', concepto: 'aseo', archivo: {base64: JPG}, ...x});

test('tres meses atrasados activan la alerta; el mes en curso no cuenta como atraso', () => {
  const t = montar(), e = {...t.datos}, c = N.cuotasDe(e.Voluntarios[0], e, HOY);
  assert.deepEqual(c.atrasados, ['2026-08', '2026-09', '2026-10', '2026-11']); assert.equal(c.deuda, 20000); assert.equal(c.alerta, true); assert.equal(c.debeActual, true);
  assert.equal(N.cuotasDe(e.Voluntarios[1], e, HOY).alerta, false);
  assert.equal(N.cuotasDe({...e.Voluntarios[0], desde: '2026-10'}, e, HOY).alerta, false); assert.equal(N.cuotasDe({...e.Voluntarios[0], desde: '2026-09'}, e, HOY).alerta, true);
});
test('el efectivo queda en proceso, no suma en caja y solo entra cuando se confirma', () => {
  const t = montar(), id = t.ok(cuota()).id, tk = t.token();
  assert.equal(N.total(N.cajas(t.datos)), 0); assert.equal(t.datos.Movimientos[0].estado, 'En proceso'); assert.equal(t.datos.Movimientos[0].monto, 10000);
  t.mal({op: 'resolver', token: tk, id, aprobar: true, caja: 'Banco'}, /efectivo entra/);
  const r = t.ok({op: 'resolver', token: tk, id, aprobar: true, caja: 'Efectivo protesorero'});
  assert.equal(r.folio, 'ING-2026-0001'); assert.equal(N.cajas(t.datos)['Efectivo protesorero'], 10000); assert.match(r.comprobante.palabras, /diez mil pesos/);
  assert.equal(t.correos.at(-1).para, 'ana@ejemplo.cl'); assert.equal(t.correos.at(-1).adjunto, 'pdf');
  t.mal({op: 'resolver', token: tk, id, aprobar: true, caja: 'Efectivo protesorero'}, /ya fue resuelto/);
  t.ok({op: 'registrar', token: tk, solicitud: crypto.randomUUID(), tipo: 'Traspaso', caja: 'Efectivo protesorero', cajaDestino: 'Banco', monto: '10000', fecha: HOY});
  assert.deepEqual(N.cajas(t.datos), {Banco: 10000, 'Efectivo tesorero': 0, 'Efectivo protesorero': 0}); assert.equal(N.resumen(t.datos, '2026').ingresos, 10000);
});
test('no se puede pagar dos veces el mismo mes ni inventar el monto', () => {
  const t = montar(); t.ok(cuota({monto: '1'})); assert.equal(t.datos.Movimientos[0].monto, 10000);
  t.mal(cuota({meses: ['2026-09']}), /en proceso/); t.mal(cuota({meses: ['2026-07']}), /no corresponde/); t.mal(cuota({meses: []}), /al menos un mes/);
});
test('la foto es obligatoria en compras y transferencias, y se revisa el tipo real', () => {
  const t = montar(); t.mal(compra({archivo: null}), /Falta la foto/); t.mal(cuota({medio: 'Transferencia'}), /Falta la foto/); t.mal(compra({archivo: {base64: 'PHNjcmlwdD4='}}), /foto JPG/);
  t.ok(compra()); assert.equal(t.archivos[0].mime, 'image/jpeg'); assert.match(t.archivos[0].nombre, /^2026-12-21_Egreso_Ana-Perez_00123\.jpg$/); assert.equal(t.datos.Movimientos.length, 1);
});
test('reintentar un envío no lo duplica y una boleta repetida genera aviso', () => {
  const t = montar(), p = compra(); t.ok(p); assert.equal(t.ok(p).repetido, true); assert.equal(t.datos.Movimientos.length, 1);
  t.ok(compra({codigo: 'BBBB2222', documento: '123'})); assert.equal(N.repetidas(t.datos).length, 1); assert.match(t.correos.at(-1).asunto, /REVISAR/);
});
test('sin sesión no se administra; claves y códigos errados se limitan', () => {
  const t = montar(); for (const op of ['admin', 'resolver', 'registrar', 'anular', 'ficha', 'recordar']) t.mal({op, token: 'x'}, /sesión/);
  t.mal({op: 'constructor'}, /desconocida/); t.mal(cuota({codigo: 'ZZZZ9999'}), /no existe/); t.mal(cuota({codigo: ''}), /no existe/);
  for (let i = 0; i < 8; i++) t.mal({op: 'entrar', clave: 'mala'}, /incorrecta/); t.mal({op: 'entrar', clave: 'buena'}, /Demasiados/);
});
test('la vista pública no entrega nombres, correos ni códigos', () => {
  const t = montar(); t.ok(cuota()); const tk = t.token(); t.ok({op: 'resolver', token: tk, id: t.datos.Movimientos[0].id, aprobar: true, caja: 'Efectivo tesorero'});
  t.ok({op: 'registrar', token: tk, solicitud: crypto.randomUUID(), tipo: 'Egreso', concepto: 'aseo', persona: 'Proveedor Reservado', detalle: 'Detalle privado', caja: 'Efectivo tesorero', monto: '2000', fecha: HOY});
  const s = JSON.stringify(t.ok({op: 'publico'})); assert.doesNotMatch(s, /Ana|Pérez|ejemplo\.cl|AAAA|Reservado|privado|drive/);
  const mia = JSON.stringify(t.ok({op: 'miCuenta', codigo: 'BBBB2222'})); assert.doesNotMatch(mia, /Ana|AAAA|ana@/);
});
test('si falla el correo, el pago igual queda guardado', () => { const t = montar(); t.cortarCorreo(); assert.equal(t.ok(cuota()).aviso, false); const r = t.ok({op: 'resolver', token: t.token(), id: t.datos.Movimientos[0].id, aprobar: true, caja: 'Efectivo tesorero'}); assert.equal(r.correo, false); assert.equal(t.datos.Movimientos[0].estado, 'Aprobado'); });
test('anular exige motivo, conserva el registro y libera los meses', () => {
  const t = montar(), tk = t.token(), r = t.ok({op: 'registrar', token: tk, solicitud: crypto.randomUUID(), tipo: 'Ingreso', concepto: 'cuotas', voluntario: 'v1', meses: ['2026-08'], caja: 'Banco', fecha: HOY});
  t.mal({op: 'anular', token: tk, id: r.id}, /motivo/); t.ok({op: 'anular', token: tk, id: r.id, motivo: 'Error de digitación'});
  assert.equal(t.datos.Movimientos.length, 1); assert.equal(N.total(N.cajas(t.datos)), 0); assert.equal(N.cuotasDe(t.datos.Voluntarios[0], t.datos, HOY).atrasados.length, 4);
});
test('fechas futuras o imposibles y montos con puntos se rechazan', () => { const t = montar(); t.mal(compra({fecha: '2026-12-22'}), /futuro/); t.mal(compra({fecha: '2026-02-30'}), /válida/); t.mal(compra({monto: '15.990'}), /sin puntos/); t.mal(compra({monto: '-5'}), /monto/); });
test('monto en palabras', () => { for (const [n, s] of [[1, 'un peso'], [5000, 'cinco mil pesos'], [21000, 'veintiún mil pesos'], [31001, 'treinta y un mil un pesos'], [1000000, 'un millón de pesos'], [2150300, 'dos millones ciento cincuenta mil trescientos pesos']]) assert.equal(N.enPalabras(n), s); });
