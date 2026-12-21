const {test} = require('node:test'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const N = require('../src/nucleo.js'), Servicio = require('../src/servicio.js');
const JPG = '/9j/4AAQSkZJRgABAQ==', HOY = '2026-12-21';

function montar() {
  const datos = {Config: [{clave: 'cuotaMensual', valor: '5000'}], Movimientos: [], Cobros: [], Cuerpo: [], Cargas: [], Bitacora: [], Actividades: [{id: 'cena', nombre: 'Cena 2026', anio: '2026', activo: 'Sí'}],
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
const compra = (x = {}) => ({op: 'enviar', clase: 'compra', voluntario: 'v1', solicitud: crypto.randomUUID(), fecha: HOY, monto: '15990', documento: '00123', concepto: 'supermercado', archivo: {base64: JPG}, ...x});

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
  t.ok({op: 'registrar', token: tk, solicitud: crypto.randomUUID(), tipo: 'Egreso', concepto: 'supermercado', persona: 'Proveedor Reservado', detalle: 'Detalle privado', caja: 'Efectivo tesorero', monto: '2000', fecha: HOY});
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
  const t = montar(), tk = t.token(), c = {op: 'cobrar', token: tk, voluntarios: ['v1', 'v2'], concepto: 'cenas', actividad: 'cena', monto: '14000', detalle: ''};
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
  assert.deepEqual(x.map(f => [f.tipo, f.monto, f.concepto]), [['Ingreso', 50000, 'bonos'], ['Egreso', 3500, 'bebidas']]);
  const y = interpretar(t, [{nombre: 'Hoja1', filas: [['Fecha', 'Tipo', 'Concepto', 'Monto'], ['2026-01-02', 'EGRESO', 'Flores para funeral', 9000], ['2026-01-02', '', 'Rifa', 9000]]}]).r; assert.equal(y.filas[0].concepto, '+'); assert.equal(y.filas[0].nuevo, 'Flores para funeral'); assert.match(y.filas[1].problema, /ingreso o egreso/);
});
test('un pago de cena en el Excel descuenta el cobro de esa persona', () => {
  const t = montar(), tk = t.token(); t.ok({op: 'cobrar', token: tk, voluntarios: ['v2'], concepto: 'cenas', actividad: 'cena', monto: '14000', detalle: ''});
  const r = interpretar(t, [{nombre: 'Ingresos', filas: [['Fecha', 'Concepto', 'Nombre', 'Monto'], ['2026-12-01', 'Pago de cena', 'Luis Soto', 14000], ['2026-12-02', 'Pago de cena', 'Luis Soto', 14000]]}]).r;
  assert.ok(r.filas[0].cobro); assert.equal(r.filas[1].cobro, undefined); assert.equal(cargar(t, r, crypto.randomUUID(), tk).cargados, 2); assert.equal(N.deudasDe(t.datos.Voluntarios[1], t.datos, HOY).total, 0);
});
test('una cuota sin mes, con nombre ambiguo o monto que no calza no descuenta deuda por error', () => {
  const t = montar(); for (const [id, nombre] of [['v4', 'Eva Díaz Mora'], ['v5', 'Eva Díaz Vera']]) t.datos.Voluntarios.push({id, nombre, correo: '', desde: '2026-11', cuota: '', activo: 'Sí'});
  t.datos.Voluntarios.push({id: 'v3', nombre: 'Ana Pérez Soto', correo: '', desde: '2026-11', cuota: '', activo: 'Sí'});
  const f = interpretar(t, [{nombre: 'Ingresos', filas: [['Fecha', 'Concepto', 'Nombre', 'Monto'], ['2026-12-01', 'Cuota', 'Luis Soto', 5000], ['2026-12-01', 'Cuota', 'Eva Díaz', 5000], ['2026-12-01', 'Cuota', 'Ana Pérez Soto', 7000]]}]).r.filas;
  assert.deepEqual(f[0].meses, ['2026-12']); assert.match(f[0].avisos[0], /más antiguos/); assert.equal(f[1].voluntario, ''); assert.deepEqual(f[1].meses, []); assert.match(f[2].avisos[0], /múltiplo/);
});

// ---------- Formatos de la compañía, con datos inventados ----------
const D = require('../src/detectar.js'), Xlsx = require('../src/xlsx.js');
const libro = (x = {}) => ({nombre: 'Resumen', filas: [[''], ['Rendición Mensual '], [], ['PERIODO: ', 'Del 1 a 30 de Septiembre del 2025', '', '', 'RENDICION N°:', 16], [], ['', 'Fecha', 'Rinde', 'Autoriza', 'Detalle', 'Valor'], [],
  ['EGRESOS', '2025-09-02', 'Ana Pérez', 'Dirección', 'Aseo cuartel', 30000], ['', '2025-08-30', 'Luis Soto', 'Capitanía', 'Reparación B-1', 5000], ['', '', '', '', 'Comisión Mantención Cuenta Corriente', 16000], ['', '', '', '', 'Comisión Transferencia', ''], ['', 'Total Egresos', '', '', '', x.total || 51000], ['Observaciones : '],
  [], ['INGRESOS', '2025-09-05', 'Tesorero', '', 'Cuotas sociales Vol. Ana P. Ago-26 a Sep-26', 10000], ['', '2025-09-06', 'Tesorero', '', 'Ingresos "Bonos de Cooperación" Vol. Luis Soto', 50000], ['', 'Total Ingresos', '', '', '', 60000], ['Observaciones : '], ['Total Movimiento Financiero Mensual', '', '', '', '', 9000]]});
const vacio = {Voluntarios: [], Cargas: [], Movimientos: []}, doc = (t, tk, d, lote = crypto.randomUUID()) => t.ok({op: 'cargarDoc', token: tk, lote, doc: d});
test('caja mensual: reconoce período, cuadra totales y contabiliza en su mes', () => {
  const d = D.caja(libro(), 'x.xlsm'); assert.deepEqual([d.periodo, d.numero, d.filas.length, d.descuadre], ['2025-09', 16, 5, undefined]);
  assert.deepEqual(d.filas.map(f => f.concepto), ['supermercado', 'material-mayor', 'comisiones', 'cuotas', 'bonos']); assert.equal(d.filas[1].fecha, '2025-09-01'); assert.match(d.filas[1].nota, /30-08-2025/); assert.equal(d.filas[2].fecha, '2025-09-30'); assert.match(d.avisos.join(), /Sin monto/);
  assert.equal(D.caja(libro({total: 52000}), 'x').descuadre, true);
  const t = montar(), tk = t.token(); assert.equal(doc(t, tk, d).cargados, 5); assert.equal(doc(t, tk, d).cargados, 0); assert.equal(N.total(N.cajas(t.datos)), 9000);
  assert.deepEqual(N.cuotasDe(t.datos.Voluntarios[0], t.datos, HOY).atrasados, ['2026-10', '2026-11']); assert.deepEqual(N.meses(t.datos, HOY).faltan.length, 14);
  const l = N.libro(t.datos, '2025-09', HOY); assert.equal(l.hojas[0].nombre, 'Rendición'); const otra = D.caja({nombre: 'Rendición', filas: l.hojas[0].filas.map(f => f.map(c => c && typeof c === 'object' ? c.v : c))}, 'y'); assert.deepEqual([otra.periodo, otra.numero, otra.descuadre, otra.filas.length], ['2025-09', 16, undefined, 5]);
});
test('cuotas: meses pagados, parciales, exentos y cuota rebajada', () => {
  const ms = N.rangoMeses('2026-01', '2026-12').map(m => m + '-01'), h = {nombre: 'Cuotas Sociales al 23-Nov-2026', filas: [['Cuota', 1000], ['N°', 'Cargo', 'Nombre', 'Apellido Paterno', 'Apellido Materno', ...ms],
    [1, 'Director', 'Eva', 'Mora', 'Paz', ...Array(9).fill(1000), 0, 0, 0], [2, 'Voluntario', 'Iván', 'Ríos', 'Gil', 'N/A', 'N/A', ...Array(3).fill(800), 400, ...Array(6).fill(0)], [3, 'Insigne', 'Olga', 'Vera', 'Luz', ...Array(4).fill(1000), ...Array(8).fill('N/A')]]}, d = D.cuotas(h, 'c.xlsx');
  const t = montar(); t.datos.Voluntarios = []; doc(t, t.token(), d); const c = t.datos.Voluntarios.map(v => N.cuotasDe(v, t.datos, HOY));
  assert.deepEqual(c.map(x => [x.atrasados.length, x.deuda]), [[2, 2000], [6, 800 * 5 + 400], [0, 0]]); assert.equal(t.datos.Voluntarios[0].cargo, 'Director');
});
test('cena con estado: «Cancelado» es pagado; un pago posterior a la lista descuenta la deuda', () => {
  const d = D.pagos({nombre: '2025', filas: [['CENA ANIVERSARIO 2025'], [], ['N°', 'Nombre', 'Monto', 'Estado'], [1, 'Ana Pérez', 10000, 'Deudor'], [2, 'Luis Soto', 10000, 'Cancelado'], [3, 'Eva Rara', '', 'Deudor'], ['Actualizado al :  1 de Agosto de 2025']]}, 'cena.xlsx');
  assert.deepEqual([d.concepto, d.corte, d.filas.length], ['cenas', '2025-08-01', 2]); assert.match(d.avisos.join(), /Eva Rara/); const t = montar(), tk = t.token(); doc(t, tk, d); const debe = () => N.deudasDe(t.datos.Voluntarios[0], t.datos, HOY).otras; assert.equal(debe(), 10000);
  const m = f => ({clase: 'movs', sub: 'caja', periodo: '2025-08', filas: [{n: 1, tipo: 'Ingreso', fecha: f, monto: 10000, concepto: 'cenas', actividad: 'Cena aniversario 2025', detalle: 'Cena Aniversario 2025 Vol. Ana P.', nombre: 'Ana P.'}]});
  doc(t, tk, m('2025-07-20')); assert.equal(debe(), 10000, 'un pago anterior ya estaba considerado en la lista'); doc(t, tk, m('2025-08-07')); assert.equal(debe(), 0);
});
test('no adivina cuando un nombre calza con dos personas', () => {
  const l = ['Pedro Carlos Rojas Rey', 'Pedro Emilio Rojas Lillo', 'Mario Antonio Campos Mena', 'Mario Antonio Campos Campos', 'Nora Alicia Silva Rey', 'Nora Andrea Gálvez Solís'].map((nombre, id) => ({id, nombre})), b = x => { const r = N.buscarPersona(l, x); return r.v ? r.v.id : r.opciones.length; };
  assert.deepEqual(['Pedro Carlos R.', 'Mario C. C.', 'Mario Campos M.', 'Nora S.', 'Nora Galves'].map(b), [0, 3, 2, 4, 5]); assert.equal(N.buscarPersona(l, 'Pedro Rojas').v, null); assert.equal(N.buscarPersona(l, 'Pedro Rojas').opciones.length, 2); assert.equal(N.buscarPersona(l, 'Pedro').v, null);
});
test('el saldo informado fija el punto de partida y el libro omite meses que ya tienen caja', () => {
  const t = montar(), tk = t.token(); doc(t, tk, D.caja(libro(), 'x')); assert.match(doc(t, tk, {clase: 'apertura', mes: '2025-09', saldo: 109000}).resumen, /100\.000/); assert.equal(N.total(N.cajas(t.datos)), 109000); assert.match(doc(t, tk, {clase: 'apertura', mes: '2025-09', saldo: 5}).resumen, /ya había/);
  const h = {nombre: 'Carga de datos', filas: [['Ítem', 'Mes', 'Año', 'Clase movimiento', 'Concepto', 'Tipo movimiento', 'Fecha transacción', 'Monto', 'Detalle'], [1, 'Agosto', 2025, 'Real', 'Gas', 'Egresos', '', -9000, 'Gas 15 kg'], [2, 'Agosto', 2025, 'Presupuesto', 'Gas', 'Egresos', '', -500, 'x'], [3, 'Septiembre', 2025, 'Real', 'Gas', 'Egresos', '', -700, 'y']]};
  const r = D.ordenar(D.libroDatos(h, 'e'), [], [], t.datos, HOY).docs[0]; assert.equal(r.filas.length, 1); assert.equal(r.filas[0].fecha, '2025-08-31'); assert.equal(r.filas[0].concepto, 'gas');
});
test('registrar persona: datos, meses ya pagados y validaciones', () => {
  const t = montar(), tk = t.token(), f = x => ({op: 'ficha', token: tk, tabla: 'Voluntarios', ficha: {nombre: 'Nueva Persona', cargo: 'Voluntaria', telefono: '+56 9 1234 5678', desde: '2026-01', pagadoHasta: '2026-10', cuota: '', activo: 'Sí', ...x}});
  t.mal(f({telefono: '12'}), /teléfono/); t.mal(f({hasta: '2025-01'}), /último mes/); t.ok(f()); t.mal(f(), /Ya existe/); assert.deepEqual(N.cuotasDe(t.datos.Voluntarios.at(-1), t.datos, HOY).atrasados, ['2026-11']);
});
test('compara la lista de pagos con las cajas, suma a quien no figura y avisa ingresos dobles', () => {
  const m = (id, fecha, voluntario, concepto, monto, x) => ({id, fecha, tipo: 'Ingreso', estado: 'Aprobado', actividad: concepto === 'cuotas' ? '' : 'cena', concepto, voluntario, persona: voluntario, monto, cobro: '', meses: '', detalle: '', ...x});
  const e = {...montar().datos, Cobros: [{id: 'c1', actividad: 'cena', voluntario: 'v1', monto: 20000, abonado: 20000, estado: 'Vigente'}], Movimientos: [m('1', '2026-06-01', 'v2', 'cenas', 5000)]};
  let c = N.conciliar('cena', e); assert.deepEqual([c.lista, c.cajas, c.sumaFuera, c.falta, c.sin.map(x => x.voluntario), Object.keys(c.fuera)], [20000, 5000, 5000, 20000, ['v1'], ['v2']]);
  const bono = {...e, Movimientos: [m('9', '2026-06-01', '', 'bonos', 15000)]}; c = N.conciliar('cena', bono); assert.deepEqual([c.sumaSin, c.sinNombre, c.falta], [20000, 15000, 5000]);
  assert.ok(N.alertas(e, HOY).some(a => /Cena 2026: .*no están en las cajas/.test(a.titulo))); e.Movimientos.push(m('2', '2026-06-02', 'v1', 'cenas', 20000)); assert.equal(N.conciliar('cena', e).falta, 0);
  e.Movimientos.push(m('3', '2026-06-20', 'v2', 'cenas', 5000)); assert.equal(N.dobles(e).length, 1); e.Movimientos[2].fecha = '2026-09-20'; assert.equal(N.dobles(e).length, 0);
  e.Movimientos.push(m('4', '2026-06-01', 'v2', 'cuotas', 5000, {meses: '2026-05'}), m('5', '2026-06-03', 'v2', 'cuotas', 5000, {meses: '2026-06'})); assert.equal(N.dobles(e).length, 0, 'dos meses distintos no son un ingreso doble');
});
test('avisa si la lista del Cuerpo quedó atrasada respecto de las cajas', () => {
  const e = {...montar().datos, Cuerpo: [{id: 'b', fecha: '2026-03-01', monto: 9000, estado: 'Por cobrar'}], Movimientos: []}; assert.equal(N.cuerpoDesde(e).texto, '');
  e.Movimientos.push({id: '1', fecha: '2026-04-01', tipo: 'Egreso', estado: 'Aprobado', concepto: 'prestamos-cby', monto: 7000}, {id: '2', fecha: '2026-02-01', tipo: 'Egreso', estado: 'Aprobado', concepto: 'prestamos-cby', monto: 100});
  assert.equal(N.cuerpoDesde(e).gastos, 7000); assert.match(N.alertas(e, HOY).find(a => a.clase === 'cuerpo').detalle, /7\.000 en gastos nuevos/);
  e.Movimientos.push({id: '3', fecha: '2026-05-01', tipo: 'Ingreso', estado: 'Aprobado', concepto: 'devolucion-cby', monto: 9500}); assert.equal(N.cuerpoDesde(e).devuelto, 9500); e.Cuerpo[0].estado = 'Recibido'; assert.equal(N.cuerpoDesde(e).devuelto, 500);
});
test('datos iniciales nuevos: reemplazan si solo hubo ingresos al panel y preguntan si hubo cambios', () => {
  const g = {window: globalThis.window, localStorage: globalThis.localStorage}, caja = {}, base = {Config: [], Movimientos: [], Voluntarios: []}, b = a => ({accion: a});
  globalThis.localStorage = {getItem: k => caja[k] || null, setItem: (k, v) => { caja[k] = v; }, removeItem: k => delete caja[k]};
  globalThis.window = {DATOS_INICIALES: {...base, version: '2', base: 3, baseAnterior: 2, Bitacora: [b('Entró'), b('Cargó'), b('Cargó')]}}; delete require.cache[require.resolve('../src/demo.js')];
  const crear = guardado => { caja['tesoreria-real-1'] = JSON.stringify(guardado); return require('../src/demo.js').crear(); }, ver = d => JSON.parse(d.respaldo()).version;
  try {
    let d = crear({...base, Bitacora: [b('Entró'), b('Cargó'), b('Entró al modo administrador')]}); assert.equal(d.hayNuevos(), false); assert.equal(ver(d), '2');
    d = crear({...base, Bitacora: [b('Entró'), b('Cargó'), b('Registró')]}); assert.equal(d.hayNuevos(), true); assert.equal(ver(d), undefined, 'no pisa los cambios'); d.usarNuevos(); assert.equal(ver(d), '2'); assert.equal(d.hayNuevos(), false); assert.match(caja['tesoreria-real-1-anterior'], /Registró/);
  } finally { Object.assign(globalThis, g); delete require.cache[require.resolve('../src/demo.js')]; }
});
test('asigna quién pagó a un ingreso sin persona, una sola vez y sin cambiar el monto', () => {
  const t = montar(), tk = t.token(), id = t.ok({op: 'registrar', token: tk, solicitud: crypto.randomUUID(), tipo: 'Ingreso', concepto: 'cenas', actividad: 'cena', monto: '9000', fecha: HOY, caja: 'Banco', detalle: 'Pago de cena'}).id || t.datos.Movimientos.at(-1).id;
  t.ok({op: 'reclasificar', token: tk, id, concepto: 'cenas', actividad: 'cena', voluntario: 'v2'}); const m = t.datos.Movimientos.at(-1); assert.deepEqual([m.voluntario, m.monto, m.concepto], ['v2', 9000, 'cenas']);
  t.mal({op: 'reclasificar', token: tk, id, concepto: 'cenas', actividad: 'cena', voluntario: 'v1'}, /ya tiene una persona/);
});
test('volver a subir una planilla respeta lo anulado a mano, pero permite repetir una carga deshecha', () => {
  const t = montar(), tk = t.token(), d = {clase: 'movs', archivo: 'caja.xlsm', periodo: '2026-05', filas: [{n: 1, tipo: 'Ingreso', fecha: '2026-05-10', monto: 7000, detalle: 'Aporte', concepto: 'campanas'}, {n: 2, tipo: 'Ingreso', fecha: '2026-05-10', monto: 7000, detalle: 'Aporte', concepto: 'campanas'}]};
  const subir = lote => t.ok({op: 'cargarDoc', token: tk, lote, doc: d}).resumen, l1 = crypto.randomUUID(), l2 = crypto.randomUUID(), vivos = () => t.datos.Movimientos.filter(m => m.estado === 'Aprobado');
  assert.match(subir(l1), /2 movimientos nuevos/); t.ok({op: 'anular', token: tk, id: vivos()[0].id, motivo: 'Repetido'}); assert.match(subir(crypto.randomUUID()), /0 movimientos nuevos, 1 ya estaban, 1 anulado/); assert.equal(vivos().length, 1);
  t.ok({op: 'deshacerCarga', token: tk, lote: l1}); assert.match(subir(l2), /1 movimiento nuevo, 1 anulado/); assert.equal(vivos().length, 1);
});
const P = require('../src/publicar.js');
test('página pública: cada código abre solo su cuenta y el archivo no revela nombres ni montos', async () => {
  const t = montar(), tk = t.token(), [c1, c2] = [P.codigo(), P.codigo()]; assert.ok(P.valido(c1));
  t.ok({op: 'codigos', token: tk, lista: [{id: 'v1', codigo: c1}, {id: 'v2', codigo: c2}]});
  const r = await P.crear(t.datos, HOY, 1000), texto = JSON.stringify(r), a = await P.abrir(r.deudas, ' ' + P.bonito(c1).toLowerCase() + ' '), b = await P.abrir(r.deudas, c2);
  assert.equal(a.nombre, 'Ana Pérez'); assert.equal(a.total, N.deudasDe(t.datos.Voluntarios[0], t.datos, HOY).total); assert.ok(a.total > 0); assert.equal(b.nombre, 'Luis Soto');
  assert.equal(await P.abrir(r.deudas, P.codigo()), null); assert.equal(await P.abrir(r.deudas, 'corto'), null);
  assert.doesNotMatch(texto, /Ana|Pérez|Soto|v1"|ejemplo\.cl/); assert.ok(!texto.includes(c1) && !texto.includes(c2)); assert.equal(new Set(r.deudas.lista.map(x => x.d.length)).size, 1, 'todas miden lo mismo');
  const otra = await P.crear(t.datos, HOY, 1000); assert.notEqual(otra.deudas.lista[0].m, r.deudas.lista[0].m); assert.equal((await P.abrir(otra.deudas, c1)).nombre, 'Ana Pérez', 'el código sigue sirviendo al actualizar');
});
test('códigos: se validan, no se repiten y no salen por la vista de voluntarios ni en el historial', () => {
  const t = montar(), tk = t.token(), c = P.codigo(); t.ok({op: 'codigos', token: tk, lista: [{id: 'v1', codigo: c}]});
  t.mal({op: 'codigos', token: tk, lista: [{id: 'v2', codigo: c}]}, /crear los códigos/); t.mal({op: 'codigos', token: tk, lista: [{id: 'v2', codigo: '123'}]}, /crear los códigos/); t.mal({op: 'codigos', token: 'x', lista: []}, /./);
  assert.ok(!JSON.stringify([t.ok({op: 'voluntarios'}), t.ok({op: 'miCuenta', voluntario: 'v1'}), t.ok({op: 'publico'}), t.datos.Bitacora]).includes(c));
  t.datos.Config.push({clave: 'pagina', valor: 'https://ejemplo.cl/t/'}); assert.match(N.recordatorio(t.datos.Voluntarios[0], t.datos, HOY), new RegExp('https://ejemplo.cl/t/#mi-deuda.*' + P.bonito(c)));
});
test('administradores: cada código abre el libro completo; quien se quita o cambia de código queda fuera', async () => {
  const [a, b] = [P.codigo(P.LARGO_ADMIN), P.codigo(P.LARGO_ADMIN)], e = {...montar().datos, Administradores: [{id: 'a', usuario: 'Ana_Perez', nombre: 'Ana Pérez', codigo: a}, {id: 'b', usuario: 'Luis_Soto', nombre: 'Luis Soto', codigo: b}]};
  const s = await P.sellar(e, 'permiso-secreto', 1000), x = await P.abrirAdmin(s, P.bonito(a).toLowerCase()), y = await P.abrirAdmin(s, b);
  assert.deepEqual([x.admin.id, y.admin.id, x.permiso], ['a', 'b', 'permiso-secreto']); assert.deepEqual(x.estado, e);
  assert.doesNotMatch(JSON.stringify(s), /Ana|Luis|Soto|permiso-secreto/); assert.equal(await P.abrirAdmin(s, P.codigo(P.LARGO_ADMIN)), null); assert.equal(await P.abrirAdmin(s, P.codigo()), null);
  const sin = await P.sellar({...e, Administradores: e.Administradores.slice(0, 1)}, '', 1000); assert.equal(await P.abrirAdmin(sin, b), null); await assert.rejects(P.sellar({...e, Administradores: []}, '', 1000), /administradores/);
  assert.equal(P.usuario('Ana_Perez'), P.usuario('ana pérez'));
  const g = await P.guardarCodigo(P.bonito(a), 'mi clave larga', 1000); assert.equal(await P.leerCodigo(g, 'mi clave larga'), a); assert.equal(await P.leerCodigo(g, 'otra clave'), null); assert.ok(!JSON.stringify(g).includes(a));
  const pub = JSON.stringify(await P.crear(e, HOY, 1000)); assert.ok(!pub.includes(a) && !/Ana_Perez/.test(pub));
});
test('publicar en GitHub: un solo cambio, y se detiene si otra persona publicó antes', async () => {
  const R = require('../src/repositorio.js'), original = globalThis.fetch, o = {repo: 'x/y', rama: 'main', token: 't'}, h = []; let actual = await R.sha('viejo'), estado = 200;
  assert.equal(await R.sha('hola\n'), '5c1b14949828006ed75a3e8858957f86a2f7e2eb');
  globalThis.fetch = async (u, c) => {
    const r = u.replace('https://api.github.com/repos/x/y', ''), b = c.body && JSON.parse(c.body), j = d => ({ok: estado < 300, status: estado, json: async () => d, text: async () => 'viejo'}); h.push(c.method + ' ' + r.split('?')[0]); assert.equal(c.headers.Authorization, 'Bearer t');
    if (r.startsWith('/git/ref/')) return j({object: {sha: 'c0'}}); if (r === '/git/commits/c0') return j({tree: {sha: 't0'}}); if (r.startsWith('/contents/')) return j([{path: 'd/privado.json', sha: actual}]);
    if (r === '/git/blobs') return j({sha: await R.sha(b.content)}); if (r === '/git/trees') { assert.equal(b.base_tree, 't0'); assert.equal(b.tree.length, 2); return j({sha: 't1'}); } if (r === '/git/commits') { assert.deepEqual(b.parents, ['c0']); return j({sha: 'c1'}); }
    if (r.startsWith('/git/refs/')) { assert.equal(b.force, false); return j({}); } throw new Error(r);
  };
  try {
    const v = {ruta: 'd/privado.json', sha: await R.sha('viejo')}, f = {'d/publico.json': 'p', 'd/privado.json': 'nuevo'};
    assert.equal(await R.publicar(o, f, v, 'm'), await R.sha('nuevo')); assert.equal(h.at(-1), 'PATCH /git/refs/heads/main');
    actual = 'otro'; h.length = 0; await assert.rejects(R.publicar(o, f, v, 'm'), x => x.clase === 'otro'); assert.ok(!h.some(x => /^(POST|PATCH)/.test(x)), 'no escribe nada');
    estado = 401; await assert.rejects(R.publicar(o, f, v, 'm'), x => x.clase === 'permiso');
  } finally { globalThis.fetch = original; }
});
test('enlace para todos: abre las cuentas activas solo con su llave y no deja nombres a la vista', async () => {
  const b = montar().datos, k = P.codigo(P.LARGO_ADMIN), e = {...b, EnlaceGrupo: k, Voluntarios: b.Voluntarios.map((v, i) => ({...v, activo: i === 1 ? 'No' : 'Sí'}))}, r = await P.crear(e, HOY, 1000), l = await P.abrirGrupo(r.grupo, k);
  assert.deepEqual(l.map(x => x.nombre), e.Voluntarios.filter(v => v.activo === 'Sí').map(v => v.nombre).sort((x, y) => x.localeCompare(y))); const ana = l.find(x => x.nombre === 'Ana Pérez'); assert.equal(ana.total, N.deudasDe(e.Voluntarios[0], e, HOY).total);
  assert.equal(await P.abrirGrupo(r.grupo, P.codigo(P.LARGO_ADMIN)), null); assert.equal(await P.abrirGrupo(undefined, k), null); assert.doesNotMatch(JSON.stringify(r), /Ana|Pérez/); assert.ok(!JSON.stringify(r).includes(k));
  assert.equal((await P.crear(b, HOY, 1000)).grupo, undefined, 'sin enlace no se publica nada');
  e.Config = e.Config.concat({clave: 'pagina', valor: 'https://ejemplo.cl/t/'}); assert.ok(N.recordatorio(e.Voluntarios[0], e, HOY).includes('https://ejemplo.cl/t/#grupo=' + k));
});
