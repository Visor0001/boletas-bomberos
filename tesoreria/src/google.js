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
