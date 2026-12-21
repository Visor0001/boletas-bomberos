/** Demostración en el navegador: mismas reglas, datos ficticios y nada sale del equipo. */
var Demo = (function () {
  'use strict';
  var LLAVE = typeof window !== 'undefined' && window.DATOS_INICIALES ? 'tesoreria-real-1' : 'tesoreria-demo-3';
  function ahora() { var d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16).replace('T', ' '); }
  function hoy() { return ahora().slice(0, 10); }
  function uuid() { return crypto.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, function (c) { return (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16); }); }

  function semilla() {
    var N = Nucleo, t = {modo: 'demo', Bitacora: [], Movimientos: [], Cobros: [], Cuerpo: [], Cargas: []}, n = 0, folios = {}, fin = hoy().slice(0, 7);
    t.Config = N.CONFIG_INICIAL.map(function (c) { return {clave: c[0], valor: c[1], descripcion: c[2]}; });
    [['compania', 'Compañía de Bomberos (demo)'], ['cuotaMensual', '5000'], ['tesorero', 'Tesorero'], ['protesorero', 'Protesorero']].forEach(function (x) { t.Config.filter(function (c) { return c.clave === x[0]; })[0].valor = x[1]; });
    t.Conceptos = N.CONCEPTOS_INICIALES.map(function (c) { return {id: c[0], nombre: c[1], tipo: c[2], activo: 'Sí'}; });
    t.Actividades = [['cena25', 'Cena 2025', '2025'], ['bingo26', 'Bingo 2026', '2026'], ['tal26', 'Talonarios 2026', '2026'], ['cena26', 'Cena 2026', '2026']].map(function (a) { return {id: a[0], nombre: a[1], anio: a[2], activo: 'Sí', ingresos: '', egresos: '', nota: ''}; });
    // nombre, cuotas atrasadas al día de hoy, cuota especial
    var gente = [['Camila Rebolledo Vera', 0, ''], ['Bastián Ormeño Lara', 4, ''], ['Josefa Cid Montero', 0, ''], ['Matías Salgado Ruiz', 1, ''], ['Valentina Paredes Soto', 0, ''], ['Ignacio Bello Fuentes', 0, ''],
      ['Rosario Henríquez Mora', 6, ''], ['Tomás Arriagada Pinto', 0, ''], ['Paula Quezada León', 2, ''], ['Diego Sanhueza Ríos', 0, ''], ['Antonia Muñoz Carvajal', 0, ''], ['Benjamín Figueroa Tapia', 0, ''],
      ['Catalina Navarrete Díaz', 1, ''], ['Hernán Villablanca Rojas', 0, 0], ['Elisa Cárcamo Oñate', 0, ''], ['Gabriel Neira Sepúlveda', 3, ''], ['Marcela Toro Aguilera', 0, ''], ['Rodrigo Peña Valdés', 0, ''], ['Sofía Barrientos Leiva', 2, ''], ['Vicente Godoy Inostroza', 0, '']];
    t.Voluntarios = gente.map(function (g, i) { return {id: 'v' + (i + 1), nombre: g[0], cargo: i % 5 ? 'Voluntario' : 'Voluntario Honorario', correo: i % 3 ? '' : 'voluntario' + (i + 1) + '@ejemplo.cl', telefono: '', hasta: '', pagadas: '', parciales: '', desde: '2025-01', cuota: g[2], activo: 'Sí'}; });

    function mov(o) {
      var m = {}; N.TABLAS.Movimientos.forEach(function (k) { m[k] = ''; });
      Object.keys(o).forEach(function (k) { m[k] = o[k]; });
      if (m.fecha > hoy()) return;
      m.id = 'demo' + (++n); m.solicitud = m.id; m.estado = o.estado || 'Aprobado'; m.creado = m.creado || m.fecha + ' 12:00'; m.creadoPor = m.persona || 'Tesorero';
      if (!m.medio) m.medio = m.caja === 'Banco' ? 'Transferencia' : 'Efectivo';
      if (m.estado === 'Aprobado') { m.resuelto = m.fecha + ' 19:30'; m.resueltoPor = m.caja === 'Efectivo protesorero' ? 'Protesorero' : 'Tesorero'; }
      t.Movimientos.push(m);
    }
    mov({tipo: 'Saldo inicial', fecha: '2025-01-02', monto: 420000, caja: 'Banco', detalle: 'Saldo recibido de la gestión anterior'});
    mov({tipo: 'Saldo inicial', fecha: '2025-01-02', monto: 65000, caja: 'Efectivo tesorero', detalle: 'Caja chica recibida'});
    gente.forEach(function (g, i) {
      if (g[2] === 0) return;
      // Quien debe N meses pagó hasta el mes N+1 anterior; quien está al día pagó hasta el mes pasado o el actual.
      var ultimo = N.sumarMes(fin, g[1] ? -g[1] - 1 : i % 2 ? 0 : -1), meses = N.rangoMeses('2025-01', ultimo), paso = 1 + i % 3;
      for (var k = 0; k < meses.length; k += paso) {
        var grupo = meses.slice(k, k + paso), cuando = grupo[grupo.length - 1] + '-' + ('0' + (4 + (i * 5 + k) % 16)).slice(-2);
        mov({tipo: 'Ingreso', fecha: cuando > hoy() ? hoy() : cuando, concepto: 'cuotas', monto: grupo.length * 5000, meses: grupo.join(','), voluntario: 'v' + (i + 1), persona: g[0], respaldo: i % 4 === 3 ? '' : 'ejemplo', caja: i % 4 === 3 ? (i % 8 === 7 ? 'Efectivo protesorero' : 'Efectivo tesorero') : 'Banco'});
      }
    });
    var E = 'Efectivo tesorero', P = 'Efectivo protesorero', B = 'Banco';
    [['Ingreso', '2025-11-15', 'cenas', 'cena25', 540000, B, '45 adhesiones'], ['Ingreso', '2025-11-22', 'entradas', 'cena25', 96000, E, 'Puerta'], ['Ingreso', '2025-11-22', 'barra', 'cena25', 312500, E, 'Venta de cerveza y bebidas'],
      ['Egreso', '2025-11-20', 'alimentacion', 'cena25', 398700, B, 'Carnes, verduras y pan', '0048213'], ['Egreso', '2025-11-21', 'bebidas', 'cena25', 187900, E, 'Cerveza y bebidas', '0009120'], ['Egreso', '2025-11-22', 'servicios', 'cena25', 60000, E, 'Amplificación', '312'],
      ['Traspaso', '2025-11-28', '', '', 180000, E, 'Depósito de la cena', '', B], ['Egreso', '2025-06-12', 'material-menor', '', 142300, B, 'Guantes y linternas', '77120'], ['Ingreso', '2025-08-09', 'campanas', '', 150000, B, 'Aporte de vecinos'],
      ['Egreso', '2026-02-18', 'supermercado', '', 38450, E, 'Artículos de aseo', '0201884'], ['Egreso', '2026-04-10', 'material-menor', '', 219990, B, 'Mangueras de jardín y herramientas', '88341'],
      ['Ingreso', '2026-07-11', 'bingo', 'bingo26', 468000, E, '234 cartones'], ['Ingreso', '2026-07-11', 'barra', 'bingo26', 121500, P, 'Quiosco'], ['Egreso', '2026-07-09', 'premios', 'bingo26', 176800, B, 'Premios principales', '0015520'], ['Egreso', '2026-07-08', 'imprenta', 'bingo26', 42000, E, 'Cartones', '1904'],
      ['Traspaso', '2026-07-14', '', '', 400000, E, 'Depósito del bingo', '', B], ['Ingreso', '2026-09-26', 'bonos', 'tal26', 372000, B, '186 números'], ['Egreso', '2026-09-02', 'imprenta', 'tal26', 58500, B, 'Impresión de talonarios', '2011'], ['Egreso', '2026-09-27', 'premios', 'tal26', 99990, B, 'Premio mayor', '0033417'],
      ['Ingreso', '2026-11-27', 'cenas', 'cena26', 616000, B, '44 adhesiones'], ['Ingreso', '2026-12-05', 'entradas', 'cena26', 84000, P, 'Puerta'], ['Ingreso', '2026-12-05', 'barra', 'cena26', 351000, E, 'Venta de cerveza y bebidas'],
      ['Egreso', '2026-12-03', 'alimentacion', 'cena26', 447350, B, 'Carnes, ensaladas y postres', '0061877'], ['Egreso', '2026-12-04', 'bebidas', 'cena26', 203400, E, 'Cerveza y bebidas', '0012255'], ['Egreso', '2026-12-05', 'servicios', 'cena26', 70000, E, 'Amplificación', '']]
      .forEach(function (x) { mov({tipo: x[0], fecha: x[1], concepto: x[2], actividad: x[3], monto: x[4], caja: x[5], detalle: x[6], documento: x[7] || '', cajaDestino: x[8] || '', medio: x[0] === 'Traspaso' ? 'Entre cajas' : '', respaldo: x[0] === 'Egreso' && x[7] ? 'ejemplo' : ''}); });
    mov({tipo: 'Ingreso', fecha: '2026-10-10', concepto: 'bonos', actividad: 'tal26', monto: 8000, cobro: 'c6', voluntario: 'v2', persona: gente[1][0], caja: E, detalle: 'Abono'});
    t.Movimientos.sort(function (a, b) { return a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0; }).forEach(function (m) {
      var pre = {Ingreso: 'ING', Egreso: 'EGR', Traspaso: 'TRA', 'Saldo inicial': 'INI'}[m.tipo] + '-' + m.fecha.slice(0, 4) + '-'; folios[pre] = (folios[pre] || 0) + 1; m.folio = pre + ('000' + folios[pre]).slice(-4);
    });
    // Cenas y talonarios que cada persona debe pagar.
    [['v2', 'cenas', 'cena26', 14000], ['v3', 'cenas', 'cena26', 14000], ['v7', 'cenas', 'cena26', 28000, '2 adhesiones'], ['v11', 'cenas', 'cena26', 14000], ['v16', 'cenas', 'cena26', 14000], ['v2', 'bonos', 'tal26', 20000, '10 números'], ['v4', 'bonos', 'tal26', 20000, '10 números'], ['v13', 'bonos', 'tal26', 20000, '10 números'], ['v18', 'bonos', 'tal26', 20000, '10 números']]
      .forEach(function (x, i) { t.Cobros.push({id: 'c' + (i + 1), voluntario: x[0], concepto: x[1], actividad: x[2], detalle: x[4] || '', monto: x[3], creado: '2026-11-02 10:00', estado: 'Vigente', abonado: 0, origen: '', corte: ''}); });
    // Envíos esperando a Tesorería, con fechas recientes.
    function hace(d) { return new Date(Date.parse(hoy() + 'T12:00:00Z') - d * 864e5).toISOString().slice(0, 10); }
    var c = N.cuotasDe(t.Voluntarios[8], t, hoy()).atrasados;
    mov({tipo: 'Ingreso', fecha: hace(5), concepto: 'cuotas', monto: c.length * 5000, meses: c.join(','), voluntario: 'v9', persona: gente[8][0], medio: 'Efectivo', caja: E, estado: 'En proceso', detalle: 'Se lo entregué el sábado en el cuartel'});
    mov({tipo: 'Ingreso', fecha: hace(1), concepto: 'cenas', actividad: 'cena26', monto: 14000, cobro: 'c2', voluntario: 'v3', persona: gente[2][0], medio: 'Transferencia', caja: B, estado: 'En proceso', respaldo: 'ejemplo'});
    mov({tipo: 'Egreso', fecha: hace(2), concepto: 'supermercado', monto: 23990, voluntario: 'v8', persona: gente[7][0], medio: 'Por reembolsar', documento: '0207731', estado: 'En proceso', respaldo: 'ejemplo', detalle: 'Cloro, bolsas y traperos'});
    mov({tipo: 'Egreso', fecha: hace(3), concepto: 'bebidas', actividad: 'cena26', monto: 203400, voluntario: 'v6', persona: gente[5][0], medio: 'Por reembolsar', documento: '12255', estado: 'En proceso', respaldo: 'ejemplo'});
    return t;
  }

  /** Libro vacío para empezar con los datos propios. */
  function vacio() {
    var t = {modo: 'real', Voluntarios: [], Actividades: [], Movimientos: [], Cobros: [], Cuerpo: [], Cargas: [], Bitacora: []};
    t.Config = Nucleo.CONFIG_INICIAL.map(function (c) { return {clave: c[0], valor: c[1], descripcion: c[2]}; });
    t.Conceptos = Nucleo.CONCEPTOS_INICIALES.map(function (c) { return {id: c[0], nombre: c[1], tipo: c[2], activo: 'Sí'}; });
    return t;
  }

  /** Con {datos, alCambiar} trabaja solo en memoria: así administra la página pública, sin dejar datos reales en el equipo. */
  function crear(memoria) {
    var datos, correos = [], sesiones = {}, intentos = {};
    if (memoria) datos = memoria.datos; else try { datos = JSON.parse(localStorage.getItem(LLAVE)); } catch (x) { datos = null; }
    // Si llegan datos iniciales más nuevos y aquí solo hubo ingresos al panel, se actualiza; si hubo cambios propios, se pregunta.
    var ini = memoria ? null : window.DATOS_INICIALES, nuevos = false;
    if (!datos || !datos.Movimientos) datos = ini || semilla();
    else if (ini && (datos.version || '') < (ini.version || '')) {
      var tocado = datos.Bitacora.slice(datos.base === undefined ? ini.baseAnterior || 0 : datos.base).some(function (b) { return !/^Entró/.test(b.accion); });
      if (tocado) nuevos = true; else datos = ini;
    }
    var lleno = false;
    function persistir() { if (memoria) { memoria.alCambiar(); return; } try { localStorage.setItem(LLAVE, JSON.stringify(datos)); lleno = false; } catch (x) { lleno = true; } }
    var servicio = Servicio.crear({
      leer: function (t) { return JSON.parse(JSON.stringify(datos[t] || [])); },
      agregar: function (t, f) { datos[t].push(JSON.parse(JSON.stringify(f))); persistir(); },
      agregarVarios: function (t, fs) { datos[t] = datos[t].concat(JSON.parse(JSON.stringify(fs))); persistir(); },
      guardarVarios: function (t, fs) { var p = {}; fs.forEach(function (f) { p[f.id] = f; }); datos[t] = datos[t].map(function (x) { return p[x.id] ? JSON.parse(JSON.stringify(p[x.id])) : x; }); persistir(); },
      guardar: function (t, f) { var k = t === 'Config' ? 'clave' : 'id'; datos[t] = datos[t].map(function (x) { return x[k] === f[k] ? JSON.parse(JSON.stringify(f)) : x; }); persistir(); }
    }, {
      hoy: hoy, ahora: ahora, uuid: uuid,
      guardarArchivo: function (a) { return 'data:' + a.mime + ';base64,' + a.base64; },
      correo: function (c) { correos.push(c); }, comprobantePdf: function () { return null; },
      sesion: {crear: function (r) { var k = uuid(); sesiones[k] = r; return k; }, leer: function (k) { return sesiones[k]; }, cerrar: function (k) { delete sesiones[k]; }},
      verificarClave: function (c) { return {'tesorero-demo': 'Tesorero', 'protesorero-demo': 'Protesorero'}[c] || ''; },
      limite: function (n, max, seg, mirar) { var i = intentos[n] = (intentos[n] || []).filter(function (x) { return x > Date.now() - seg * 1000; }); if (i.length >= max) { var e = new Error('Demasiados intentos. Espera unos minutos.'); e.visible = true; throw e; } if (!mirar) i.push(Date.now()); }
    });
    return {entrarComo: function (nombre) { var k = uuid(); sesiones[k] = nombre; return k; }, datos: function () { return datos; },
      administradores: function (l) { if (l) { datos.Administradores = l; persistir(); } return datos.Administradores || []; },
      enlaceGrupo: function (v) { if (v !== undefined) { datos.EnlaceGrupo = v; persistir(); } return datos.EnlaceGrupo || ''; },
      atender: function (p) { return servicio.atender(JSON.parse(JSON.stringify(p))); }, correos: correos, hayNuevos: function () { return nuevos; }, usarNuevos: function () { try { localStorage.setItem(LLAVE + '-anterior', JSON.stringify(datos)); } catch (x) { /* sin espacio */ } datos = JSON.parse(JSON.stringify(ini)); nuevos = false; persistir(); }, modo: function () { return datos.modo || 'demo'; }, sinEspacio: function () { return lleno; }, vaciar: function () { datos = vacio(); persistir(); },
      respaldo: function () { return JSON.stringify(datos); }, restaurar: function (t) { var d = JSON.parse(t); if (!d || !Array.isArray(d.Movimientos) || !Array.isArray(d.Voluntarios) || !Array.isArray(d.Config)) throw new Error('Ese archivo no es un respaldo de Tesorería.'); Object.keys(Nucleo.TABLAS).forEach(function (k) { if (!Array.isArray(d[k])) d[k] = []; }); if (!d.Administradores && datos.Administradores) d.Administradores = datos.Administradores; if (!d.EnlaceGrupo && datos.EnlaceGrupo) d.EnlaceGrupo = datos.EnlaceGrupo; datos = d; persistir(); },
      reiniciar: function () { try { localStorage.removeItem(LLAVE); } catch (x) { /* nada */ } datos = window.DATOS_INICIALES ? JSON.parse(JSON.stringify(window.DATOS_INICIALES)) : semilla(); }};
  }
  return {crear: crear, semilla: semilla};
})();
if (typeof module !== 'undefined') { var Nucleo = require('./nucleo.js'), Servicio = require('./servicio.js'); module.exports = Demo; }
