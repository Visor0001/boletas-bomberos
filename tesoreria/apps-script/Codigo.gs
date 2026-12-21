// Archivo generado con «npm run construir». Edita src/, no este archivo.
/**
 * Conexión con Google (Apps Script): planilla privada, Drive, correo y cierre de mes.
 * Antes de usar: Configuración del proyecto → Propiedades de la secuencia de comandos.
 *   FOLDER_ID, NOTIFICATION_EMAIL, CLAVE_TESORERO y CLAVE_PROTESORERO. Luego ejecutar prepararTesoreria.
 */
var ZONA = 'America/Santiago', NOMBRE_LIBRO = 'Tesorería · Libro de la compañía';

function props_() { return PropertiesService.getScriptProperties(); }
function ahora_(f) { return Utilities.formatDate(new Date(), ZONA, f || 'yyyy-MM-dd HH:mm'); }
function hex_(bytes) { return bytes.map(function (n) { return ('0' + ((n + 256) % 256).toString(16)).slice(-2); }).join(''); }
function huella_(clave, sal) {
  var h = sal + clave;
  for (var i = 0; i < 400; i++) h = hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, sal + h, Utilities.Charset.UTF_8));
  return h;
}

function doGet() { return ContentService.createTextOutput(JSON.stringify({ok: true, servicio: 'Tesorería'})).setMimeType(ContentService.MimeType.JSON); }
function doPost(e) {
  var r;
  try {
    var p = JSON.parse(e.postData.contents), lectura = /^(publico|voluntarios|miCuenta|admin)$/.test(p.op), candado = LockService.getScriptLock();
    if (!props_().getProperty('LIBRO_ID')) r = {ok: false, error: 'Tesorería todavía no termina de activar el sistema.'};
    else if (!lectura && !candado.tryLock(30000)) r = {ok: false, error: 'Hay otro envío en proceso. Espera unos segundos y reintenta.'};
    else try { r = servicio_().atender(p); SpreadsheetApp.flush(); } finally { if (!lectura) candado.releaseLock(); }
  } catch (x) { console.error(String(x)); r = {ok: false, error: 'No se pudo completar la solicitud.'}; }
  return ContentService.createTextOutput(JSON.stringify(r)).setMimeType(ContentService.MimeType.JSON);
}

function libro_() {
  var libro = SpreadsheetApp.openById(props_().getProperty('LIBRO_ID')), hojas = {};
  function hoja(t) { return hojas[t] || (hojas[t] = libro.getSheetByName(t)); }
  // Un texto que parte con =, +, - o @ no debe convertirse en fórmula.
  function celda(v) { return typeof v === 'string' && /^[=+\-@]/.test(v) ? "'" + v : v; }
  function fila(t, f) { return [Nucleo.TABLAS[t].map(function (k) { return celda(f[k] == null ? '' : f[k]); })]; }
  return {
    leer: function (t) {
      var h = hoja(t), n = h.getLastRow(), cols = Nucleo.TABLAS[t];
      if (n < 2) return [];
      return h.getRange(2, 1, n - 1, cols.length).getValues().filter(function (f) { return f[0] !== ''; }).map(function (f) {
        var o = {};
        cols.forEach(function (k, i) {
          var v = f[i];
          if (v instanceof Date) v = Utilities.formatDate(v, ZONA, k === 'desde' ? 'yyyy-MM' : k === 'fecha' && t === 'Movimientos' ? 'yyyy-MM-dd' : 'yyyy-MM-dd HH:mm');
          o[k] = k === 'monto' || (v !== '' && (k === 'abonado' || (t === 'Voluntarios' && k === 'cuota') || (t === 'Actividades' && (k === 'ingresos' || k === 'egresos')))) ? Number(v) : String(v);
        });
        return o;
      });
    },
    agregar: function (t, f) { this.agregarVarios(t, [f]); },
    agregarVarios: function (t, fs) {
      if (!fs.length) return;
      var h = hoja(t), n = h.getLastRow() + 1, falta = n + fs.length - 1 - h.getMaxRows();
      if (falta > 0) h.insertRowsAfter(h.getMaxRows(), falta + 200);
      h.getRange(n, 1, fs.length, Nucleo.TABLAS[t].length).setValues(fs.map(function (f) { return fila(t, f)[0]; }));
    },
    guardarVarios: function (t, fs) {
      // Se reescribe la tabla completa de una vez: con cientos de filas es mucho más rápido que una por una.
      var por = {}, todas = this.leer(t), clave = Nucleo.TABLAS[t][0];
      fs.forEach(function (f) { por[f[clave]] = f; });
      hoja(t).getRange(2, 1, todas.length, Nucleo.TABLAS[t].length).setValues(todas.map(function (f) { return fila(t, por[f[clave]] || f)[0]; }));
    },
    guardar: function (t, f) {
      var h = hoja(t), clave = f[Nucleo.TABLAS[t][0]], ids = h.getRange(2, 1, h.getLastRow() - 1, 1).getValues();
      for (var i = 0; i < ids.length; i++) if (String(ids[i][0]) === String(clave)) { h.getRange(i + 2, 1, 1, Nucleo.TABLAS[t].length).setValues(fila(t, f)); return; }
      throw new Error('No se encontró la fila en ' + t);
    }
  };
}
function carpeta_(ruta) {
  return ruta.reduce(function (c, n) { var it = c.getFoldersByName(n); return it.hasNext() ? it.next() : c.createFolder(n); }, DriveApp.getFolderById(props_().getProperty('FOLDER_ID')));
}
function correo_(c) {
  if (MailApp.getRemainingDailyQuota() < 1) throw new Error('Sin cuota de correo.');
  var m = {to: c.para === 'tesoreria' ? props_().getProperty('NOTIFICATION_EMAIL') : c.para, subject: c.asunto, body: c.texto, name: 'Tesorería'};
  if (c.adjunto) m.attachments = [c.adjunto];
  MailApp.sendEmail(m);
}
function comprobantePdf_(c, m) {
  function e(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  var html = '<html><body style="font-family:Arial,sans-serif;color:#1f1a17;padding:30px"><div style="border:2px solid #a3161e;padding:26px"><p style="margin:0;color:#a3161e;font-size:18px"><b>' + e(c.compania) + '</b></p><h1 style="font-size:26px;margin:14px 0 2px">' + e(c.titulo) + '</h1><p style="margin:0;font-size:15px">N.º ' + e(c.folio) +
    '</p><p style="font-size:36px;margin:22px 0 0"><b>' + e(c.monto) + '</b></p><p style="margin:2px 0 20px">Son ' + e(c.palabras) + '</p><table style="width:100%;border-collapse:collapse;font-size:14px">' +
    c.filas.map(function (f) { return '<tr><td style="padding:8px 0;border-top:1px solid #ddd;width:34%;color:#6b625c">' + e(f[0]) + '</td><td style="padding:8px 0;border-top:1px solid #ddd">' + e(f[1]) + '</td></tr>'; }).join('') +
    '</table><table style="width:100%;margin-top:70px;font-size:12px"><tr><td style="border-top:1px solid #333;width:42%;padding-top:6px">Firma Tesorería</td><td></td><td style="border-top:1px solid #333;width:42%;padding-top:6px">Firma quien entrega o recibe</td></tr></table></div></body></html>';
  var pdf = Utilities.newBlob(html, 'text/html', m.folio + '.html').getAs('application/pdf').setName(m.folio + '.pdf');
  carpeta_(['Comprobantes', m.fecha.slice(0, 4)]).createFile(pdf);
  return pdf;
}
function servicio_() {
  var cache = CacheService.getScriptCache();
  return Servicio.crear(libro_(), {
    hoy: function () { return ahora_('yyyy-MM-dd'); }, ahora: function () { return ahora_(); }, uuid: function () { return Utilities.getUuid(); },
    guardarArchivo: function (a) { return carpeta_(['Respaldos', a.fecha.slice(0, 4), a.fecha.slice(0, 7)]).createFile(Utilities.newBlob(Utilities.base64Decode(a.base64), a.mime, a.nombre)).getUrl(); },
    correo: correo_, comprobantePdf: comprobantePdf_, registrarError: function (x) { console.error(x && x.stack || String(x)); },
    sesion: {
      crear: function (rol) { var t = Utilities.getUuid() + Utilities.getUuid(); cache.put('s_' + t, rol, 21600); return t; },
      leer: function (t) { return /^[0-9a-f-]{72}$/.test(String(t)) ? cache.get('s_' + t) : ''; },
      cerrar: function (t) { cache.remove('s_' + t); }
    },
    verificarClave: function (c) {
      var p = props_(), sal = p.getProperty('SAL'), h = c && sal ? huella_(c, sal) : '';
      return h && h === p.getProperty('HUELLA_TESORERO') ? 'Tesorero' : h && h === p.getProperty('HUELLA_PROTESORERO') ? 'Protesorero' : '';
    },
    limite: function (n, max, seg, mirar) {
      var k = 'l_' + n, v = Number(cache.get(k)) || 0;
      if (v >= max) { var e = new Error('Demasiados intentos fallidos. Espera unos minutos y vuelve a probar.'); e.visible = true; throw e; }
      if (!mirar) cache.put(k, String(v + 1), seg);
    }
  });
}

/** Ejecutar desde el editor al instalar y cada vez que se cambie una clave. No borra datos existentes. */
function prepararTesoreria() {
  var p = props_(), correo = p.getProperty('NOTIFICATION_EMAIL') || '', yo = Session.getActiveUser().getEmail();
  if (!yo || yo !== Session.getEffectiveUser().getEmail() || yo.toLowerCase() !== correo.toLowerCase()) throw new Error('Ejecuta esto desde el editor con la cuenta indicada en NOTIFICATION_EMAIL.');
  if (!p.getProperty('FOLDER_ID')) throw new Error('Falta FOLDER_ID en las propiedades.');
  var raiz = DriveApp.getFolderById(p.getProperty('FOLDER_ID'));
  if (!p.getProperty('SAL')) p.setProperty('SAL', Utilities.getUuid() + Utilities.getUuid());
  ['TESORERO', 'PROTESORERO'].forEach(function (r) {
    var c = p.getProperty('CLAVE_' + r);
    if (c) {
      if (c.length < 10) throw new Error('La clave de ' + r.toLowerCase() + ' debe tener al menos 10 caracteres.');
      p.setProperty('HUELLA_' + r, huella_(c, p.getProperty('SAL')));
      p.deleteProperty('CLAVE_' + r); // Solo queda la huella; la clave no se guarda.
    }
  });
  if (!p.getProperty('HUELLA_TESORERO')) throw new Error('Falta CLAVE_TESORERO en las propiedades.');
  var libro;
  if (p.getProperty('LIBRO_ID')) libro = SpreadsheetApp.openById(p.getProperty('LIBRO_ID'));
  else { libro = SpreadsheetApp.create(NOMBRE_LIBRO); DriveApp.getFileById(libro.getId()).moveTo(raiz); libro.setSpreadsheetTimeZone(ZONA); }
  Object.keys(Nucleo.TABLAS).forEach(function (t) {
    if (libro.getSheetByName(t)) return;
    var cols = Nucleo.TABLAS[t], h = libro.insertSheet(t);
    h.getRange(1, 1, h.getMaxRows(), cols.length).setNumberFormat('@');
    if (cols.indexOf('monto') >= 0) h.getRange(2, cols.indexOf('monto') + 1, h.getMaxRows() - 1, 1).setNumberFormat('"$"#,##0');
    h.getRange(1, 1, 1, cols.length).setValues([cols]).setBackground('#a3161e').setFontColor('#ffffff').setFontWeight('bold');
    h.setFrozenRows(1);
    var filas = t === 'Config' ? Nucleo.CONFIG_INICIAL : t === 'Conceptos' ? Nucleo.CONCEPTOS_INICIALES.map(function (c) { return c.concat('Sí'); }) : [];
    if (filas.length) h.getRange(2, 1, filas.length, cols.length).setValues(filas);
  });
  libro.getSheets().forEach(function (h) { if (!Nucleo.TABLAS[h.getName()] && h.getLastRow() === 0) libro.deleteSheet(h); });
  p.setProperty('LIBRO_ID', libro.getId());
  var hay = ScriptApp.getProjectTriggers().map(function (t) { return t.getHandlerFunction(); });
  if (hay.indexOf('cierreMensual') < 0) ScriptApp.newTrigger('cierreMensual').timeBased().onMonthDay(1).atHour(7).inTimezone(ZONA).create();
  if (hay.indexOf('avisoSemanal') < 0) ScriptApp.newTrigger('avisoSemanal').timeBased().onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(8).inTimezone(ZONA).create();
  console.log('Listo. Planilla privada: ' + libro.getUrl());
}

/** Las dos funciones siguientes las ejecuta el reloj de Google: el día 1 de cada mes y cada lunes. */
function excel_(periodo) {
  var l = Nucleo.libro(servicio_().estado(), periodo, ahora_('yyyy-MM-dd')), u = Xlsx.crear(l.hojas);
  return Utilities.newBlob(Array.prototype.slice.call(new Int8Array(u.buffer)), Xlsx.MIME, l.archivo);
}
function cierreMensual() {
  var mes = Nucleo.sumarMes(ahora_('yyyy-MM'), -1), archivos = [excel_(mes)];
  if (mes.slice(5) === '12') archivos.push(excel_(mes.slice(0, 4)));
  var dir = carpeta_(['Rendiciones', mes.slice(0, 4)]);
  archivos.forEach(function (b) { dir.createFile(b); });
  var r = Nucleo.resumen(servicio_().estado(), mes);
  MailApp.sendEmail({to: props_().getProperty('NOTIFICATION_EMAIL'), subject: 'Rendición de ' + Nucleo.nombreMes(mes), name: 'Tesorería', attachments: archivos,
    body: 'Se cerró ' + Nucleo.nombreMes(mes) + '.\n\nIngresos: ' + Nucleo.pesos(r.ingresos) + '\nEgresos: ' + Nucleo.pesos(r.egresos) + '\nResultado: ' + Nucleo.pesos(r.ingresos - r.egresos) + '\n\nEl Excel va adjunto y quedó en la carpeta Rendiciones de tu Drive.'});
}
function avisoSemanal() {
  var e = servicio_().estado(), a = Nucleo.alertas(e, ahora_('yyyy-MM-dd')), n = e.Movimientos.filter(function (m) { return m.estado === 'En proceso'; }).length;
  if (!a.length && !n) return;
  correo_({para: 'tesoreria', asunto: 'Tesorería: ' + Nucleo.plural(n, 'envío por aprobar', 'envíos por aprobar') + ' y ' + Nucleo.plural(a.length, 'alerta', 'alertas'), texto: a.map(function (x) { return '• ' + x.titulo + '\n  ' + x.detalle; }).join('\n\n') || 'Sin alertas.'});
}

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


/** Escritor mínimo de .xlsx, sin librerías. Recibe {nombre, filas, anchos, fijar, filtro, horizontal}. */
var Xlsx = (function () {
  'use strict';
  var ESTILOS = ['normal', 'titulo', 'nota', 'cabecera', 'dinero', 'dineroTotal', 'total', 'fecha', 'entero', 'enteroTotal', 'alerta', 'pagada', 'proceso', 'enlace', 'cabeceraNum', 'centro', 'cabeceraCentro'];
  function esc(s) {
    return String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function col(n) { var s = ''; for (n++; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s; return s; }
  function serie(f) { return Math.round(Date.parse(f + 'T00:00:00Z') / 864e5) + 25569; }
  var XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  var NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"', REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

  function hoja(h) {
    var enlaces = [], x = XML + '<worksheet ' + NS + ' xmlns:r="' + REL + '"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView showGridLines="0" workbookViewId="0">' +
      (h.fijar ? '<pane ySplit="' + h.fijar + '" topLeftCell="A' + (h.fijar + 1) + '" activePane="bottomLeft" state="frozen"/>' : '') + '</sheetView></sheetViews><cols>' +
      h.anchos.map(function (a, i) { return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + a + '" customWidth="1"/>'; }).join('') + '</cols><sheetData>';
    h.filas.forEach(function (f, i) {
      x += '<row r="' + (i + 1) + '"' + (i === 0 ? ' ht="26" customHeight="1"' : '') + '>';
      f.forEach(function (c, j) {
        var o = c !== null && typeof c === 'object' ? c : {v: c}, ref = col(j) + (i + 1), s = ' s="' + Math.max(ESTILOS.indexOf(o.s || 'normal'), 0) + '"', v = o.v;
        if (o.s === 'fecha' && v) { x += '<c r="' + ref + '"' + s + '><v>' + serie(v) + '</v></c>'; return; }
        if (typeof v === 'number') { x += '<c r="' + ref + '"' + s + '>' + (o.f ? '<f>' + esc(o.f) + '</f>' : '') + '<v>' + v + '</v></c>'; return; }
        if (o.enlace) enlaces.push([ref, o.enlace]);
        if (v === '' || v == null) x += '<c r="' + ref + '"' + s + '/>';
        else x += '<c r="' + ref + '"' + s + ' t="inlineStr"><is><t xml:space="preserve">' + esc(v) + '</t></is></c>';
      });
      x += '</row>';
    });
    x += '</sheetData>' + (h.filtro ? '<autoFilter ref="' + h.filtro + '"/>' : '') +
      (enlaces.length ? '<hyperlinks>' + enlaces.map(function (e, i) { return '<hyperlink ref="' + e[0] + '" r:id="rId' + (i + 1) + '"/>'; }).join('') + '</hyperlinks>' : '') +
      '<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup paperSize="1" orientation="' + (h.horizontal ? 'landscape' : 'portrait') + '" fitToWidth="1" fitToHeight="0"/></worksheet>';
    return {xml: x, rels: enlaces.length ? XML + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + enlaces.map(function (e, i) {
      return '<Relationship Id="rId' + (i + 1) + '" Type="' + REL + '/hyperlink" Target="' + esc(e[1]) + '" TargetMode="External"/>'; }).join('') + '</Relationships>' : ''};
  }

  function estilos() {
    function font(extra, color) { return '<font>' + extra + '<color rgb="FF' + color + '"/><name val="Calibri"/></font>'; }
    var fuentes = [font('<sz val="11"/>', '1F1A17'), font('<b/><sz val="16"/>', 'A3161E'), font('<sz val="10"/>', '6B625C'), font('<b/><sz val="11"/>', 'FFFFFF'),
      font('<b/><sz val="11"/>', '1F1A17'), font('<b/><sz val="11"/>', 'A3161E'), font('<u/><sz val="11"/>', '0B5E8A')];
    var rellenos = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'].concat(['A3161E', 'F3EEE9', 'FBE3E1', 'E3F1E7', 'FFF1CC'].map(function (c) {
      return '<fill><patternFill patternType="solid"><fgColor rgb="FF' + c + '"/><bgColor indexed="64"/></patternFill></fill>'; }));
    function xf(num, f, r, b, al) { return '<xf numFmtId="' + num + '" fontId="' + f + '" fillId="' + r + '" borderId="' + b + '" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">' + (al ? '<alignment ' + al + '/>' : '') + '</xf>'; }
    var c = 'horizontal="center"', v = 'vertical="center"';
    var xfs = [xf(0, 0, 0, 1, 'vertical="top"'), xf(0, 1, 0, 0, v), xf(0, 2, 0, 0), xf(0, 3, 2, 0, v), xf(164, 0, 0, 1), xf(164, 4, 3, 2), xf(0, 4, 3, 2), xf(165, 0, 0, 1, 'horizontal="left"'),
      xf(1, 0, 0, 1), xf(1, 4, 3, 2), xf(0, 5, 4, 1, c), xf(0, 0, 5, 1, c), xf(0, 0, 6, 1, c), xf(0, 6, 0, 1), xf(0, 3, 2, 0, 'horizontal="right" ' + v), xf(0, 0, 0, 1, c), xf(0, 3, 2, 0, c + ' ' + v)];
    return XML + '<styleSheet ' + NS + '><numFmts count="2"><numFmt numFmtId="164" formatCode="&quot;$&quot;#,##0;[Red]-&quot;$&quot;#,##0"/><numFmt numFmtId="165" formatCode="dd\\-mm\\-yyyy"/></numFmts>' +
      '<fonts count="' + fuentes.length + '">' + fuentes.join('') + '</fonts><fills count="' + rellenos.length + '">' + rellenos.join('') + '</fills>' +
      '<borders count="3"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="thin"><color rgb="FFE4DCD5"/></bottom><diagonal/></border><border><left/><right/><top style="thin"><color rgb="FF1F1A17"/></top><bottom/><diagonal/></border></borders>' +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="' + xfs.length + '">' + xfs.join('') + '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  }

  function partes(hojas) {
    var p = [], R = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
    p.push(['[Content_Types].xml', XML + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="' + R + 'sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="' + R + 'styles+xml"/>' +
      hojas.map(function (h, i) { return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="' + R + 'worksheet+xml"/>'; }).join('') + '</Types>']);
    p.push(['_rels/.rels', XML + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="' + REL + '/officeDocument" Target="xl/workbook.xml"/></Relationships>']);
    var filtros = hojas.map(function (h, i) { return h.filtro ? '<definedName name="_xlnm._FilterDatabase" localSheetId="' + i + '" hidden="1">' + h.nombre.replace(/^(.* .*)$/, "'$1'") + '!' + h.filtro.replace(/([A-Z]+)(\d+)/g, '$$$1$$$2') + '</definedName>' : ''; }).join('');
    p.push(['xl/workbook.xml', XML + '<workbook ' + NS + ' xmlns:r="' + REL + '"><sheets>' + hojas.map(function (h, i) { return '<sheet name="' + esc(h.nombre) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'; }).join('') + '</sheets>' +
      (filtros ? '<definedNames>' + filtros + '</definedNames>' : '') + '<calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>']);
    p.push(['xl/_rels/workbook.xml.rels', XML + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + hojas.map(function (h, i) { return '<Relationship Id="rId' + (i + 1) + '" Type="' + REL + '/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'; }).join('') +
      '<Relationship Id="rId' + (hojas.length + 1) + '" Type="' + REL + '/styles" Target="styles.xml"/></Relationships>']);
    p.push(['xl/styles.xml', estilos()]);
    hojas.forEach(function (h, i) {
      var o = hoja(h);
      p.push(['xl/worksheets/sheet' + (i + 1) + '.xml', o.xml]);
      if (o.rels) p.push(['xl/worksheets/_rels/sheet' + (i + 1) + '.xml.rels', o.rels]);
    });
    return p;
  }

  // ZIP sin compresión: suficiente para planillas de texto y válido en todas partes.
  var TABLA = (function () { var t = []; for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc(b) { var c = 0xFFFFFFFF; for (var i = 0; i < b.length; i++) c = TABLA[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function utf8(s) { var t = unescape(encodeURIComponent(s)), b = new Uint8Array(t.length); for (var i = 0; i < t.length; i++) b[i] = t.charCodeAt(i); return b; }
  function zip(archivos) {
    var trozos = [], central = [], pos = 0;
    function num(v, n) { var a = []; for (var i = 0; i < n; i++) a.push((v >>> (8 * i)) & 255); return a; }
    function agregar(b) { trozos.push(b); pos += b.length; }
    archivos.forEach(function (a) {
      var nombre = utf8(a[0]), datos = utf8(a[1]), base = num(20, 2).concat(num(0x0800, 2), num(0, 2), num(0, 2), num(0x5C21, 2), num(crc(datos), 4), num(datos.length, 4), num(datos.length, 4), num(nombre.length, 2), num(0, 2));
      central.push([num(0x02014b50, 4).concat(num(20, 2), base, num(0, 2), num(0, 2), num(0, 2), num(0, 4), num(pos, 4)), nombre]);
      agregar(num(0x04034b50, 4).concat(base)); agregar(nombre); agregar(datos);
    });
    var inicio = pos;
    central.forEach(function (c) { agregar(c[0]); agregar(c[1]); });
    agregar(num(0x06054b50, 4).concat(num(0, 4), num(archivos.length, 2), num(archivos.length, 2), num(pos - inicio, 4), num(inicio, 4), num(0, 2)));
    var r = new Uint8Array(pos), i = 0;
    trozos.forEach(function (b) { r.set(b, i); i += b.length; });
    return r;
  }
  return {crear: function (hojas) { return zip(partes(hojas)); }, MIME: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'};
})();


/**
 * Operaciones de Tesorería. No sabe si guarda en Google o en la demo:
 *  - libro: leer(tabla), agregar(tabla, ficha), agregarVarios(tabla, fichas), guardar(tabla, ficha), guardarVarios(tabla, fichas)
 *  - env: hoy(), ahora(), uuid(), guardarArchivo(), correo(), comprobantePdf(), sesion, verificarClave(), limite()
 */
var Servicio = (function () {
  'use strict';
  function fallar(m) { var e = new Error(m); e.visible = true; throw e; }
  function texto(v, max) { return String(v == null ? '' : v).replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, max || 200); }

  function crear(libro, env) {
    function estado() {
      var e = {};
      ['Config', 'Voluntarios', 'Conceptos', 'Actividades', 'Cobros', 'Cuerpo', 'Cargas', 'Movimientos'].forEach(function (t) { e[t] = libro.leer(t); });
      e.Movimientos.forEach(function (m) { m.monto = Number(m.monto) || 0; });
      return e;
    }
    function anotar(quien, accion, ref, detalle) { libro.agregar('Bitacora', {fecha: env.ahora(), quien: quien, accion: accion, ref: ref, detalle: texto(detalle, 300)}); }
    function buscar(lista, id, que) { return lista.filter(function (x) { return x.id === id; })[0] || fallar('No se encontró ' + que + '. Actualiza la página.'); }
    function monto(v) { var n = Number(v); if (!/^\d{1,9}$/.test(String(v).trim()) || n <= 0) fallar('Escribe el monto en pesos, sin puntos ni decimales.'); return n; }
    function fecha(v) { v = String(v || ''); if (!Nucleo.fechaValida(v) || v < '2015-01-01') fallar('Indica una fecha válida.'); if (v > env.hoy()) fallar('La fecha no puede estar en el futuro.'); return v; }
    function sesion(p) { return env.sesion.leer(p.token) || fallar('La sesión de administración terminó. Vuelve a entrar con tu clave.'); }
    /** Los voluntarios no usan clave: eligen su nombre. Todo lo que envían queda «En proceso» hasta que Tesorería lo valida. */
    function socio(p, e) { return Nucleo.activos(e).filter(function (x) { return x.id === String(p.voluntario || ''); })[0] || fallar('Elige tu nombre en la lista.'); }
    /** Comprueba la firma real del archivo, no solo el tipo que declara el navegador. */
    function archivo(a, obligatorio) {
      if (!a || !a.base64) { if (obligatorio) fallar('Falta la foto. Sin foto no se puede enviar.'); return null; }
      var b = String(a.base64), mime = /^\/9j\//.test(b) ? 'image/jpeg' : /^iVBORw0KGgo/.test(b) ? 'image/png' : /^JVBERi/.test(b) ? 'application/pdf' : '';
      if (!mime) fallar('El archivo debe ser una foto JPG o PNG, o un PDF.');
      if (b.length > 14e6) fallar('El archivo supera los 10 MB.');
      return {base64: b, mime: mime};
    }
    function subir(a, m) {
      if (!a) return '';
      var ext = {'image/jpeg': 'jpg', 'image/png': 'png', 'application/pdf': 'pdf'}[a.mime];
      return env.guardarArchivo({base64: a.base64, mime: a.mime, fecha: m.fecha, nombre: [m.fecha, m.tipo, m.persona || 'Tesoreria', m.documento || m.id.slice(0, 8)].join('_')
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9_-]+/g, '-') + '.' + ext});
    }
    function repetida(e, solicitud) {
      if (!/^[0-9a-f-]{36}$/i.test(String(solicitud || ''))) fallar('Vuelve a abrir el formulario antes de enviar.');
      return e.Movimientos.filter(function (m) { return m.solicitud === solicitud; })[0];
    }
    function folio(e, m) {
      var pre = {Ingreso: 'ING', Egreso: 'EGR', Traspaso: 'TRA', 'Saldo inicial': 'INI'}[m.tipo] + '-' + m.fecha.slice(0, 4) + '-', max = 0;
      e.Movimientos.forEach(function (x) { if (String(x.folio).indexOf(pre) === 0) max = Math.max(max, Number(x.folio.slice(pre.length)) || 0); });
      return pre + ('000' + (max + 1)).slice(-4);
    }
    function vacio() { var m = {}; Nucleo.TABLAS.Movimientos.forEach(function (k) { m[k] = ''; }); m.id = env.uuid(); m.creado = env.ahora(); return m; }
    function avisar(asunto, lineas) { try { env.correo({para: 'tesoreria', asunto: asunto, texto: lineas.filter(Boolean).join('\n')}); return true; } catch (x) { return false; } }
    function mesesLibres(e, v, meses) {
      var c = Nucleo.cuotasDe(v, e, env.hoy()), tope = Nucleo.sumarMes(env.hoy().slice(0, 7), 12);
      meses = (meses || []).map(String).filter(function (x, i, a) { return a.indexOf(x) === i; }).sort();
      if (!meses.length) fallar('Elige al menos un mes de cuota.');
      meses.forEach(function (x) {
        if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(x) || x < v.desde || x > tope) fallar('Uno de los meses no corresponde.');
        if (c.mes[x] === 'pagado') fallar('La cuota de ' + Nucleo.nombreMes(x) + ' ya está pagada.');
        if (c.mes[x] === 'proceso') fallar('La cuota de ' + Nucleo.nombreMes(x) + ' ya tiene un pago en proceso.');
      });
      if (c.valor <= 0) fallar('Esta persona no tiene cuota asignada.');
      return {meses: meses, monto: meses.length * c.valor};
    }

    /** Asocia un ingreso a un cobro asignado, completo o como abono. */
    function abonar(e, m, v, p) {
      var k = Nucleo.deudasDe(v, e, env.hoy()).cobros.filter(function (x) { return x.id === p.cobro; })[0] || fallar('Ese cobro ya no existe.');
      m.monto = monto(p.monto);
      if (m.monto > k.saldo) fallar(k.saldo ? 'El máximo por pagar de este cobro es ' + Nucleo.pesos(k.saldo) + '.' : 'Este cobro no tiene saldo pendiente.');
      m.cobro = k.id; m.concepto = k.concepto; m.actividad = k.actividad;
    }

    var op = {
      publico: function () { return Nucleo.publico(estado(), env.hoy()); },

      /** Solo nombres: el correo y el resto de la ficha los ve la administración. */
      voluntarios: function () {
        var e = estado();
        return {compania: Nucleo.config(e).compania, lista: Nucleo.activos(e).map(function (v) { return {id: v.id, nombre: v.nombre}; }).sort(function (a, b) { return a.nombre < b.nombre ? -1 : 1; })};
      },

      miCuenta: function (p) {
        var e = estado(), v = socio(p, e), cfg = Nucleo.config(e), d = Nucleo.deudasDe(v, e, env.hoy());
        return {id: v.id, nombre: v.nombre, cobros: d.cobros, otras: d.otras, total: d.total, enProceso: d.enProceso, desde: v.desde, compania: cfg.compania, hoy: env.hoy(), mesesAlerta: cfg.mesesAlerta, tesorero: cfg.tesorero, protesorero: cfg.protesorero,
          cuotas: d.cuotas,
          conceptos: e.Conceptos.filter(function (c) { return Nucleo.esSi(c.activo); }).map(function (c) { return {id: c.id, nombre: c.nombre, tipo: c.tipo}; }),
          actividades: e.Actividades.filter(function (a) { return Nucleo.esSi(a.activo); }).map(function (a) { return {id: a.id, nombre: a.nombre}; }),
          movimientos: e.Movimientos.filter(function (m) { return m.voluntario === v.id; }).sort(function (a, b) { return a.creado < b.creado ? 1 : -1; }).slice(0, 60).map(function (m) {
            return {id: m.id, folio: m.folio, tipo: m.tipo, fecha: m.fecha, concepto: Nucleo.nombreDe(e.Conceptos, m.concepto), actividad: Nucleo.nombreDe(e.Actividades, m.actividad), monto: m.monto, medio: m.medio,
              caja: m.caja, meses: m.meses, documento: m.documento, foto: Boolean(m.respaldo), estado: m.estado, creado: m.creado, resuelto: m.resuelto, nota: m.nota,
              comprobante: m.estado === 'Aprobado' ? Nucleo.comprobante(m, e) : null};
          })};
      },

      /** Envío de un voluntario: siempre queda «En proceso» hasta que Tesorería lo valida. */
      enviar: function (p) {
        var e = estado(), v = socio(p, e), ya = repetida(e, p.solicitud);
        if (ya) return {id: ya.id, repetido: true};
        env.limite('envio', 60, 3600);
        var m = vacio(), a, concepto;
        m.voluntario = v.id; m.persona = v.nombre; m.solicitud = p.solicitud; m.creadoPor = v.nombre; m.estado = 'En proceso'; m.detalle = texto(p.detalle, 300);
        if (p.clase === 'compra') {
          m.tipo = 'Egreso'; m.medio = 'Por reembolsar';
          m.documento = texto(p.documento, 40) || fallar('Escribe el número de la boleta.');
        } else {
          m.tipo = 'Ingreso';
          m.medio = p.medio === 'Efectivo' ? 'Efectivo' : 'Transferencia';
          m.caja = m.medio === 'Transferencia' ? 'Banco' : p.recibe === 'protesorero' ? 'Efectivo protesorero' : 'Efectivo tesorero';
        }
        m.fecha = fecha(p.fecha);
        if (p.clase === 'cuota') { var q = mesesLibres(e, v, p.meses); m.concepto = Nucleo.CUOTAS; m.meses = q.meses.join(','); m.monto = q.monto; }
        else if (p.clase === 'cobro') abonar(e, m, v, p);
        else {
          concepto = buscar(e.Conceptos, p.concepto, 'el concepto');
          if (concepto.tipo !== m.tipo || concepto.id === Nucleo.CUOTAS) fallar('Elige un concepto de la lista.');
          m.concepto = concepto.id; m.monto = monto(p.monto);
          if (p.actividad) m.actividad = buscar(e.Actividades, p.actividad, 'la actividad').id;
        }
        a = archivo(p.archivo, m.medio !== 'Efectivo');
        m.respaldo = subir(a, m);
        libro.agregar('Movimientos', m);
        e.Movimientos.push(m);
        var doble = Nucleo.repetidas(e).filter(function (r) { return r.id === m.id; })[0], nombre = Nucleo.nombreDe(e.Conceptos, m.concepto);
        anotar(v.nombre, 'Envió', m.id, m.tipo + ' ' + nombre + ' ' + Nucleo.pesos(m.monto));
        var aviso = avisar((doble ? 'REVISAR: posible boleta repetida · ' : 'Por aprobar: ') + nombre + ' · ' + Nucleo.pesos(m.monto), [
          m.tipo === 'Egreso' ? v.nombre + ' rindió una compra.' : v.nombre + ' informó un pago en ' + m.medio.toLowerCase() + '.', '',
          'Concepto: ' + nombre, 'Monto: ' + Nucleo.pesos(m.monto), 'Fecha: ' + Nucleo.fechaTexto(m.fecha), m.meses && 'Meses: ' + m.meses.split(',').map(function (x) { return Nucleo.nombreMes(x); }).join(', '),
          m.documento && 'N.º de boleta: ' + m.documento, m.medio === 'Efectivo' && 'Declara haberlo entregado a: ' + (m.caja === 'Efectivo protesorero' ? 'protesorero' : 'tesorero'), m.detalle && 'Detalle: ' + m.detalle,
          doble && 'ATENCIÓN: ya existe otra boleta con el mismo número y monto.', '', 'Entra al modo administrador para aprobar o rechazar.']);
        return {id: m.id, aviso: aviso, enEfectivo: m.medio === 'Efectivo'};
      },

      entrar: function (p) {
        env.limite('clave', 8, 600, true);
        var rol = env.verificarClave(String(p.clave || ''));
        if (!rol) { env.limite('clave', 8, 600); fallar('Clave incorrecta.'); }
        anotar(rol, 'Entró al modo administrador', '', '');
        return {token: env.sesion.crear(rol), rol: rol};
      },
      salir: function (p) { env.sesion.cerrar(p.token); return {}; },

      admin: function (p) {
        var rol = sesion(p), e = estado();
        return {rol: rol, hoy: env.hoy(), estado: e, bitacora: libro.leer('Bitacora').slice(-40).reverse()};
      },

      resolver: function (p) {
        var rol = sesion(p), e = estado(), m = buscar(e.Movimientos, p.id, 'el movimiento');
        if (m.estado !== 'En proceso') fallar('Este movimiento ya fue resuelto como «' + m.estado + '».');
        m.nota = texto(p.nota, 300);
        if (!p.aprobar) { if (!m.nota) fallar('Escribe el motivo del rechazo.'); m.estado = 'Rechazado'; }
        else {
          if (Nucleo.CAJAS.indexOf(p.caja) < 0) fallar('Elige la caja.');
          if (m.medio === 'Efectivo' && p.caja === 'Banco') fallar('Un pago en efectivo entra a la caja de quien lo recibió. Luego registra el traspaso al banco.');
          if (m.medio === 'Transferencia' && p.caja !== 'Banco') fallar('Una transferencia entra a la caja Banco.');
          m.caja = p.caja; m.estado = 'Aprobado'; m.folio = folio(e, m);
          if (m.tipo === 'Egreso') m.medio = p.caja === 'Banco' ? 'Transferencia' : 'Efectivo';
        }
        m.resuelto = env.ahora(); m.resueltoPor = rol;
        libro.guardar('Movimientos', m);
        anotar(rol, m.estado === 'Aprobado' ? 'Aprobó' : 'Rechazó', m.folio || m.id, m.persona + ' ' + Nucleo.pesos(m.monto) + (m.nota ? ' · ' + m.nota : ''));
        return emitir(e, m);
      },

      /** Movimiento que Tesorería ingresa directamente: queda aprobado de inmediato. */
      registrar: function (p) {
        var rol = sesion(p), e = estado(), ya = repetida(e, p.solicitud), m = vacio();
        if (ya) return {id: ya.id, folio: ya.folio, repetido: true};
        m.solicitud = p.solicitud; m.tipo = p.tipo; m.fecha = fecha(p.fecha); m.detalle = texto(p.detalle, 300); m.creadoPor = rol;
        if (Nucleo.CAJAS.indexOf(p.caja) < 0) fallar('Elige la caja.');
        m.caja = p.caja; m.medio = p.caja === 'Banco' ? 'Transferencia' : 'Efectivo';
        if (p.tipo === 'Traspaso') {
          if (Nucleo.CAJAS.indexOf(p.cajaDestino) < 0 || p.cajaDestino === p.caja) fallar('Elige una caja de destino distinta.');
          m.cajaDestino = p.cajaDestino; m.monto = monto(p.monto); m.medio = 'Entre cajas';
        } else if (p.tipo === 'Saldo inicial') m.monto = monto(p.monto);
        else if (p.cobro) { var s = buscar(e.Voluntarios, p.voluntario, 'el voluntario'); m.tipo = 'Ingreso'; m.voluntario = s.id; m.persona = s.nombre; abonar(e, m, s, p); }
        else if (p.tipo === 'Ingreso' || p.tipo === 'Egreso') {
          var c = buscar(e.Conceptos, p.concepto, 'el concepto');
          if (c.tipo !== p.tipo) fallar('El concepto no corresponde a un ' + p.tipo.toLowerCase() + '.');
          m.concepto = c.id; m.persona = texto(p.persona, 140); m.documento = texto(p.documento, 40);
          if (p.actividad) m.actividad = buscar(e.Actividades, p.actividad, 'la actividad').id;
          if (p.voluntario) { var v = buscar(e.Voluntarios, p.voluntario, 'el voluntario'); m.voluntario = v.id; m.persona = v.nombre; }
          if (c.id === Nucleo.CUOTAS) { if (!m.voluntario) fallar('Elige el voluntario que paga la cuota.'); var q = mesesLibres(e, v, p.meses); m.meses = q.meses.join(','); m.monto = q.monto; }
          else m.monto = monto(p.monto);
        } else fallar('Elige el tipo de movimiento.');
        m.respaldo = subir(archivo(p.archivo, false), m);
        m.estado = 'Aprobado'; m.folio = folio(e, m); m.resuelto = env.ahora(); m.resueltoPor = rol;
        libro.agregar('Movimientos', m);
        anotar(rol, 'Registró', m.folio, m.tipo + ' ' + Nucleo.pesos(m.monto));
        return emitir(e, m);
      },

      /** Nada se borra: un error se anula con motivo y queda en el historial. */
      anular: function (p) {
        var rol = sesion(p), e = estado(), m = buscar(e.Movimientos, p.id, 'el movimiento'), motivo = texto(p.motivo, 300);
        if (m.estado !== 'Aprobado') fallar('Solo se puede anular un movimiento aprobado.');
        if (!motivo) fallar('Escribe el motivo de la anulación.');
        m.estado = 'Anulado'; m.nota = 'Anulado por ' + rol + ' el ' + env.ahora() + ': ' + motivo;
        libro.guardar('Movimientos', m); anotar(rol, 'Anuló', m.folio, motivo);
        return {};
      },

      ficha: function (p) {
        var rol = sesion(p), e = estado(), f = p.ficha || {}, t = p.tabla, x, nueva;
        if (t === 'Config') {
          var def = Nucleo.CONFIG_INICIAL.filter(function (c) { return c[0] === f.clave; })[0] || fallar('Ajuste desconocido.');
          var valor = texto(f.valor, 140);
          if (/^(cuotaMensual|mesesAlerta|diasEfectivo)$/.test(f.clave) && !/^\d{1,7}$/.test(valor)) fallar('Usa solo números enteros.');
          if (!valor) fallar('El valor no puede quedar vacío.');
          if (f.clave === 'cuentasPublicas' && valor !== 'Sí' && valor !== 'No') fallar('Elige Sí o No.');
          x = e.Config.filter(function (c) { return c.clave === f.clave; })[0];
          if (x) { x.valor = valor; libro.guardar('Config', x); } else libro.agregar('Config', {clave: f.clave, valor: valor, descripcion: def[2]});
          anotar(rol, 'Cambió ajuste', f.clave, valor);
          return {};
        }
        if (['Voluntarios', 'Conceptos', 'Actividades'].indexOf(t) < 0) fallar('Lista desconocida.');
        nueva = !f.id; x = nueva ? {id: env.uuid().slice(0, 8)} : buscar(e[t], f.id, 'la ficha');
        x.nombre = texto(f.nombre, 140) || fallar('Escribe el nombre.');
        if (e[t].some(function (o) { return o.id !== x.id && o.nombre.toLowerCase() === x.nombre.toLowerCase(); })) fallar('Ya existe «' + x.nombre + '».');
        x.activo = f.activo === false || f.activo === 'No' ? 'No' : 'Sí';
        if (t === 'Conceptos') {
          if (f.tipo !== 'Ingreso' && f.tipo !== 'Egreso') fallar('Indica si es ingreso o egreso.');
          if (!nueva && f.tipo !== x.tipo && e.Movimientos.some(function (m) { return m.concepto === x.id; })) fallar('Este concepto ya tiene movimientos: no se puede cambiar su tipo.');
          if (x.id === Nucleo.CUOTAS && (f.tipo !== 'Ingreso' || x.activo === 'No')) fallar('Cuotas sociales debe seguir activo como ingreso.');
          x.tipo = f.tipo;
        }
        if (t === 'Actividades') { if (nueva) x.ingresos = x.egresos = x.nota = ''; x.anio = String(f.anio || ''); if (!/^20\d{2}$/.test(x.anio)) fallar('Indica el año de la actividad.'); }
        if (t === 'Voluntarios') {
          x.correo = texto(f.correo, 140); x.telefono = texto(f.telefono, 20).replace(/[^\d+ ]/g, ''); x.cargo = texto(f.cargo, 60);
          if (x.correo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x.correo)) fallar('Revisa el correo.');
          if (x.telefono && x.telefono.replace(/\D/g, '').length < 8) fallar('Revisa el teléfono.');
          x.desde = String(f.desde || ''); if (x.desde && !/^20\d{2}-(0[1-9]|1[0-2])$/.test(x.desde)) fallar('Revisa el mes desde el que paga cuota.');
          x.hasta = String(f.hasta || ''); if (x.hasta && (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(x.hasta) || x.hasta < x.desde)) fallar('Revisa el último mes en que paga cuota.');
          x.cuota = f.cuota === '' || f.cuota == null ? '' : /^\d{1,7}$/.test(String(f.cuota)) ? Number(f.cuota) : fallar('La cuota especial debe ser un número.');
          if (nueva) { x.pagadas = x.parciales = ''; }
          // «Pagado hasta»: marca de una vez los meses que ya venían pagados.
          if (f.pagadoHasta) { if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(f.pagadoHasta) || !x.desde || f.pagadoHasta < x.desde) fallar('El mes pagado debe ser posterior al inicio.'); x.pagadas = Nucleo.rangoMeses(x.desde, f.pagadoHasta).join(','); }
        }
        if (nueva) libro.agregar(t, x); else libro.guardar(t, x);
        anotar(rol, nueva ? 'Agregó a ' + t : 'Editó ' + t, x.id, x.nombre);
        return {id: x.id};
      },

      /** Asigna un mismo cobro (cena, talonario) a varias personas. Repetirlo no lo duplica. */
      cobrar: function (p) {
        var rol = sesion(p), e = estado(), c = buscar(e.Conceptos, p.concepto, 'el concepto'), n = monto(p.monto), det = texto(p.detalle, 140), act = p.actividad ? buscar(e.Actividades, p.actividad, 'la actividad').id : '', ids = p.voluntarios || [];
        if (c.tipo !== 'Ingreso' || c.id === Nucleo.CUOTAS) fallar('Elige un concepto de ingreso distinto de las cuotas.');
        if (!ids.length) fallar('Elige al menos un voluntario.');
        var nuevos = ids.map(function (id) { return buscar(e.Voluntarios, id, 'el voluntario'); }).filter(function (v) {
          return !e.Cobros.some(function (x) { return x.voluntario === v.id && x.concepto === c.id && x.actividad === act && (x.origen || x.detalle === det) && x.estado !== 'Anulado'; });
        }).map(function (v) { return {id: env.uuid().slice(0, 13), voluntario: v.id, concepto: c.id, actividad: act, detalle: det, monto: n, creado: env.ahora(), estado: 'Vigente', abonado: 0, origen: '', corte: ''}; });
        libro.agregarVarios('Cobros', nuevos);
        anotar(rol, 'Asignó cobro', '', c.nombre + ' ' + Nucleo.pesos(n) + ' a ' + Nucleo.plural(nuevos.length, 'persona', 'personas'));
        return {creados: nuevos.length, repetidos: ids.length - nuevos.length};
      },
      anularCobro: function (p) {
        var rol = sesion(p), e = estado(), x = buscar(e.Cobros, p.id, 'el cobro');
        if (Number(x.abonado) || e.Movimientos.some(function (m) { return m.cobro === x.id && (m.estado === 'Aprobado' || m.estado === 'En proceso'); })) fallar('Este cobro ya tiene pagos. Anula primero esos pagos.');
        x.estado = 'Anulado'; libro.guardar('Cobros', x); anotar(rol, 'Anuló cobro', x.id, Nucleo.nombreDe(e.Voluntarios, x.voluntario) + ' ' + Nucleo.pesos(x.monto));
        return {};
      },

      /**
       * Carga de un Excel ya revisado en pantalla. Cada fila se valida de nuevo; las que no cumplen se informan
       * y no se guardan. El identificador de carga evita duplicar si se reintenta y permite deshacerla completa.
       */
      importar: function (p) {
        var rol = sesion(p), e = estado(), lote = String(p.lote || ''), filas = p.filas || [], nuevos = [], saltadas = [], origen = texto(p.archivo, 80);
        if (!/^[0-9a-f-]{36}$/i.test(lote)) fallar('Vuelve a elegir el archivo.');
        if (!filas.length) fallar('No hay filas para cargar.');
        if (filas.length > 1000) fallar('Carga como máximo 1.000 filas por vez.');
        var hechas = {}; e.Movimientos.forEach(function (m) { if (m.lote === lote) hechas[m.solicitud] = 1; });
        filas.slice().sort(function (a, b) { return a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0; }).forEach(function (f) {
          var m = vacio(), sol = lote + ':' + f.n;
          if (hechas[sol]) return;
          try {
            if (f.tipo !== 'Ingreso' && f.tipo !== 'Egreso') fallar('no indica si es ingreso o egreso');
            var c = buscar(e.Conceptos, f.concepto, 'el concepto');
            if (c.tipo !== f.tipo) fallar('el concepto no corresponde al tipo');
            if (Nucleo.CAJAS.indexOf(f.caja) < 0) fallar('falta la caja');
            m.tipo = f.tipo; m.fecha = fecha(f.fecha); m.monto = monto(f.monto); m.concepto = c.id; m.caja = f.caja; m.medio = f.caja === 'Banco' ? 'Transferencia' : 'Efectivo';
            m.detalle = texto(f.detalle, 300); m.documento = texto(f.documento, 40); m.persona = texto(f.persona, 140);
            if (f.actividad) m.actividad = buscar(e.Actividades, f.actividad, 'la actividad').id;
            if (f.voluntario) { var v = buscar(e.Voluntarios, f.voluntario, 'el voluntario'); m.voluntario = v.id; m.persona = v.nombre; if (c.id === Nucleo.CUOTAS && (f.meses || []).length) { var q = mesesLibres(e, v, f.meses); if (q.monto !== m.monto) fallar('el monto no coincide con los meses de cuota'); m.meses = q.meses.join(','); } if (f.cobro) abonar(e, m, v, f); }
            m.solicitud = sol; m.lote = lote; m.estado = 'Aprobado'; m.folio = folio(e, m); m.creadoPor = rol + ' · ' + origen; m.resuelto = env.ahora(); m.resueltoPor = rol;
            e.Movimientos.push(m); nuevos.push(m);
          } catch (x) { if (!x.visible) throw x; saltadas.push({n: f.n, motivo: x.message}); }
        });
        libro.agregarVarios('Movimientos', nuevos);
        if (nuevos.length) anotar(rol, 'Cargó Excel', lote, origen + ': ' + Nucleo.plural(nuevos.length, 'movimiento', 'movimientos'));
        return {cargados: nuevos.length, saltadas: saltadas};
      },
      /** Cambia la clasificación de un movimiento, o le asigna quién pagó, sin tocar monto, fecha ni caja. */
      reclasificar: function (p) {
        var rol = sesion(p), e = estado(), m = buscar(e.Movimientos, p.id, 'el movimiento'), c = buscar(e.Conceptos, p.concepto, 'el concepto');
        if (c.tipo !== m.tipo) fallar('El concepto debe ser de ' + m.tipo.toLowerCase() + '.');
        if ((c.id === Nucleo.CUOTAS) !== (m.concepto === Nucleo.CUOTAS)) fallar('Las cuotas se registran aparte. Anula este movimiento y vuelve a ingresarlo.');
        m.concepto = c.id; m.actividad = p.actividad ? buscar(e.Actividades, p.actividad, 'la actividad').id : '';
        var v = p.voluntario ? buscar(e.Voluntarios, p.voluntario, 'la persona') : null;
        if (v && (m.voluntario || m.tipo !== 'Ingreso')) fallar('Este movimiento ya tiene una persona asignada.');
        if (v) m.voluntario = v.id;
        libro.guardar('Movimientos', m); anotar(rol, 'Reclasificó', m.folio, c.nombre + (v ? ' · ' + v.nombre : ''));
        return {};
      },
      cuerpoEstado: function (p) {
        var rol = sesion(p), x = buscar(estado().Cuerpo, p.id, 'el gasto'); x.estado = x.estado === 'Por cobrar' ? 'Recibido' : 'Por cobrar'; libro.guardar('Cuerpo', x);
        anotar(rol, 'Marcó «' + x.estado + '»', x.id, x.detalle + ' ' + Nucleo.pesos(x.monto)); return {estado: x.estado};
      },
      /** Guarda un documento reconocido por Detectar. Volver a subirlo solo agrega lo nuevo. */
      cargarDoc: function (p) {
        var rol = sesion(p), e = estado(), d = p.doc || {}, f = CARGAS[d.clase];
        if (!f || !Object.prototype.hasOwnProperty.call(CARGAS, d.clase)) fallar('Documento desconocido.');
        if (!/^[0-9a-f-]{36}$/i.test(String(p.lote || ''))) fallar('Vuelve a elegir los archivos.');
        if ((d.filas || d.personas || []).length > 3000) fallar('El archivo trae demasiadas filas.');
        var r = f(e, d, rol, p.lote), c = {id: p.lote, fecha: env.ahora(), quien: rol, archivo: texto(d.archivo, 120), clase: d.sub || d.clase, periodo: texto(d.periodo || d.origen || '', 40), numero: Number(d.numero) || '', resumen: texto(d.titulo, 120) + ': ' + r.resumen};
        if (!e.Cargas.some(function (x) { return x.id === p.lote; })) libro.agregar('Cargas', c);
        anotar(rol, 'Cargó', p.lote, c.resumen);
        return r;
      },
      deshacerCarga: function (p) {
        var rol = sesion(p), e = estado(), l = e.Movimientos.filter(function (m) { return m.lote && m.lote === p.lote && m.estado === 'Aprobado'; });
        if (!l.length) fallar('Esta carga ya no tiene movimientos vigentes.');
        l.forEach(function (m) { m.estado = 'Anulado'; m.nota = 'Carga de Excel deshecha por ' + rol + ' el ' + env.ahora(); });
        libro.guardarVarios('Movimientos', l); anotar(rol, 'Deshizo carga', p.lote, Nucleo.plural(l.length, 'movimiento', 'movimientos'));
        return {anulados: l.length};
      },

      /** Guarda códigos personales generados en el navegador. El historial dice a cuántos, nunca cuál. */
      codigos: function (p) {
        var rol = sesion(p), e = estado(), l = Array.isArray(p.lista) ? p.lista : [], usados = {}, cambian = [];
        e.Voluntarios.forEach(function (v) { if (v.codigo && !l.some(function (x) { return x.id === v.id; })) usados[v.codigo] = 1; });
        l.forEach(function (x) {
          var v = buscar(e.Voluntarios, x.id, 'la persona'), c = String(x.codigo || '');
          if (!/^[0-9A-HJKMNP-TV-Z]{12}$/.test(c) || usados[c]) fallar('Vuelve a crear los códigos.');
          usados[c] = 1; v.codigo = c; cambian.push(v);
        });
        if (!cambian.length) fallar('No hay códigos nuevos que guardar.');
        libro.guardarVarios('Voluntarios', cambian); anotar(rol, 'Creó códigos', '', cambian.length === 1 ? cambian[0].nombre : Nucleo.plural(cambian.length, 'persona', 'personas'));
        return {creados: cambian.length};
      },

      recordar: function (p) {
        var rol = sesion(p), e = estado(), v = buscar(e.Voluntarios, p.voluntario, 'el voluntario'), t = Nucleo.deudasDe(v, e, env.hoy()).total;
        if (!v.correo) fallar(v.nombre + ' no tiene correo registrado. Copia el mensaje y envíalo por WhatsApp.');
        if (!t) fallar(v.nombre + ' no tiene deudas.');
        env.correo({para: v.correo, asunto: 'Pagos pendientes con Tesorería', texto: Nucleo.recordatorio(v, e, env.hoy())});
        anotar(rol, 'Envió recordatorio', v.id, v.nombre);
        return {};
      }
    };

    function mesOk(x) { return /^20\d{2}-(0[1-9]|1[0-2])$/.test(String(x)); }
    function entero(v) { v = Math.round(Number(v)); return v >= 0 && v < 1e9 ? v : fallar('Hay un monto que no se puede leer.'); }
    function actividadDe(e, nombre, anio) {
      nombre = texto(nombre, 80); if (!nombre) return '';
      var a = e.Actividades.filter(function (x) { return Nucleo.norma(x.nombre) === Nucleo.norma(nombre); })[0];
      if (!a) { a = {id: env.uuid().slice(0, 13), nombre: nombre, anio: /^20\d\d$/.test(String(anio)) ? String(anio) : (/20\d\d/.exec(nombre) || [env.hoy().slice(0, 4)])[0], activo: 'Sí', ingresos: '', egresos: '', nota: ''}; libro.agregar('Actividades', a); e.Actividades.push(a); }
      return a.id;
    }
    function nuevaPersona(nombre) { var v = {}; Nucleo.TABLAS.Voluntarios.forEach(function (k) { v[k] = ''; }); v.id = env.uuid().slice(0, 13); v.nombre = texto(nombre, 140); v.activo = 'Sí'; return v; }

    var CARGAS = {
      cuotas: function (e, d, rol) {
        var nuevas = [], cambiadas = [], aus = (d.ausentes && d.ausentes.nombres || []).map(Nucleo.norma);
        (d.personas || []).forEach(function (p) {
          var v = Nucleo.buscarPersona(e.Voluntarios, p.nombre).v, es = !v;
          if (es) { v = nuevaPersona(p.nombre); nuevas.push(v); } else cambiadas.push(v);
          // La lista oficial manda en cuotas; correo, teléfono y nombre editados aquí se conservan.
          v.cargo = texto(p.cargo, 60) || v.cargo; v.desde = mesOk(p.desde) ? p.desde : ''; v.hasta = mesOk(p.hasta) ? p.hasta : ''; v.cuota = p.cuota === '' || p.cuota == null ? '' : entero(p.cuota);
          v.pagadas = (p.pagadas || []).filter(mesOk).join(','); v.parciales = (p.parciales || []).filter(function (x) { return mesOk(x[0]); }).map(function (x) { return x[0] + ':' + entero(x[1]); }).join(',');
          if (aus.indexOf(Nucleo.norma(p.nombre)) >= 0) v.activo = 'No';
        });
        libro.agregarVarios('Voluntarios', nuevas); if (cambiadas.length) libro.guardarVarios('Voluntarios', cambiadas);
        if (d.cuota) { var c = e.Config.filter(function (x) { return x.clave === 'cuotaMensual'; })[0]; if (c) { c.valor = String(entero(d.cuota)); libro.guardar('Config', c); } else libro.agregar('Config', {clave: 'cuotaMensual', valor: String(entero(d.cuota)), descripcion: ''}); }
        return {resumen: Nucleo.plural(nuevas.length, 'persona nueva', 'personas nuevas') + ' y ' + cambiadas.length + ' actualizadas', saltadas: []};
      },
      cobros: function (e, d) {
        var act = actividadDe(e, d.actividad, d.anio), c = buscar(e.Conceptos, d.concepto, 'el concepto'), origen = texto(d.origen, 60), corte = Nucleo.fechaValida(String(d.corte)) ? d.corte : '', salt = [], personas = [], nuevos = [], camb = {}, sueltos = [], filas = (d.filas || []).slice();
        if (d.cobrarResto && d.valor) (d.sinPago || []).forEach(function (n) { filas.push({nombre: n, monto: d.valor, abonado: 0, detalle: ''}); });
        // Una lista de personas completa registra también a quienes todavía no estaban.
        (d.lista || []).concat(d.sinPago || []).forEach(function (n) { if (texto(n).split(' ').length > 2 && !Nucleo.buscarPersona(e.Voluntarios, n).v && !Nucleo.buscarPersona(e.Voluntarios, n).opciones.length) { var v = nuevaPersona(n); personas.push(v); e.Voluntarios.push(v); } });
        filas.forEach(function (f) {
          var b = Nucleo.buscarPersona(e.Voluntarios, f.nombre), v = b.v;
          if (!v && !b.opciones.length && texto(f.nombre).split(' ').length > 2) { v = nuevaPersona(f.nombre); personas.push(v); e.Voluntarios.push(v); }
          if (!v) { salt.push({texto: f.nombre, motivo: b.opciones.length ? 'puede ser ' + b.opciones.map(function (x) { return x.nombre; }).join(' o ') : 'no está en la lista de personas'}); return; }
          var k = e.Cobros.filter(function (x) { return x.origen === origen && x.voluntario === v.id && x.estado !== 'Anulado'; })[0], es = !k;
          if (es) { k = {id: env.uuid().slice(0, 13), voluntario: v.id, creado: env.ahora(), estado: 'Vigente', origen: origen}; nuevos.push(k); e.Cobros.push(k); } else if (nuevos.indexOf(k) < 0) camb[k.id] = k;
          k.concepto = c.id; k.actividad = act; k.detalle = texto(f.detalle, 140); k.monto = entero(f.monto); k.abonado = Math.min(entero(f.abonado), k.monto); k.corte = corte;
          // Los pagos anteriores a la fecha de la lista ya vienen sumados en ella.
          e.Movimientos.forEach(function (m) { if (m.cobro === k.id && corte && m.fecha <= corte && m.estado === 'Aprobado') { m.cobro = ''; sueltos.push(m); } });
        });
        libro.agregarVarios('Voluntarios', personas); libro.agregarVarios('Cobros', nuevos);
        camb = Object.keys(camb).map(function (i) { return camb[i]; }); if (camb.length) libro.guardarVarios('Cobros', camb); if (sueltos.length) libro.guardarVarios('Movimientos', sueltos);
        return {resumen: nuevos.length + ' registros nuevos y ' + camb.length + ' actualizados' + (personas.length ? ', ' + Nucleo.plural(personas.length, 'persona nueva', 'personas nuevas') : ''), saltadas: salt, personas: personas.map(function (v) { return v.nombre; })};
      },
      actividad: function (e, d) {
        var id = actividadDe(e, d.actividad, d.anio), a = e.Actividades.filter(function (x) { return x.id === id; })[0]; a.ingresos = entero(d.ingresos); a.egresos = entero(d.egresos); a.nota = texto(d.nota, 300); libro.guardar('Actividades', a);
        return {resumen: 'resumen guardado', saltadas: []};
      },
      movs: function (e, d, rol, lote) {
        var nuevos = [], ya = 0, salt = [], no = 0,
          // Lo que se anuló uno por uno no vuelve al subir la misma planilla; una carga deshecha completa sí se puede repetir.
          vivos = e.Movimientos.filter(function (m) { return m.estado === 'Aprobado'; }).concat(e.Movimientos.filter(function (m) { return m.estado === 'Anulado' && m.lote && /^Anulado por/.test(m.nota); })), usados = {}, origen = texto(d.archivo, 80), hoy = env.hoy(), folios = {};
        var pre = function (m) { return {Ingreso: 'ING', Egreso: 'EGR'}[m.tipo] + '-' + m.fecha.slice(0, 4) + '-'; };
        e.Movimientos.forEach(function (x) { var q = /^(\w{3}-\d{4}-)(\d+)$/.exec(x.folio); if (q) folios[q[1]] = Math.max(folios[q[1]] || 0, Number(q[2])); });
        (d.filas || []).slice().sort(function (a, b) { return a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : a.n - b.n; }).forEach(function (f) {
          var m = vacio();
          try {
            if (f.tipo !== 'Ingreso' && f.tipo !== 'Egreso') fallar('no indica si es ingreso o egreso');
            m.tipo = f.tipo; m.fecha = String(f.fecha); if (!Nucleo.fechaValida(m.fecha) || m.fecha < '2015-01-01') fallar('fecha no válida'); if (m.fecha.slice(0, 7) > hoy.slice(0, 7)) fallar('mes futuro');
            m.monto = monto(f.monto); m.detalle = texto(f.detalle, 300); m.persona = texto(f.persona, 140); m.autoriza = texto(f.autoriza, 60); m.nota = texto(f.nota, 200);
            var c = buscar(e.Conceptos, f.concepto, 'el concepto'); if (c.tipo !== m.tipo) fallar('el concepto no corresponde al tipo'); m.concepto = c.id;
            var v = null;
            if (m.tipo === 'Ingreso' && f.nombre) {
              v = Nucleo.buscarPersona(e.Voluntarios, f.nombre).v;
              // «Vol. Nora» no basta por sí solo; con quien rinde («Nora Silva») sí.
              if (!v) { var q = Nucleo.buscarPersona(e.Voluntarios, m.persona).v; if (q && Nucleo.norma(q.nombre).indexOf(Nucleo.norma(f.nombre).split(' ')[0]) >= 0) v = q; }
            }
            if (v) m.voluntario = v.id;
            // Ya cargado: misma planilla subida antes, o el mismo movimiento registrado a mano ese mes.
            var igual = vivos.filter(function (x) { return !usados[x.id] && x.tipo === m.tipo && x.monto === m.monto && x.fecha.slice(0, 7) === m.fecha.slice(0, 7) && (x.lote ? x.fecha === m.fecha && x.detalle === m.detalle : x.fecha === m.fecha || (m.voluntario && x.voluntario === m.voluntario)); })[0];
            if (igual) { usados[igual.id] = 1; if (igual.estado === 'Anulado') no++; else ya++; return; }
            if (v && c.id === Nucleo.CUOTAS) m.meses = (f.meses || []).filter(mesOk).join(',');
            m.actividad = actividadDe(e, f.actividad, m.fecha.slice(0, 4));
            if (v && c.id !== Nucleo.CUOTAS) { var k = Nucleo.deudasDe(v, e, hoy).cobros.filter(function (y) { var q = e.Cobros.filter(function (z) { return z.id === y.id; })[0]; return y.concepto === c.id && y.actividad === m.actividad && y.saldo >= m.monto && m.fecha > (q.corte || '0'); })[0]; if (k) m.cobro = k.id; }
            m.caja = 'Banco'; m.medio = 'Según planilla'; m.lote = lote; m.periodo = texto(d.periodo, 10); m.solicitud = lote + ':' + f.n; m.estado = 'Aprobado'; m.creadoPor = rol + ' · ' + origen; m.resuelto = env.ahora(); m.resueltoPor = rol;
            var pf = pre(m); folios[pf] = (folios[pf] || 0) + 1; m.folio = pf + ('000' + folios[pf]).slice(-4);
            e.Movimientos.push(m); nuevos.push(m);
          } catch (x) { if (!x.visible) throw x; salt.push({texto: 'Fila ' + f.n + ', ' + texto(f.detalle, 60), motivo: x.message}); }
        });
        libro.agregarVarios('Movimientos', nuevos);
        return {resumen: Nucleo.plural(nuevos.length, 'movimiento nuevo', 'movimientos nuevos') + (ya ? ', ' + ya + ' ya estaban' : '') + (no ? ', ' + Nucleo.plural(no, 'anulado', 'anulados') + ' que no se repone' + (no > 1 ? 'n' : '') : ''), cargados: nuevos.length, ya: ya, saltadas: salt};
      },
      apertura: function (e, d, rol, lote) {
        if (!mesOk(d.mes)) fallar('No se entiende el mes del saldo.');
        var cp = d.compania && e.Config.filter(function (x) { return x.clave === 'compania'; })[0]; if (cp && cp.valor === Nucleo.CONFIG_INICIAL[0][1]) { cp.valor = texto(d.compania, 100); libro.guardar('Config', cp); }
        if (e.Movimientos.some(function (m) { return m.tipo === 'Saldo inicial' && m.estado === 'Aprobado'; })) return {resumen: 'ya había un saldo inicial y no se cambió', saltadas: []};
        // El saldo informado es a fin de mes: se descuenta lo ya cargado hasta esa fecha para obtener el punto de partida.
        var fin = Nucleo.sumarMes(d.mes, 1) + '-01', neto = Nucleo.total(Nucleo.cajas(e, fin)), l = Nucleo.aprobados(e).map(function (m) { return m.fecha; }).sort(), primero = l[0] && l[0] < fin ? l[0].slice(0, 7) + '-01' : fin, m = vacio(), v = entero(d.saldo) - neto;
        if (v <= 0) fallar('El saldo informado no alcanza para los movimientos cargados.');
        m.tipo = 'Saldo inicial'; m.fecha = primero; m.monto = v; m.caja = 'Banco'; m.medio = 'Según planilla'; m.detalle = 'Calculado para cuadrar con el saldo informado de ' + Nucleo.nombreMes(d.mes) + ': ' + Nucleo.pesos(d.saldo); m.lote = lote; m.solicitud = lote + ':0'; m.estado = 'Aprobado'; m.folio = 'INI-' + primero.slice(0, 4) + '-0001'; m.creadoPor = m.resueltoPor = rol; m.resuelto = env.ahora();
        libro.agregar('Movimientos', m);
        return {resumen: 'saldo de partida ' + Nucleo.pesos(v), saltadas: []};
      },
      cuerpo: function (e, d) {
        var nuevos = [], usados = {};
        (d.filas || []).forEach(function (f) {
          if (!Nucleo.fechaValida(String(f.fecha))) return; var mt = monto(f.monto), det = texto(f.detalle, 200);
          var y = e.Cuerpo.filter(function (x) { return !usados[x.id] && x.fecha === f.fecha && Number(x.monto) === mt && Nucleo.norma(x.detalle) === Nucleo.norma(det); })[0];
          if (y) { usados[y.id] = 1; if (f.estado === 'Recibido' && y.estado !== 'Recibido') { y.estado = 'Recibido'; libro.guardar('Cuerpo', y); } return; }
          nuevos.push({id: env.uuid().slice(0, 13), fecha: f.fecha, rinde: texto(f.rinde, 80), autoriza: texto(f.autoriza, 60), detalle: det, monto: mt, estado: f.estado === 'Recibido' ? 'Recibido' : 'Por cobrar'});
        });
        libro.agregarVarios('Cuerpo', nuevos);
        return {resumen: Nucleo.plural(nuevos.length, 'gasto nuevo', 'gastos nuevos'), saltadas: []};
      }
    };

    /** Emite el comprobante digital. Si Drive o el correo fallan, el movimiento igual queda guardado. */
    function emitir(e, m) {
      var r = {id: m.id, folio: m.folio, estado: m.estado}, v = e.Voluntarios.filter(function (x) { return x.id === m.voluntario; })[0];
      if (m.estado === 'Rechazado') {
        if (v && v.correo) try { env.correo({para: v.correo, asunto: 'Envío rechazado · ' + Nucleo.pesos(m.monto), texto: 'Tesorería rechazó tu envío de ' + Nucleo.pesos(m.monto) + ' del ' + Nucleo.fechaTexto(m.fecha) + '.\nMotivo: ' + m.nota}); r.correo = true; } catch (x) { r.correo = false; }
        return r;
      }
      if (m.tipo !== 'Ingreso' && m.tipo !== 'Egreso') return r;
      r.comprobante = Nucleo.comprobante(m, e);
      try {
        var pdf = env.comprobantePdf(r.comprobante, m);
        if (v && v.correo) { env.correo({para: v.correo, asunto: r.comprobante.titulo + ' ' + m.folio, texto: 'Hola, ' + v.nombre + '.\n\nTesorería validó tu ' + (m.tipo === 'Egreso' ? 'rendición' : 'pago') + ' de ' + Nucleo.pesos(m.monto) + '. Adjuntamos el comprobante.', adjunto: pdf}); r.correo = true; }
      } catch (x) { r.correo = false; }
      return r;
    }

    return {
      estado: estado,
      atender: function (p) {
        try {
          if (!p || !Object.prototype.hasOwnProperty.call(op, p.op)) fallar('Solicitud desconocida.');
          return {ok: true, datos: op[p.op](p)};
        } catch (x) {
          if (!x.visible && env.registrarError) env.registrarError(x);
          return {ok: false, error: x.visible ? x.message : 'No se pudo completar. Inténtalo de nuevo en unos segundos.', sesion: /sesión de administración/.test(x.message || '')};
        }
      }
    };
  }
  return {crear: crear};
})();

