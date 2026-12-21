const {test} = require('node:test'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const N = require('../src/nucleo.js'), Servicio = require('../src/servicio.js');
const JPG = '/9j/4AAQSkZJRgABAQ==', HOY = '2026-12-21';

function montar() {
  const datos = {Config: [{clave: 'cuotaMensual', valor: '5000'}], Movimientos: [], Cobros: [], Bitacora: [], Actividades: [{id: 'cena', nombre: 'Cena 2026', anio: '2026', activo: 'Sí'}],
    Conceptos: N.CONCEPTOS_INICIALES.map(c => ({id: c[0], nombre: c[1], tipo: c[2], activo: 'Sí'})),
    Voluntarios: [{id: 'v1', nombre: 'Ana Pérez', correo: 'ana@ejemplo.cl', desde: '2026-08', cuota: '', activo: 'Sí'}, {id: 'v2', nombre: 'Luis Soto', correo: '', desde: '2026-12', cuota: '', activo: 'Sí'}]};
  const correos = [], archivos = [], ses = {}, lim = {}; let falla = false;
  const copia = x => JSON.parse(JSON.stringify(x));
  const s = Servicio.crear({leer: t => copia(datos[t]), agregar: (t, f) => datos[t].push(copia(f)), agregarVarios: (t, l) => datos[t].push(...copia(l)), guardarVarios: (t, l) => l.forEach(f => { datos[t] = datos[t].map(x => x.id === f.id ? copia(f) : x); }), guardar: (t, f) => { const k = t === 'Config' ? 'clave' : 'id'; datos[t] = datos[t].map(x => x[k] === f[k] ? copia(f) : x); }}, {
    hoy: () => HOY, ahora: () => HOY + ' 10:00', uuid: () => crypto.randomUUID(), guardarArchivo: a => { archivos.push(a); return 'https://drive.example/' + archivos.length; },
    correo: c => { if (falla) throw new Error('sin correo'); correos.push(c); }, comprobantePdf: () => 'pdf', sesion: {crear: r => { const t = crypto.randomUUID(); ses[t] = r; return t; }, leer: t => ses[t], cerrar: t => delete ses[t]},
    verificarClave: c => c === 'buena' ? 'Tesorero' : '', limite: (n, m, _, mirar) => { if ((lim[n] || 0) >= m) { const e = new Error('Demasiados intentos'); e.visible = true; throw e; } if (!mirar) lim[n] = (lim[n] || 0) + 1; }});
  const ok = p => { const r = s.atender(p); assert.equal(r.ok, true, r.error); return r.datos; }, mal = (p, re) => { const r = s.atender(p); assert.equal(r.ok, false, 'debía fallar'); assert.match(r.error, re); };
  return {datos, correos, archivos, ok, mal, cortarCorreo: () => { falla = true; }, token: () => ok({op: 'entrar', clave: 'buena'}).token};
}
const cuota = (x = {}) => ({op: 'enviar', clase: 'cuota', voluntario: 'v1', solicitud: crypto.randomUUID(), medio: 'Efectivo', recibe: 'protesorero', fecha: HOY, meses: ['2026-08', '2026-09'], ...x});
const compra = (x = {}) => ({op: 'enviar', clase: 'compra', voluntario: 'v1', solicitud: crypto.randomUUID(), fecha: HOY, monto: '15990', documento: '00123', concepto: 'aseo', archivo: {base64: JPG}, ...x});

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
  t.ok(compra({voluntario: 'v2', documento: '123'})); assert.equal(N.repetidas(t.datos).length, 1); assert.match(t.correos.at(-1).asunto, /REVISAR/);
});
test('sin sesión no se administra; los intentos de clave se limitan', () => {
  const t = montar(); for (const op of ['admin', 'resolver', 'registrar', 'anular', 'ficha', 'recordar', 'cobrar', 'anularCobro', 'importar', 'deshacerCarga']) t.mal({op, token: 'x'}, /sesión/);
  t.mal({op: 'constructor'}, /desconocida/); t.mal(cuota({voluntario: 'zz'}), /Elige tu nombre/); t.mal(cuota({voluntario: ''}), /Elige tu nombre/);
  for (let i = 0; i < 8; i++) t.mal({op: 'entrar', clave: 'mala'}, /incorrecta/); t.mal({op: 'entrar', clave: 'buena'}, /Demasiados/);
});
test('la vista pública no entrega nombres, correos ni códigos', () => {
  const t = montar(); t.ok(cuota()); const tk = t.token(); t.ok({op: 'resolver', token: tk, id: t.datos.Movimientos[0].id, aprobar: true, caja: 'Efectivo tesorero'});
  t.ok({op: 'registrar', token: tk, solicitud: crypto.randomUUID(), tipo: 'Egreso', concepto: 'aseo', persona: 'Proveedor Reservado', detalle: 'Detalle privado', caja: 'Efectivo tesorero', monto: '2000', fecha: HOY});
  const s = JSON.stringify(t.ok({op: 'publico'})); assert.doesNotMatch(s, /Ana|Pérez|ejemplo\.cl|AAAA|Reservado|privado|drive/);
  const mia = JSON.stringify(t.ok({op: 'miCuenta', voluntario: 'v2'})); assert.doesNotMatch(mia, /Ana|ana@/);
  const lista = t.ok({op: 'voluntarios'}).lista; assert.deepEqual(Object.keys(lista[0]), ['id', 'nombre']);
  t.ok({op: 'ficha', token: tk, tabla: 'Config', ficha: {clave: 'cuentasPublicas', valor: 'No'}}); assert.deepEqual(Object.keys(t.ok({op: 'publico'})).sort(), ['cerrada', 'compania']);
});
test('si falla el correo, el pago igual queda guardado', () => { const t = montar(); t.cortarCorreo(); assert.equal(t.ok(cuota()).aviso, false); const r = t.ok({op: 'resolver', token: t.token(), id: t.datos.Movimientos[0].id, aprobar: true, caja: 'Efectivo tesorero'}); assert.equal(r.correo, false); assert.equal(t.datos.Movimientos[0].estado, 'Aprobado'); });
test('anular exige motivo, conserva el registro y libera los meses', () => {
  const t = montar(), tk = t.token(), r = t.ok({op: 'registrar', token: tk, solicitud: crypto.randomUUID(), tipo: 'Ingreso', concepto: 'cuotas', voluntario: 'v1', meses: ['2026-08'], caja: 'Banco', fecha: HOY});
  t.mal({op: 'anular', token: tk, id: r.id}, /motivo/); t.ok({op: 'anular', token: tk, id: r.id, motivo: 'Error de digitación'});
  assert.equal(t.datos.Movimientos.length, 1); assert.equal(N.total(N.cajas(t.datos)), 0); assert.equal(N.cuotasDe(t.datos.Voluntarios[0], t.datos, HOY).atrasados.length, 4);
});
test('fechas futuras o imposibles y montos con puntos se rechazan', () => { const t = montar(); t.mal(compra({fecha: '2026-12-22'}), /futuro/); t.mal(compra({fecha: '2026-02-30'}), /válida/); t.mal(compra({monto: '15.990'}), /sin puntos/); t.mal(compra({monto: '-5'}), /monto/); });
test('monto en palabras', () => { for (const [n, s] of [[1, 'un peso'], [5000, 'cinco mil pesos'], [21000, 'veintiún mil pesos'], [31001, 'treinta y un mil un pesos'], [1000000, 'un millón de pesos'], [2150300, 'dos millones ciento cincuenta mil trescientos pesos']]) assert.equal(N.enPalabras(n), s); });

test('cenas y talonarios: se asignan una vez, admiten abonos y no se pagan de más', () => {
  const t = montar(), tk = t.token(), c = {op: 'cobrar', token: tk, voluntarios: ['v1', 'v2'], concepto: 'cena-pago', actividad: 'cena', monto: '14000', detalle: ''};
  assert.equal(t.ok(c).creados, 2); assert.equal(t.ok(c).creados, 0); const id = t.datos.Cobros[0].id, deuda = () => N.deudasDe(t.datos.Voluntarios[0], t.datos, HOY);
  assert.equal(deuda().total, 34000); const pago = x => ({op: 'enviar', clase: 'cobro', voluntario: 'v1', cobro: id, monto: '4000', medio: 'Efectivo', fecha: HOY, solicitud: crypto.randomUUID(), ...x});
  t.mal(pago({monto: '14001'}), /máximo/); t.mal(pago({voluntario: 'v2'}), /ya no existe/); const m = t.ok(pago()).id; assert.equal(deuda().otras, 10000); assert.equal(deuda().cobros[0].proceso, 4000);
  t.ok({op: 'resolver', token: tk, id: m, aprobar: false, nota: 'No lo recibí'}); assert.equal(deuda().otras, 14000);
  t.ok({op: 'registrar', token: tk, tipo: 'Ingreso', voluntario: 'v1', cobro: id, monto: '14000', caja: 'Banco', fecha: HOY, solicitud: crypto.randomUUID()}); assert.equal(deuda().otras, 0); assert.equal(t.datos.Movimientos.at(-1).actividad, 'cena');
  t.mal({op: 'anularCobro', token: tk, id}, /ya tiene pagos/); t.ok({op: 'anularCobro', token: tk, id: t.datos.Cobros[1].id});
});
const I = require('../src/importar.js');
const interpretar = (t, hojas, archivo = 'libro.xlsx') => { const p = I.preparar({archivo, hojas}); return {p, r: I.interpretar(p, t.datos, HOY)}; };
const cargar = (t, r, lote, tk) => t.ok({op: 'importar', token: tk, lote, archivo: 'libro.xlsx', filas: r.filas.filter(f => f.incluir)});
test('Excel con hojas Ingresos y Egresos: reconoce títulos, ignora totales y no duplica', () => {
  const t = montar(), tk = t.token(), hojas = [
    {nombre: 'INGRESOS', filas: [['Tesorería 2026'], [], ['FECHA', 'CONCEPTO', 'NOMBRE', 'VALOR', 'MES'], ['2026-09-10', 'Cuota social', 'Pérez Ana', 10000, 'agosto y septiembre'], ['05/12/2026', 'Cerveza cena 2026', '', '$ 120.000', ''], ['TOTAL', '', '', 130000]]},
    {nombre: 'EGRESOS', filas: [['Fecha', 'Descripción', 'N° Boleta', 'Monto'], ['2026-12-03', 'Carne para la cena', '00451', 85990], ['', 'Sin fecha', '', 5000], ['2027-01-01', 'Futuro', '', 100]]}];
  const {r} = interpretar(t, hojas); assert.equal(r.filas.length, 5); const [a, b, c, d, f] = r.filas;
  assert.deepEqual([a.tipo, a.concepto, a.voluntario, a.monto, a.meses], ['Ingreso', 'cuotas', 'v1', 10000, ['2026-08', '2026-09']]); assert.deepEqual([b.fecha, b.monto, b.concepto, b.actividad], ['2026-12-05', 120000, 'barra', 'cena']);
  assert.deepEqual([c.tipo, c.concepto, c.documento], ['Egreso', 'alimentacion', '00451']); assert.match(d.problema, /fecha/); assert.match(f.problema, /futuro/);
  const lote = crypto.randomUUID(); assert.equal(cargar(t, r, lote, tk).cargados, 3); assert.equal(cargar(t, r, lote, tk).cargados, 0, 'reintentar no duplica'); assert.equal(N.cajas(t.datos).Banco, 44010);
  assert.deepEqual(N.cuotasDe(t.datos.Voluntarios[0], t.datos, HOY).atrasados, ['2026-10', '2026-11']); assert.deepEqual(t.datos.Movimientos.map(m => m.folio), ['ING-2026-0001', 'EGR-2026-0001', 'ING-2026-0002']);
  const otra = interpretar(t, hojas).r; assert.equal(otra.filas.filter(x => x.incluir).length, 0, 'volver a subirlo avisa que ya existe');
  assert.equal(t.ok({op: 'deshacerCarga', token: tk, lote}).anulados, 3); assert.equal(N.total(N.cajas(t.datos)), 0);
});
test('Excel con columnas Ingreso y Egreso en la misma hoja, o tipo por fila', () => {
  const t = montar(), x = interpretar(t, [{nombre: 'Libro', filas: [['Fecha', 'Detalle', 'Ingreso', 'Egreso', 'Saldo'], ['2026-01-02', 'Rifa', 50000, '', 50000], ['2026-01-03', 'Hielo', '', '3.500', 46500]]}]).r.filas;
  assert.deepEqual(x.map(f => [f.tipo, f.monto, f.concepto]), [['Ingreso', 50000, 'talonarios'], ['Egreso', 3500, 'bebidas']]);
  const y = interpretar(t, [{nombre: 'Hoja1', filas: [['Fecha', 'Tipo', 'Concepto', 'Monto'], ['2026-01-02', 'EGRESO', 'Flores para funeral', 9000], ['2026-01-02', '', 'Rifa', 9000]]}]).r; assert.equal(y.filas[0].concepto, '+'); assert.equal(y.filas[0].nuevo, 'Flores para funeral'); assert.match(y.filas[1].problema, /ingreso o egreso/);
});
test('un pago de cena en el Excel descuenta el cobro de esa persona', () => {
  const t = montar(), tk = t.token(); t.ok({op: 'cobrar', token: tk, voluntarios: ['v2'], concepto: 'cena-pago', actividad: 'cena', monto: '14000', detalle: ''});
  const r = interpretar(t, [{nombre: 'Ingresos', filas: [['Fecha', 'Concepto', 'Nombre', 'Monto'], ['2026-12-01', 'Pago de cena', 'Luis Soto', 14000], ['2026-12-02', 'Pago de cena', 'Luis Soto', 14000]]}]).r;
  assert.ok(r.filas[0].cobro); assert.equal(r.filas[1].cobro, undefined); assert.equal(cargar(t, r, crypto.randomUUID(), tk).cargados, 2); assert.equal(N.deudasDe(t.datos.Voluntarios[1], t.datos, HOY).total, 0);
});
test('una cuota sin mes, con nombre ambiguo o monto que no calza no descuenta deuda por error', () => {
  const t = montar(); for (const [id, nombre] of [['v4', 'Eva Díaz Mora'], ['v5', 'Eva Díaz Vera']]) t.datos.Voluntarios.push({id, nombre, correo: '', desde: '2026-11', cuota: '', activo: 'Sí'});
  t.datos.Voluntarios.push({id: 'v3', nombre: 'Ana Pérez Soto', correo: '', desde: '2026-11', cuota: '', activo: 'Sí'});
  const f = interpretar(t, [{nombre: 'Ingresos', filas: [['Fecha', 'Concepto', 'Nombre', 'Monto'], ['2026-12-01', 'Cuota', 'Luis Soto', 5000], ['2026-12-01', 'Cuota', 'Eva Díaz', 5000], ['2026-12-01', 'Cuota', 'Ana Pérez Soto', 7000]]}]).r.filas;
  assert.deepEqual(f[0].meses, ['2026-12']); assert.match(f[0].avisos[0], /más antiguos/); assert.equal(f[1].voluntario, ''); assert.deepEqual(f[1].meses, []); assert.match(f[2].avisos[0], /múltiplo/);
});
