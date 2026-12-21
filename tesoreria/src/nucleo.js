/**
 * Reglas de Tesorería: cálculos puros, sin pantalla ni Google.
 * El mismo archivo se usa en la página, en Apps Script y en las pruebas.
 */
var Nucleo = (function () {
  'use strict';

  var TABLAS = {
    Config: ['clave', 'valor', 'descripcion'],
    Voluntarios: ['id', 'nombre', 'cargo', 'correo', 'telefono', 'desde', 'hasta', 'cuota', 'activo', 'pagadas', 'parciales', 'codigo'],
    Cobros: ['id', 'voluntario', 'concepto', 'actividad', 'detalle', 'monto', 'creado', 'estado', 'abonado', 'origen', 'corte'],
    Conceptos: ['id', 'nombre', 'tipo', 'activo'],
    Actividades: ['id', 'nombre', 'anio', 'activo', 'ingresos', 'egresos', 'nota'],
    Movimientos: ['id', 'folio', 'tipo', 'fecha', 'concepto', 'actividad', 'detalle', 'monto', 'medio', 'caja',
      'cajaDestino', 'voluntario', 'persona', 'meses', 'documento', 'respaldo', 'estado', 'creado', 'creadoPor',
      'resuelto', 'resueltoPor', 'nota', 'solicitud', 'cobro', 'lote', 'autoriza', 'periodo'],
    Cuerpo: ['id', 'fecha', 'rinde', 'autoriza', 'detalle', 'monto', 'estado'],
    Cargas: ['id', 'fecha', 'quien', 'archivo', 'clase', 'periodo', 'numero', 'resumen'],
    Bitacora: ['fecha', 'quien', 'accion', 'ref', 'detalle']
  };
  var CAJAS = ['Banco', 'Efectivo tesorero', 'Efectivo protesorero'];
  var MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  var CUOTAS = 'cuotas'; // id fijo del concepto «Cuotas sociales»

  var CONFIG_INICIAL = [
    ['compania', 'Compañía de Bomberos', 'Nombre que aparece en la página, los comprobantes y el Excel'],
    ['tesorero', 'Tesorero', 'Nombre de quien ocupa el cargo'],
    ['protesorero', 'Protesorero', 'Nombre de quien ocupa el cargo'],
    ['cuotaMensual', '0', 'Valor de la cuota social mensual, en pesos'],
    ['mesesAlerta', '3', 'Meses de cuota atrasados que activan la alerta por reglamento'],
    ['diasEfectivo', '3', 'Días que puede esperar un pago en efectivo antes de generar alerta'],
    ['cuentasPublicas', 'Sí', 'Si la sección Cuentas (saldos y totales, sin nombres) la puede ver cualquiera'],
    ['pagina', '', 'Dirección de la página pública donde cada persona ve su deuda con su código']
  ];
  // Los de la planilla de estados financieros de la compañía, más los que aparecen en las cajas mensuales.
  var CONCEPTOS_INICIALES = [
    [CUOTAS, 'Cuotas sociales', 'Ingreso'], ['bonos', 'Bonos de Cooperación', 'Ingreso'], ['essbio', 'Ingresos Essbio', 'Ingreso'], ['peaje', 'Ingresos Peaje', 'Ingreso'],
    ['soap', 'Ingresos SOAP', 'Ingreso'], ['devolucion-cby', 'Devolución préstamos CBY', 'Ingreso'], ['bingo', 'Bingo', 'Ingreso'], ['cenas', 'Pago de cena', 'Ingreso'],
    ['entradas', 'Entradas y puerta', 'Ingreso'], ['barra', 'Venta de barra', 'Ingreso'], ['banos', 'Baños públicos', 'Ingreso'], ['epp', 'Adquisición EPP y Otros', 'Ingreso'],
    ['poleron', 'Polerones', 'Ingreso'], ['campanas', 'Otras campañas', 'Ingreso'], ['otros-ingresos', 'Otros ingresos', 'Ingreso'],
    ['alimentacion', 'Alimentación', 'Egreso'], ['bebidas', 'Bebidas y cerveza', 'Egreso'], ['celebraciones', 'Celebraciones', 'Egreso'], ['supermercado', 'Supermercado y aseo', 'Egreso'],
    ['material-mayor', 'Material Mayor', 'Egreso'], ['material-menor', 'Material Menor', 'Egreso'], ['cuartel', 'Mantención del cuartel', 'Egreso'], ['guardias', 'Guardias', 'Egreso'], ['vestuario', 'Vestuario y polerones', 'Egreso'],
    ['prestamos-cby', 'Préstamos Otorgados CBY', 'Egreso'], ['combustible', 'Combustible y traslados', 'Egreso'], ['gas', 'Gas', 'Egreso'], ['oficina', 'Gastos Oficina', 'Egreso'],
    ['imprenta', 'Imprenta y talonarios', 'Egreso'], ['premios', 'Premios', 'Egreso'], ['academias', 'Academias', 'Egreso'], ['servicios', 'Servicios y arriendos', 'Egreso'],
    ['comisiones', 'Comisiones bancarias', 'Egreso'], ['ahorro', 'Ahorro', 'Egreso'], ['otros-egresos', 'Otros egresos', 'Egreso']
  ];
  var CARGOS = ['Voluntario', 'Voluntaria', 'Bombero Aspirante', 'Bombera Aspirante', 'Voluntario Honorario', 'Insigne', 'Director', 'Secretario', 'Tesorero', 'Pro-Secretario', 'Pro-Tesorero', 'Capitán',
    'Teniente Primero', 'Teniente Segundo', 'Teniente Tercero', 'Ayudante de Compañía', 'Pro-Ayudante', 'Superintendente', 'Vice-Superintendente', 'Comandante', 'Tesorero General', 'Inspector General M.M.'];

  // ---------- Fechas y dinero ----------
  function dos(n) { return (n < 10 ? '0' : '') + n; }
  function sumarMes(ym, n) {
    var t = Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7)) - 1 + n;
    return Math.floor(t / 12) + '-' + dos(t % 12 + 1);
  }
  function rangoMeses(desde, hasta) {
    var lista = [];
    for (var m = desde; m <= hasta && lista.length < 600; m = sumarMes(m, 1)) lista.push(m);
    return lista;
  }
  function nombreMes(ym, corto) {
    var n = MESES[Number(ym.slice(5, 7)) - 1];
    return (corto ? n.slice(0, 3) : n) + ' ' + ym.slice(0, 4);
  }
  function fechaTexto(f) { return f ? f.slice(8, 10) + '-' + f.slice(5, 7) + '-' + f.slice(0, 4) : ''; }
  function fechaValida(f) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f)) return false;
    var d = new Date(f + 'T12:00:00Z');
    return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === f;
  }
  function diasEntre(a, b) { return Math.round((Date.parse(b.slice(0, 10) + 'T12:00:00Z') - Date.parse(a.slice(0, 10) + 'T12:00:00Z')) / 864e5); }
  function pesos(n) {
    var s = String(Math.abs(Math.round(n))).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return (n < 0 ? '-$' : '$') + s;
  }
  function plural(n, uno, varios) { return n + ' ' + (n === 1 ? uno : varios); }

  /** 21000 → «veintiún mil pesos». Se usa en los comprobantes. */
  function enPalabras(n) {
    var U = ['', 'un', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce', 'trece', 'catorce', 'quince',
      'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve', 'veinte', 'veintiún', 'veintidós', 'veintitrés', 'veinticuatro', 'veinticinco',
      'veintiséis', 'veintisiete', 'veintiocho', 'veintinueve'];
    var D = ['', '', '', 'treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa'];
    var C = ['', 'ciento', 'doscientos', 'trescientos', 'cuatrocientos', 'quinientos', 'seiscientos', 'setecientos', 'ochocientos', 'novecientos'];
    function cientos(x) {
      if (x === 100) return 'cien';
      var r = x % 100, d = r < 30 ? U[r] : D[Math.floor(r / 10)] + (r % 10 ? ' y ' + U[r % 10] : '');
      return (C[Math.floor(x / 100)] + ' ' + d).trim();
    }
    function miles(x) {
      var m = Math.floor(x / 1000), r = x % 1000;
      return ((m ? (m === 1 ? 'mil' : cientos(m) + ' mil') : '') + ' ' + (r ? cientos(r) : '')).trim();
    }
    n = Math.round(n);
    if (n === 0) return 'cero pesos';
    if (n === 1) return 'un peso';
    var mill = Math.floor(n / 1e6), resto = n % 1e6;
    var t = (mill ? (mill === 1 ? 'un millón' : miles(mill) + ' millones') : '') + (resto ? ' ' + miles(resto) : '');
    return t.trim() + (mill && !resto ? ' de pesos' : ' pesos');
  }

  // ---------- Lecturas del libro ----------
  function config(estado) {
    var c = {};
    CONFIG_INICIAL.concat((estado.Config || []).map(function (x) { return [x.clave, x.valor]; }))
      .forEach(function (x) { c[x[0]] = String(x[1]); });
    ['cuotaMensual', 'mesesAlerta', 'diasEfectivo'].forEach(function (k) { c[k] = Number(c[k]) || 0; });
    return c;
  }
  function esSi(v) { return !/^(no|false|0)$/i.test(String(v)); }
  function nombreDe(lista, id) {
    var x = (lista || []).filter(function (c) { return c.id === id; })[0];
    return x ? x.nombre : (id || '');
  }
  function enPeriodo(m, periodo) { return !periodo || m.fecha.slice(0, periodo.length) === periodo; }
  function aprobados(estado) { return estado.Movimientos.filter(function (m) { return m.estado === 'Aprobado'; }); }

  /** Dinero en cada caja. Los traspasos mueven dinero entre cajas; no son ingreso ni egreso. */
  function cajas(estado, antesDe) {
    var s = {};
    CAJAS.forEach(function (c) { s[c] = 0; });
    aprobados(estado).forEach(function (m) {
      if (antesDe && m.fecha >= antesDe) return;
      if (m.tipo === 'Ingreso' || m.tipo === 'Saldo inicial') s[m.caja] += m.monto;
      else if (m.tipo === 'Egreso') s[m.caja] -= m.monto;
      else if (m.tipo === 'Traspaso') { s[m.caja] -= m.monto; s[m.cajaDestino] += m.monto; }
    });
    return s;
  }
  function total(s) { return CAJAS.reduce(function (a, c) { return a + s[c]; }, 0); }

  function resumen(estado, periodo) {
    var r = {ingresos: 0, egresos: 0, conceptos: {}, actividades: {}, meses: {}};
    aprobados(estado).forEach(function (m) {
      if (!enPeriodo(m, periodo) || (m.tipo !== 'Ingreso' && m.tipo !== 'Egreso')) return;
      var campo = m.tipo === 'Ingreso' ? 'ingresos' : 'egresos', ym = m.fecha.slice(0, 7), k = m.tipo + '|' + m.concepto;
      r[campo] += m.monto;
      var c = r.conceptos[k] = r.conceptos[k] || {id: m.concepto, tipo: m.tipo, nombre: nombreDe(estado.Conceptos, m.concepto), total: 0, n: 0};
      c.total += m.monto; c.n++;
      var mes = r.meses[ym] = r.meses[ym] || {mes: ym, ingresos: 0, egresos: 0};
      mes[campo] += m.monto;
      if (m.actividad) {
        var a = r.actividades[m.actividad] = r.actividades[m.actividad] ||
          {id: m.actividad, nombre: nombreDe(estado.Actividades, m.actividad), ingresos: 0, egresos: 0};
        a[campo] += m.monto;
      }
    });
    function valores(o) { return Object.keys(o).map(function (k) { return o[k]; }); }
    r.conceptos = valores(r.conceptos).sort(function (a, b) { return b.total - a.total; });
    r.actividades = valores(r.actividades).sort(function (a, b) { return a.nombre < b.nombre ? 1 : -1; });
    r.meses = valores(r.meses).sort(function (a, b) { return a.mes < b.mes ? -1 : 1; });
    return r;
  }

  // ---------- Reconocer personas por nombre ----------
  function norma(s) { return String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
  function parecidas(a, b) { // iguales o con una sola letra distinta: «Galves» y «Galvez»
    if (a === b) return true;
    if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false;
    var i = 0, j = 0, e = 0;
    while (i < a.length && j < b.length) { if (a[i] === b[j]) { i++; j++; } else { if (++e > 1) return false; if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; } } }
    return e + (a.length - i) + (b.length - j) <= 1;
  }
  /**
   * Busca «Mario C. M.» o «Nora Silva» en la lista. Devuelve la persona solo si no hay duda;
   * si hay varias posibles, las entrega en opciones para que decida Tesorería.
   */
  function buscarPersona(lista, texto) {
    var p = norma(texto).split(' ').filter(Boolean), nada = {v: null, opciones: []};
    if (p.length < 2) return nada;
    var exacta = lista.filter(function (v) { return norma(v.nombre) === p.join(' '); });
    if (exacta.length === 1) return {v: exacta[0], opciones: []};
    var l = lista.map(function (v) {
      var n = norma(v.nombre).split(' '), libres = n.slice(), apellido = 0;
      var ok = p.slice().sort(function (a, b) { return b.length - a.length; }).every(function (x) {
        var k = -1; libres.forEach(function (y, i) { if (k < 0 && y && (x.length === 1 ? y[0] === x : parecidas(x, y))) k = i; });
        // Una inicial suelta se prefiere en los apellidos: «Nora S.» es Silva antes que un segundo nombre.
        if (x.length === 1) for (var i = Math.max(n.length - 2, 0); i < n.length; i++) if (libres[i] && libres[i][0] === x) { k = i; break; }
        if (k < 0) return false;
        if (k === n.length - 2) apellido++;
        libres[k] = ''; return true;
      });
      return ok && (n[0] === p[0] || parecidas(n[0], p[0]) || n.length > 3 && parecidas(n[1], p[0])) ? {v: v, a: apellido} : null;
    }).filter(Boolean);
    if (l.length > 1) { var conAp = l.filter(function (x) { return x.a; }); if (conAp.length) l = conAp; }
    return l.length === 1 ? {v: l[0].v, opciones: []} : {v: null, opciones: l.map(function (x) { return x.v; })};
  }

  // ---------- Cuotas ----------
  function valorCuota(vol, cfg) { return vol.cuota === '' || vol.cuota == null ? cfg.cuotaMensual : Number(vol.cuota); }
  /**
   * Estado de cuotas de una persona. El mes en curso queda «por pagar»; solo los meses ya
   * terminados cuentan como atraso y activan la alerta del reglamento.
   */
  function cuotasDe(vol, estado, hoy) {
    var cfg = config(estado), mes = {}, actual = hoy.slice(0, 7), valor = valorCuota(vol, cfg), parcial = {};
    // Meses que la planilla de cuotas ya trae pagados, completos o en parte.
    String(vol.pagadas || '').split(',').filter(Boolean).forEach(function (x) { mes[x] = 'pagado'; });
    String(vol.parciales || '').split(',').filter(Boolean).forEach(function (x) { parcial[x.slice(0, 7)] = Number(x.slice(8)) || 0; });
    estado.Movimientos.forEach(function (m) {
      if (m.concepto !== CUOTAS || m.voluntario !== vol.id || (m.estado !== 'Aprobado' && m.estado !== 'En proceso')) return;
      String(m.meses).split(',').filter(Boolean).forEach(function (x) {
        // Si la planilla de cuotas anota un pago incompleto, ese detalle manda sobre lo que dice la caja mensual.
        if (parcial[x] && m.lote) return;
        if (mes[x] !== 'pagado') mes[x] = m.estado === 'Aprobado' ? 'pagado' : 'proceso'; });
    });
    var exigibles = valor > 0 && /^\d{4}-\d{2}$/.test(vol.desde) ? rangoMeses(vol.desde, vol.hasta && vol.hasta < actual ? vol.hasta : actual) : [];
    exigibles.forEach(function (x) { if (!mes[x]) mes[x] = x === actual ? 'por pagar' : 'atrasado'; });
    var atrasados = exigibles.filter(function (x) { return mes[x] === 'atrasado'; });
    return {valor: valor, mes: mes, atrasados: atrasados, sinDatos: valor > 0 && !vol.desde, deuda: atrasados.reduce(function (a, x) { return a + Math.max(0, valor - (parcial[x] || 0)); }, 0),
      enProceso: exigibles.filter(function (x) { return x < actual && mes[x] === 'proceso'; }).length,
      debeActual: mes[actual] === 'por pagar', alerta: cfg.mesesAlerta > 0 && atrasados.length >= cfg.mesesAlerta};
  }
  /**
   * Todo lo que debe una persona: cuotas atrasadas más cobros asignados (cenas, talonarios).
   * Lo que está en proceso se descuenta de la deuda, igual que en las cuotas.
   */
  function deudasDe(vol, estado, hoy) {
    var c = cuotasDe(vol, estado, hoy), l = (estado.Cobros || []).filter(function (x) { return x.voluntario === vol.id && x.estado !== 'Anulado'; }).map(function (x) {
      var r = {id: x.id, concepto: x.concepto, actividad: x.actividad, detalle: x.detalle, monto: Number(x.monto), pagado: Number(x.abonado) || 0, proceso: 0,
        nombre: nombreDe(estado.Conceptos, x.concepto) + (x.actividad ? ' · ' + nombreDe(estado.Actividades, x.actividad) : '')};
      estado.Movimientos.forEach(function (m) { if (m.cobro === x.id) { if (m.estado === 'Aprobado') r.pagado += m.monto; else if (m.estado === 'En proceso') r.proceso += m.monto; } });
      r.saldo = Math.max(0, r.monto - r.pagado - r.proceso);
      return r;
    }), otras = l.reduce(function (a, x) { return a + x.saldo; }, 0);
    return {cuotas: c, cobros: l, otras: otras, total: c.deuda + otras, enProceso: c.enProceso > 0 || l.some(function (x) { return x.proceso > 0; })};
  }
  /**
   * Compara una lista de pagos (bonos, cena, polerón) con lo que entró en los movimientos de esa actividad.
   * También entrega a quienes pagaron según las cajas, pero no figuran en la lista.
   */
  function conciliar(actividad, estado) {
    var l = (estado.Cobros || []).filter(function (c) { return c.actividad === actividad && c.estado !== 'Anulado'; }), en = {}, r = {lista: 0, cajas: 0, fuera: {}, sin: [], sinNombre: 0, sumaFuera: 0};
    l.forEach(function (c) { var x = en[c.voluntario] = en[c.voluntario] || {voluntario: c.voluntario, dijo: 0, entro: 0, detalle: c.detalle}; x.dijo += Number(c.abonado) || 0; r.lista += Number(c.abonado) || 0; });
    aprobados(estado).forEach(function (m) {
      if (m.tipo !== 'Ingreso' || m.actividad !== actividad || ['bonos', 'cenas', 'poleron'].indexOf(m.concepto) < 0) return;
      r.cajas += m.monto;
      if (m.cobro) r.lista += m.monto;
      else if (en[m.voluntario]) en[m.voluntario].entro += m.monto;
      else if (m.voluntario) { r.fuera[m.voluntario] = (r.fuera[m.voluntario] || 0) + m.monto; r.sumaFuera += m.monto; }
      // Los bonos suelen depositarse juntos y sin nombre: ese dinero puede cubrir a cualquiera de la lista.
      else if (m.concepto === 'bonos') r.sinNombre += m.monto;
    });
    Object.keys(en).forEach(function (k) { var x = en[k]; if (x.dijo > x.entro) r.sin.push({voluntario: k, monto: x.dijo - x.entro, detalle: x.detalle}); });
    r.sumaSin = r.sin.reduce(function (a, x) { return a + x.monto; }, 0);
    r.falta = Math.max(0, r.sumaSin - r.sinNombre);
    return r;
  }
  /** Mismo ingreso de la misma persona anotado dos veces en 45 días, con el mismo concepto y monto. */
  function dobles(estado) {
    var v = {}, l = [];
    aprobados(estado).slice().sort(function (a, b) { return a.fecha < b.fecha ? -1 : 1; }).forEach(function (m) {
      if (m.tipo !== 'Ingreso' || !m.voluntario || ['poleron', 'cenas', 'cuotas'].indexOf(m.concepto) < 0) return;
      var k = [m.voluntario, m.concepto, m.actividad, m.monto].join('|'), a = v[k];
      if (a && diasEntre(a.fecha, m.fecha) <= 45 && (m.concepto !== 'cuotas' || !a.meses || !m.meses || a.meses === m.meses)) l.push({a: a, b: m}); v[k] = m;
    });
    return l;
  }
  function activos(estado) { return estado.Voluntarios.filter(function (v) { return esSi(v.activo); }); }

  /** Meses con movimientos y meses que faltan entre el primero cargado y el mes pasado. */
  function meses(estado, hoy) {
    var hay = {}, l;
    aprobados(estado).forEach(function (m) { if (m.tipo === 'Ingreso' || m.tipo === 'Egreso') hay[m.fecha.slice(0, 7)] = 1; });
    l = Object.keys(hay).sort();
    return {cargados: l, ultimo: l[l.length - 1] || '', faltan: l.length ? rangoMeses(l[0], sumarMes(hoy.slice(0, 7), -1)).filter(function (x) { return !hay[x]; }) : []};
  }
  function rangoTexto(l) {
    var g = [];
    l.forEach(function (m) { var u = g[g.length - 1]; if (u && sumarMes(u[1], 1) === m) u[1] = m; else g.push([m, m]); });
    return g.map(function (x) { return x[0] === x[1] ? nombreMes(x[0]) : nombreMes(x[0]) + ' a ' + nombreMes(x[1]); }).join(', ');
  }

  // ---------- Alertas ----------
  function repetidas(estado) {
    var vistos = {}, lista = [];
    estado.Movimientos.forEach(function (m) {
      if (m.tipo !== 'Egreso' || !m.documento || m.estado === 'Rechazado' || m.estado === 'Anulado') return;
      var k = String(m.documento).replace(/^0+/, '').toLowerCase() + '|' + m.monto;
      if (vistos[k]) lista.push({id: m.id, igualA: vistos[k].id, documento: m.documento, monto: m.monto, estado: m.estado});
      else vistos[k] = m;
    });
    return lista;
  }
  function porCobrarCuerpo(estado) { return (estado.Cuerpo || []).reduce(function (a, x) { return a + (x.estado === 'Por cobrar' ? Number(x.monto) : 0); }, 0); }
  /** Lo que muestran las cajas después del último gasto de la lista del Cuerpo, sin contar lo ya marcado como recibido. */
  function cuerpoDesde(estado) {
    var l = (estado.Cuerpo || []).map(function (x) { return x.fecha; }).sort(), r = {fecha: l[l.length - 1] || '', gastos: 0, devuelto: 0}, t = [];
    if (r.fecha) aprobados(estado).forEach(function (m) {
      if (m.fecha <= r.fecha) return;
      if (m.tipo === 'Egreso' && m.concepto === 'prestamos-cby') r.gastos += m.monto;
      if (m.tipo === 'Ingreso' && m.concepto === 'devolucion-cby') r.devuelto += m.monto;
    });
    r.devuelto = Math.max(0, r.devuelto - (estado.Cuerpo || []).reduce(function (a, x) { return a + (x.estado === 'Recibido' ? Number(x.monto) : 0); }, 0));
    if (r.gastos) t.push(pesos(r.gastos) + ' en gastos nuevos que no están en la lista'); if (r.devuelto) t.push(pesos(r.devuelto) + ' recibidos del Cuerpo sin asignar a un gasto');
    r.texto = t.length ? 'La lista llega hasta el ' + fechaTexto(r.fecha) + '. Después, en las cajas hay ' + t.join(' y ') + '.' : '';
    return r;
  }
  function alertas(estado, hoy) {
    var cfg = config(estado), lista = [], leves = [], otras = [], sinFoto = [], graves = [], falta = meses(estado, hoy).faltan;
    if (falta.length) lista.push({nivel: 'grave', clase: 'faltan', ref: '', titulo: falta.length === 1 ? 'Falta cargar 1 mes' : 'Faltan ' + falta.length + ' meses por cargar', detalle: rangoTexto(falta) + '. El saldo no incluye esos movimientos.'});
    activos(estado).forEach(function (v) {
      var c = cuotasDe(v, estado, hoy);
      if (c.alerta) graves.push({nivel: 'grave', clase: 'reglamento', ref: v.id, titulo: v.nombre + ' debe ' + plural(c.atrasados.length, 'mes', 'meses') + ' de cuota',
        detalle: pesos(c.deuda) + ' desde ' + nombreMes(c.atrasados[0]) + '. Supera el límite de ' + plural(cfg.mesesAlerta, 'mes', 'meses') + ' del reglamento.'});
      else if (c.atrasados.length) leves.push({v: v, c: c});
      var o = deudasDe(v, estado, hoy).otras;
      if (o) otras.push({v: v, o: o});
    });
    if (graves.length > 5) lista.push({nivel: 'grave', clase: 'cuotas', ref: '', titulo: graves.length + ' personas superan el límite de ' + plural(cfg.mesesAlerta, 'mes', 'meses') + ' de cuota', detalle: 'Ordenadas por deuda en Cuotas sociales.'});
    else lista = lista.concat(graves);
    repetidas(estado).forEach(function (r) {
      lista.push({nivel: 'grave', clase: 'repetida', ref: r.id, titulo: 'Posible boleta repetida: N.º ' + r.documento,
        detalle: 'Otro registro tiene el mismo número y monto (' + pesos(r.monto) + '). Compara las dos fotos antes de aprobar.'});
    });
    var s = cajas(estado);
    CAJAS.forEach(function (c) {
      if (s[c] < 0) lista.push({nivel: 'grave', clase: 'caja', ref: c, titulo: c + ' quedó en negativo', detalle: 'Saldo de ' + pesos(s[c]) + '. Falta registrar un ingreso o un traspaso.'});
    });
    estado.Movimientos.forEach(function (m) {
      if (m.estado === 'En proceso' && m.medio === 'Efectivo' && m.tipo === 'Ingreso') {
        var d = diasEntre(m.creado, hoy);
        if (d >= cfg.diasEfectivo) lista.push({nivel: 'media', clase: 'efectivo', ref: m.id, titulo: 'Efectivo sin confirmar hace ' + plural(d, 'día', 'días'),
          detalle: m.persona + ' declaró haber entregado ' + pesos(m.monto) + '.'});
      }
      if (m.estado === 'Aprobado' && m.tipo === 'Egreso' && !m.respaldo && !m.lote) sinFoto.push(m);
    });
    if (sinFoto.length > 3) lista.push({nivel: 'media', clase: 'sinfoto', ref: '', titulo: sinFoto.length + ' egresos sin foto de respaldo', detalle: 'Suman ' + pesos(sinFoto.reduce(function (a, m) { return a + m.monto; }, 0)) + '. Adjunta las boletas antes de rendir.'});
    else sinFoto.forEach(function (m) { lista.push({nivel: 'media', clase: 'respaldo', ref: m.id, titulo: 'Egreso sin foto de respaldo: ' + m.folio, detalle: nombreDe(estado.Conceptos, m.concepto) + ' por ' + pesos(m.monto) + ' del ' + fechaTexto(m.fecha) + '.'}); });
    if (otras.length) lista.push({nivel: 'leve', clase: 'cobros', ref: '', titulo: plural(otras.length, 'voluntario debe', 'voluntarios deben') + ' bonos, cenas u otros cobros',
      detalle: 'Total: ' + pesos(otras.reduce(function (a, x) { return a + x.o; }, 0)) + (otras.length > 8 ? '.' : '. ' + otras.map(function (x) { return x.v.nombre; }).join(', ') + '.')});
    dobles(estado).forEach(function (x) { lista.push({nivel: 'media', clase: 'respaldo', ref: x.b.id, titulo: 'Posible ingreso anotado dos veces: ' + pesos(x.b.monto), detalle: x.b.persona + ', ' + nombreDe(estado.Conceptos, x.b.concepto).toLowerCase() + ', el ' + fechaTexto(x.a.fecha) + ' y el ' + fechaTexto(x.b.fecha) + '.'}); });
    (estado.Actividades || []).forEach(function (a) {
      var c = conciliar(a.id, estado); if (c.lista && c.cajas && c.falta > 0) lista.push({nivel: 'media', clase: 'cobros', ref: a.id, titulo: a.nombre + ': ' + pesos(c.falta) + ' pagados en la lista no están en las cajas', detalle: 'Revisa en Bonos, cenas y otros de quiénes son.'});
    });
    var cby = porCobrarCuerpo(estado);
    if (cby) lista.push({nivel: 'media', clase: 'cuerpo', ref: '', titulo: 'El Cuerpo debe ' + pesos(cby), detalle: cuerpoDesde(estado).texto || 'Gastos de guardias y otros que figuran por cobrar.'});
    if (leves.length) lista.push({nivel: 'leve', clase: 'cuotas', ref: '', titulo: plural(leves.length, 'voluntario tiene', 'voluntarios tienen') + ' cuotas atrasadas bajo el límite',
      detalle: leves.length > 8 ? 'Revisa la lista en Cuotas sociales.' : leves.map(function (x) { return x.v.nombre + ' (' + x.c.atrasados.length + ')'; }).join(', ') + '.'});
    var orden = {grave: 0, media: 1, leve: 2};
    return lista.sort(function (a, b) { return orden[a.nivel] - orden[b.nivel]; });
  }

  function enlaceGrupo(estado) { var p = config(estado).pagina; return p && estado.EnlaceGrupo ? p + '#grupo=' + estado.EnlaceGrupo : ''; }
  function invitacion(vol, cfg, enlace) { return enlace ? 'Mira tu detalle en este enlace, eligiendo tu nombre: ' + enlace : 'Mira tu detalle en ' + cfg.pagina + '#mi-deuda con tu código personal: ' + vol.codigo.replace(/(.{4})(?=.)/g, '$1-') + '. Es solo tuyo, no lo compartas.'; }
  /** Mensaje para entregar el código, sin decir cuánto debe. */
  function mensajeCodigo(vol, estado) { var cfg = config(estado); return 'Hola, ' + vol.nombre.split(' ')[0] + '. Ya puedes ver tus cuotas, bonos y cenas de la compañía. ' + invitacion(vol, cfg) + '\n\nSi algo no calza, avísame para revisarlo.\n\n' + cfg.tesorero + ' · ' + cfg.compania; }
  /** Mensaje de cobro, igual para WhatsApp y correo. */
  function recordatorio(vol, estado, hoy) {
    var cfg = config(estado), t = deudasDe(vol, estado, hoy), c = t.cuotas;
    return 'Hola, ' + vol.nombre.split(' ')[0] + '. Según el registro de Tesorería tienes pendiente:\n' +
      (c.atrasados.length ? '\n• ' + plural(c.atrasados.length, 'cuota atrasada', 'cuotas atrasadas') + ' (' + c.atrasados.map(function (m) { return nombreMes(m, true); }).join(', ') + '): ' + pesos(c.deuda) : '') +
      t.cobros.filter(function (x) { return x.saldo; }).map(function (x) { return '\n• ' + x.nombre + ': ' + pesos(x.saldo); }).join('') + '\n\nTotal: ' + pesos(t.total) + '.' +
      (c.alerta ? ' Ya se alcanzó el límite de ' + plural(cfg.mesesAlerta, 'mes', 'meses') + ' del reglamento.' : '') +
      (enlaceGrupo(estado) || vol.codigo && cfg.pagina ? '\n\n' + invitacion(vol, cfg, enlaceGrupo(estado)) + '\n\nSi ya pagaste, responde este mensaje para corregirlo.\n\n' : '\n\nPuedes pagar por transferencia o en efectivo e informarlo en la página de Tesorería, eligiendo tu nombre. Si ya pagaste, responde este mensaje para corregirlo.\n\n') + cfg.tesorero + ' · ' + cfg.compania;
  }

  /** Lo que puede ver cualquiera: totales, sin nombres ni datos de contacto. */
  function publico(estado, hoy) {
    var cfg = config(estado);
    if (!esSi(cfg.cuentasPublicas)) return {cerrada: true, compania: cfg.compania};
    var s = cajas(estado), vs = activos(estado), obligados = 0, alDia = 0, anios = {}, porMes = {};
    vs.forEach(function (v) {
      var c = cuotasDe(v, estado, hoy);
      if (c.valor <= 0 || c.sinDatos) return;
      obligados++;
      if (!c.atrasados.length && !c.enProceso) alDia++;
      Object.keys(c.mes).forEach(function (m) {
        if (m > hoy.slice(0, 7)) return;
        porMes[m] = porMes[m] || {mes: m, pagadas: 0, total: 0};
        porMes[m].total++;
        if (c.mes[m] === 'pagado') porMes[m].pagadas++;
      });
    });
    anios[hoy.slice(0, 4)] = 1;
    aprobados(estado).forEach(function (m) { anios[m.fecha.slice(0, 4)] = 1; });
    return {
      compania: cfg.compania, hoy: hoy, ultimo: meses(estado, hoy).ultimo, faltan: meses(estado, hoy).faltan.length, banco: s.Banco, efectivo: s['Efectivo tesorero'] + s['Efectivo protesorero'], saldo: total(s),
      obligados: obligados, alDia: alDia, cuotas: Object.keys(porMes).sort().map(function (k) { return porMes[k]; }),
      anios: Object.keys(anios).sort().reverse().map(function (a) {
        var r = resumen(estado, a);
        r.anio = a;
        r.gastos = aprobados(estado).filter(function (m) { return m.tipo === 'Egreso' && enPeriodo(m, a); })
          .sort(function (x, y) { return y.monto - x.monto; }).slice(0, 8)
          .map(function (m) { return {fecha: m.fecha, concepto: nombreDe(estado.Conceptos, m.concepto), actividad: nombreDe(estado.Actividades, m.actividad), monto: m.monto, respaldo: Boolean(m.respaldo)}; });
        return r;
      })
    };
  }

  function comprobante(m, estado) {
    var cfg = config(estado), quien = {Tesorero: cfg.tesorero, Protesorero: cfg.protesorero}[m.resueltoPor] || m.resueltoPor || cfg.tesorero;
    var medio = m.medio !== 'Efectivo' ? m.medio : m.tipo === 'Egreso' ? 'Efectivo' : 'Efectivo, recibido por ' + (m.caja === 'Efectivo protesorero' ? cfg.protesorero : cfg.tesorero);
    var concepto = nombreDe(estado.Conceptos, m.concepto) + (m.actividad ? ' · ' + nombreDe(estado.Actividades, m.actividad) : '');
    var meses = String(m.meses || '').split(',').filter(Boolean);
    return {compania: cfg.compania, folio: m.folio, titulo: m.tipo === 'Egreso' ? 'Comprobante de egreso' : 'Comprobante de ingreso', monto: pesos(m.monto), palabras: enPalabras(m.monto),
      filas: [[m.tipo === 'Egreso' ? 'Pagado a' : 'Recibido de', m.persona || 'Sin nombre'], ['Concepto', concepto],
        meses.length ? ['Meses', meses.map(function (x) { return nombreMes(x); }).join(', ')] : null,
        ['Fecha', fechaTexto(m.fecha)], ['Medio', medio],
        m.documento ? ['N.º de documento', m.documento] : null, ['Validado por', quien + ' · ' + fechaTexto(m.resuelto) + ' ' + String(m.resuelto).slice(11, 16)]
      ].filter(Boolean)};
  }

  // ---------- Excel de rendición ----------
  /** Hoja con el formato de «Rendición Mensual» que ya usa la compañía. El sistema también la puede volver a leer. */
  function rendicion(estado, ym, movs) {
    var c = (estado.Cargas || []).filter(function (x) { return x.clase === 'caja' && Number(x.numero); }).sort(function (a, b) { return a.periodo < b.periodo ? 1 : -1; })[0];
    var num = c ? Number(c.numero) + (Number(ym.slice(0, 4)) - Number(c.periodo.slice(0, 4))) * 12 + Number(ym.slice(5, 7)) - Number(c.periodo.slice(5, 7)) : '';
    var dias = new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)).getUTCDate(), mes = MESES[Number(ym.slice(5, 7)) - 1].replace(/^./, function (x) { return x.toUpperCase(); });
    var F = [[{v: config(estado).compania, s: 'nota'}], [{v: 'Rendición Mensual', s: 'titulo'}], [], [{v: 'PERIODO:', s: 'total'}, {v: 'Del 1 a ' + dias + ' de ' + mes + ' del ' + ym.slice(0, 4), s: 'total'}, {v: '', s: 'total'}, {v: '', s: 'total'}, {v: 'RENDICION N°:', s: 'total'}, {v: num, s: num ? 'enteroTotal' : 'total'}], [],
      ['', 'Fecha', 'Rinde', 'Autoriza', 'Detalle', 'Valor'].map(function (v) { return {v: v, s: v === 'Valor' ? 'cabeceraNum' : 'cabecera'}; })], tot = {};
    ['Egreso', 'Ingreso'].forEach(function (t) {
      var l = movs.filter(function (m) { return m.tipo === t; }), a = F.length + 1;
      (l.length ? l : [null]).forEach(function (m, i) { F.push([i ? '' : {v: t.toUpperCase() + 'S', s: 'total'}].concat(m ? [{v: m.fecha, s: 'fecha'}, m.persona, m.autoriza || '', m.detalle || nombreDe(estado.Conceptos, m.concepto), {v: m.monto, s: 'dinero'}] : ['', '', '', 'Sin movimientos', {v: 0, s: 'dinero'}])); });
      F.push([{v: '', s: 'total'}, {v: 'Total ' + t + 's', s: 'total'}, {v: '', s: 'total'}, {v: '', s: 'total'}, {v: '', s: 'total'}, {v: l.reduce(function (x, m) { return x + m.monto; }, 0), f: 'SUM(F' + a + ':F' + F.length + ')', s: 'dineroTotal'}]);
      tot[t] = F.length; F.push(['Observaciones:'], []);
    });
    var ve = F[tot.Egreso - 1][5].v, vi = F[tot.Ingreso - 1][5].v;
    F.push([{v: 'Total Movimiento Financiero Mensual', s: 'total'}, {v: '', s: 'total'}, {v: '', s: 'total'}, {v: '', s: 'total'}, {v: '', s: 'total'}, {v: vi - ve, f: 'F' + tot.Ingreso + '-F' + tot.Egreso, s: 'dineroTotal'}]);
    return F;
  }

  function libro(estado, periodo, hoy) {
    var cfg = config(estado), anual = periodo.length === 4, nombre = anual ? 'Año ' + periodo : nombreMes(periodo).replace(/^./, function (x) { return x.toUpperCase(); });
    var inicio = anual ? periodo + '-01-01' : periodo + '-01', fin = anual ? (Number(periodo) + 1) + '-01-01' : sumarMes(periodo, 1) + '-01';
    var r = resumen(estado, periodo), ini = cajas(estado, inicio), cierre = cajas(estado, fin);
    var movs = estado.Movimientos.filter(function (m) { return m.estado === 'Aprobado' && enPeriodo(m, periodo); })
      .sort(function (a, b) { return a.fecha === b.fecha ? (a.folio < b.folio ? -1 : 1) : a.fecha < b.fecha ? -1 : 1; });
    function t(v) { return {v: v, s: 'titulo'}; } function h(v) { return {v: v, s: /^(Monto|Movimientos|Ingresos?|Egresos?|Traspaso o apertura|Resultado.*|Meses atrasados|Deuda)$/.test(v) ? 'cabeceraNum' : v.length === 3 || v === 'Estado' ? 'cabeceraCentro' : 'cabecera'}; } function d(v, f) { return {v: v, f: f, s: 'dinero'}; }
    function num(v) { return {v: v, s: 'cabeceraNum'}; }
    function dt(v, f) { return {v: v, f: f, s: 'dineroTotal'}; } function tt(v) { return {v: v, s: 'total'}; } function sub(v) { return {v: v, s: 'nota'}; }

    // Movimientos: base de la que salen todas las sumas.
    var filasM = [[t('Movimientos · ' + nombre)], [sub(cfg.compania)], [],
      ['Folio', 'Fecha', 'Tipo', 'Concepto', 'Actividad', 'Persona', 'Detalle', 'Medio', 'Caja', 'Ingreso', 'Egreso', 'Traspaso o apertura', 'N.º documento', 'Respaldo'].map(h)];
    movs.forEach(function (m) {
      filasM.push([m.folio, {v: m.fecha, s: 'fecha'}, m.tipo, nombreDe(estado.Conceptos, m.concepto), nombreDe(estado.Actividades, m.actividad), m.persona,
        m.detalle, m.medio, m.tipo === 'Traspaso' ? m.caja + ' → ' + m.cajaDestino : m.caja, m.tipo === 'Ingreso' ? d(m.monto) : '', m.tipo === 'Egreso' ? d(m.monto) : '',
        m.tipo === 'Traspaso' || m.tipo === 'Saldo inicial' ? d(m.monto) : '', String(m.documento || ''), m.lote ? 'Planilla' : m.respaldo ? (/^https:/.test(m.respaldo) ? {v: 'Ver archivo', enlace: m.respaldo, s: 'enlace'} : 'Sí') : (m.tipo === 'Egreso' ? {v: 'FALTA', s: 'alerta'} : '')]);
    });
    var u = Math.max(4 + movs.length, 5), totalM = u + 1;
    if (!movs.length) filasM.push(['Sin movimientos en el período']);
    filasM.push([tt('Total'), tt(''), tt(''), tt(''), tt(''), tt(''), tt(''), tt(''), tt(''), dt(r.ingresos, 'SUM(J5:J' + u + ')'), dt(r.egresos, 'SUM(K5:K' + u + ')')]);

    // Resumen con fórmulas enlazadas a Movimientos.
    var R = [[t('Rendición de Tesorería · ' + nombre)], [sub(cfg.compania + ' · Emitida el ' + fechaTexto(hoy))], []];
    // Un saldo inicial cargado dentro del período se suma al punto de partida.
    var aporte = movs.filter(function (m) { return m.tipo === 'Saldo inicial'; }).reduce(function (a, m) { return a + m.monto; }, 0);
    R.push([h('Balance del período'), h('Monto')]);
    R.push(['Saldo de apertura', d(total(ini) + aporte)]);
    R.push(['Ingresos', d(r.ingresos, 'Movimientos!J' + totalM)]);
    R.push(['Egresos', d(r.egresos, 'Movimientos!K' + totalM)]);
    R.push([tt('Saldo de cierre'), dt(total(cierre), 'B5+B6-B7')]);
    R.push([]);
    R.push([h('Dónde está el dinero al cierre'), h('Monto')]);
    CAJAS.forEach(function (c) { R.push([c, d(cierre[c])]); });
    R.push([tt('Total en cajas'), dt(total(cierre), 'SUM(B11:B13)')]);
    ['Ingreso', 'Egreso'].forEach(function (tipo) {
      var cs = r.conceptos.filter(function (c) { return c.tipo === tipo; }), col = tipo === 'Ingreso' ? 'J' : 'K';
      R.push([]); R.push([h(tipo + 's por concepto'), h('Monto'), h('Movimientos')]);
      var a = R.length + 1;
      cs.forEach(function (c) {
        var f = R.length + 1;
        R.push([c.nombre, d(c.total, 'SUMIFS(Movimientos!' + col + '5:' + col + u + ',Movimientos!D5:D' + u + ',A' + f + ')'),
          {v: c.n, f: 'COUNTIFS(Movimientos!D5:D' + u + ',A' + f + ',Movimientos!C5:C' + u + ',"' + tipo + '")', s: 'entero'}]);
      });
      if (!cs.length) R.push(['Sin movimientos', d(0), {v: 0, s: 'entero'}]);
      R.push([tt('Total ' + tipo.toLowerCase() + 's'), dt(tipo === 'Ingreso' ? r.ingresos : r.egresos, 'SUM(B' + a + ':B' + R.length + ')'), {v: cs.reduce(function (x, c) { return x + c.n; }, 0), f: 'SUM(C' + a + ':C' + R.length + ')', s: 'enteroTotal'}]);
    });
    var hojas = anual ? [] : [{nombre: 'Rendición', filas: rendicion(estado, periodo, movs), anchos: [12, 13, 26, 16, 52, 14], horizontal: false}];
    hojas.push({nombre: 'Resumen', filas: R, anchos: [38, 18, 14]});

    if (anual) {
      var M = [[t('Mes a mes · ' + periodo)], [], ['Mes', 'Ingresos', 'Egresos', 'Resultado'].map(h)];
      for (var i = 1; i <= 12; i++) {
        var ym = periodo + '-' + dos(i), x = r.meses.filter(function (q) { return q.mes === ym; })[0] || {ingresos: 0, egresos: 0}, f = i + 3;
        var crit = 'Movimientos!B5:B' + u + ',">="&DATE(' + periodo + ',' + i + ',1),Movimientos!B5:B' + u + ',"<"&DATE(' + periodo + ',' + (i + 1) + ',1))';
        M.push([nombreMes(ym), d(x.ingresos, 'SUMIFS(Movimientos!J5:J' + u + ',' + crit), d(x.egresos, 'SUMIFS(Movimientos!K5:K' + u + ',' + crit), d(x.ingresos - x.egresos, 'B' + f + '-C' + f)]);
      }
      M.push([tt('Total'), dt(r.ingresos, 'SUM(B4:B15)'), dt(r.egresos, 'SUM(C4:C15)'), dt(r.ingresos - r.egresos, 'B16-C16')]);
      hojas.push({nombre: 'Mes a mes', filas: M, anchos: [22, 16, 16, 16]});
    }
    hojas.push({nombre: 'Movimientos', filas: filasM, anchos: [15, 12, 13, 24, 18, 26, 34, 15, 30, 14, 14, 19, 16, 13], fijar: 4, filtro: movs.length ? 'A4:N' + u : '', horizontal: true});

    // Cuotas del año del período.
    var anio = periodo.slice(0, 4), tope = anual ? (anio < hoy.slice(0, 4) ? anio + '-12-31' : hoy) : (periodo < hoy.slice(0, 7) ? periodo + '-28' : hoy);
    var K = [[t('Cuotas sociales · ' + anio)], [sub('P = pagada · E = en proceso · M = mes en curso por pagar · D = debe · vacío = no corresponde. Atraso calculado al ' + fechaTexto(tope) + '.')], [],
      [h('Voluntario')].concat(MESES.map(function (m) { return h(m.slice(0, 3)); }), [h('Meses atrasados'), h('Deuda'), h('Estado')])];
    activos(estado).slice().sort(function (a, b) { return a.nombre < b.nombre ? -1 : 1; }).forEach(function (v) {
      var c = cuotasDe(v, estado, tope), fila = [v.nombre];
      for (var i = 1; i <= 12; i++) {
        var e = c.mes[anio + '-' + dos(i)];
        fila.push(!e ? '' : e === 'pagado' ? {v: 'P', s: 'pagada'} : e === 'proceso' ? {v: 'E', s: 'proceso'} : e === 'por pagar' ? {v: 'M', s: 'centro'} : {v: 'D', s: 'alerta'});
      }
      fila.push({v: c.atrasados.length, s: 'entero'}, d(c.deuda), c.alerta ? {v: 'Alerta reglamento', s: 'alerta'} : {v: c.valor <= 0 ? 'Exento' : c.sinDatos ? 'Sin datos' : c.atrasados.length ? 'Atrasado' : c.enProceso ? 'En proceso' : 'Al día', s: 'centro'});
      K.push(fila);
    });
    var fk = K.length;
    K.push([tt('Total')].concat(MESES.map(function () { return tt(''); }), [{v: K.slice(4).reduce(function (a, x) { return a + x[13].v; }, 0), f: 'SUM(N5:N' + fk + ')', s: 'enteroTotal'},
      dt(K.slice(4).reduce(function (a, x) { return a + x[14].v; }, 0), 'SUM(O5:O' + fk + ')'), tt('')]));
    hojas.push({nombre: 'Cuotas', filas: K, anchos: [30].concat(MESES.map(function () { return 6; }), [17, 14, 19]), fijar: 4, horizontal: true});

    // Una actividad suele cruzar meses (se vende antes, se gasta después): se muestra también su resultado acumulado.
    var acum = resumen({Movimientos: estado.Movimientos.filter(function (m) { return m.fecha < fin; }), Conceptos: estado.Conceptos, Actividades: estado.Actividades}, '').actividades;
    // Deudas a la fecha de emisión: resumen por persona y detalle de cobros.
    var personas = activos(estado).slice().sort(function (a, b) { return a.nombre < b.nombre ? -1 : 1; }).map(function (v) { return {v: v, d: deudasDe(v, estado, hoy)}; }), Q = [[t('Deudas por voluntario al ' + fechaTexto(hoy))], [sub('No incluye el mes en curso ni los pagos que están en proceso.')], [], [h('Voluntario'), num('Cuotas'), num('Otros cobros'), num('Total')]];
    personas.forEach(function (x) { var f = Q.length + 1; Q.push([x.v.nombre, d(x.d.cuotas.deuda), d(x.d.otras), d(x.d.total, 'B' + f + '+C' + f)]); });
    var fq = Q.length;
    Q.push([tt('Total')].concat(['B', 'C', 'D'].map(function (k, i) { return dt(personas.reduce(function (a, x) { return a + [x.d.cuotas.deuda, x.d.otras, x.d.total][i]; }, 0), 'SUM(' + k + '5:' + k + fq + ')'); })));
    Q.push([], [h('Detalle de cobros'), h('Concepto'), num('Cobrado'), num('Pagado'), num('En proceso'), num('Saldo')]);
    personas.forEach(function (x) { x.d.cobros.forEach(function (k) { var f = Q.length + 1; Q.push([x.v.nombre, k.nombre + (k.detalle ? ' · ' + k.detalle : ''), d(k.monto), d(k.pagado), d(k.proceso), d(k.saldo, 'MAX(0,C' + f + '-D' + f + '-E' + f + ')')]); }); });
    hojas.push({nombre: 'Deudas', filas: Q, anchos: [30, 34, 16, 16, 16, 16], horizontal: true});

    var A = [[t('Resultado por actividad · ' + nombre)], [sub('El resultado acumulado incluye todos los movimientos de la actividad hasta el cierre del período.')], ['Actividad', 'Ingresos', 'Egresos', 'Resultado del período', 'Resultado acumulado'].map(h)];
    r.actividades.forEach(function (x) { var f = A.length + 1, y = acum.filter(function (q) { return q.id === x.id; })[0]; A.push([x.nombre, d(x.ingresos), d(x.egresos), d(x.ingresos - x.egresos, 'B' + f + '-C' + f), d(y.ingresos - y.egresos)]); });
    if (!r.actividades.length) A.push(['Sin actividades en el período']);
    hojas.push({nombre: 'Actividades', filas: A, anchos: [30, 16, 16, 23, 23]});

    var P = [[t('Pendientes y alertas al ' + fechaTexto(hoy))], [], ['Nivel', 'Asunto', 'Detalle'].map(h)];
    alertas(estado, hoy).forEach(function (a) { P.push([a.nivel === 'grave' ? {v: 'Urgente', s: 'alerta'} : a.nivel === 'media' ? 'Revisar' : 'Aviso', a.titulo, a.detalle]); });
    estado.Movimientos.filter(function (m) { return m.estado === 'En proceso'; }).forEach(function (m) {
      P.push(['Por aprobar', nombreDe(estado.Conceptos, m.concepto) + ' · ' + m.persona, m.tipo + ' de ' + pesos(m.monto) + (m.tipo === 'Egreso' ? ' por reembolsar' : ' en ' + m.medio.toLowerCase()) + ', enviado el ' + fechaTexto(m.creado) + '.']);
    });
    hojas.push({nombre: 'Pendientes', filas: P, anchos: [14, 48, 90], horizontal: true});
    return {archivo: 'Rendicion_' + periodo + '.xlsx', nombre: nombre, hojas: hojas};
  }

  return {TABLAS: TABLAS, CAJAS: CAJAS, MESES: MESES, CUOTAS: CUOTAS, CONFIG_INICIAL: CONFIG_INICIAL, CONCEPTOS_INICIALES: CONCEPTOS_INICIALES, CARGOS: CARGOS, meses: meses, rangoTexto: rangoTexto, porCobrarCuerpo: porCobrarCuerpo, cuerpoDesde: cuerpoDesde, aprobados: aprobados,
    sumarMes: sumarMes, rangoMeses: rangoMeses, nombreMes: nombreMes, fechaTexto: fechaTexto, fechaValida: fechaValida, diasEntre: diasEntre, pesos: pesos, plural: plural,
    enPalabras: enPalabras, config: config, esSi: esSi, nombreDe: nombreDe, cajas: cajas, total: total, resumen: resumen, norma: norma, buscarPersona: buscarPersona, conciliar: conciliar, dobles: dobles, cuotasDe: cuotasDe, deudasDe: deudasDe, activos: activos,
    repetidas: repetidas, alertas: alertas, recordatorio: recordatorio, mensajeCodigo: mensajeCodigo, enlaceGrupo: enlaceGrupo, publico: publico, comprobante: comprobante, libro: libro};
})();
if (typeof module !== 'undefined') module.exports = Nucleo;
