/**
 * Carga de ingresos y egresos desde Excel (.xlsx) o CSV.
 * leer() abre el archivo en el navegador; interpretar() propone columnas, conceptos y problemas. Nada se guarda aquí.
 */
var Importar = (function () {
  'use strict';
  function norma(s) { return String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
  function dos(n) { return ('0' + n).slice(-2); }

  // ---------- Lectura del archivo ----------
  async function inflar(b) { return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()); }
  async function abrirZip(u) {
    var v = new DataView(u.buffer, u.byteOffset, u.byteLength), i = u.length - 22, r = {}, total = 0;
    while (i >= 0 && v.getUint32(i, true) !== 0x06054b50) i--;
    if (i < 0) throw new Error('El archivo está dañado o no es un Excel .xlsx.');
    var n = v.getUint16(i + 10, true), p = v.getUint32(i + 16, true);
    for (var k = 0; k < n; k++) {
      var met = v.getUint16(p + 10, true), tam = v.getUint32(p + 20, true), real = v.getUint32(p + 24, true), ln = v.getUint16(p + 28, true), lx = v.getUint16(p + 30, true), lc = v.getUint16(p + 32, true), pos = v.getUint32(p + 42, true), nombre = new TextDecoder().decode(u.subarray(p + 46, p + 46 + ln));
      p += 46 + ln + lx + lc;
      if (!/^xl\/(workbook\.xml|styles\.xml|sharedStrings\.xml|_rels\/workbook\.xml\.rels|worksheets\/[^/]+\.xml)$/i.test(nombre)) continue;
      total += real; if (total > 80e6) throw new Error('El Excel es demasiado grande. Divídelo por año.');
      var ini = pos + 30 + v.getUint16(pos + 26, true) + v.getUint16(pos + 28, true), d = u.subarray(ini, ini + tam);
      r[nombre] = new TextDecoder().decode(met === 0 ? d : await inflar(d));
    }
    return r;
  }
  function fechaSerie(n, base1904) { var d = new Date(Math.round((n - 25569 + (base1904 ? 1462 : 0)) * 864e5)); return d.getUTCFullYear() + '-' + dos(d.getUTCMonth() + 1) + '-' + dos(d.getUTCDate()); }
  function columna(ref) { var n = 0; for (var i = 0; i < ref.length && /[A-Z]/.test(ref[i]); i++) n = n * 26 + ref.charCodeAt(i) - 64; return n - 1; }
  async function xlsx(u) {
    var z = await abrirZip(u), xml = function (s) { return new DOMParser().parseFromString(s || '<x/>', 'application/xml'); }, T = function (n, t) { return Array.from(n.getElementsByTagNameNS('*', t)); };
    if (!z['xl/workbook.xml']) throw new Error('No se pudo leer el Excel. Guárdalo de nuevo como .xlsx.');
    var textos = T(xml(z['xl/sharedStrings.xml']), 'si').map(function (s) { return T(s, 't').filter(function (t) { return t.parentNode.localName !== 'rPh'; }).map(function (t) { return t.textContent; }).join(''); });
    var est = xml(z['xl/styles.xml']), propios = {}, libro = xml(z['xl/workbook.xml']), rel = {};
    T(est, 'numFmt').forEach(function (f) { propios[f.getAttribute('numFmtId')] = f.getAttribute('formatCode'); });
    var xfs = est.getElementsByTagNameNS('*', 'cellXfs')[0], esFecha = xfs ? T(xfs, 'xf').map(function (x) { var i = Number(x.getAttribute('numFmtId')), c = (propios[i] || '').replace(/"[^"]*"|\\.|\[[^\]]*\]/g, ''); return (i >= 14 && i <= 17) || i === 22 || (i >= 27 && i <= 36) || /[dy]/i.test(c); }) : [];
    T(xml(z['xl/_rels/workbook.xml.rels']), 'Relationship').forEach(function (r) { rel[r.getAttribute('Id')] = r.getAttribute('Target').replace(/^\/?(xl\/)?/, 'xl/'); });
    var b1904 = /^(1|true)$/.test((libro.getElementsByTagNameNS('*', 'workbookPr')[0] || {getAttribute: function () { return ''; }}).getAttribute('date1904') || '');
    return T(libro, 'sheet').filter(function (s) { return !/hidden/i.test(s.getAttribute('state') || ''); }).map(function (s) {
      var id = s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') || s.getAttribute('r:id'), filas = [];
      T(xml(z[rel[id]]), 'row').forEach(function (f, k) {
        var i = Number(f.getAttribute('r')) - 1 || k, fila = [], sig = 0;
        T(f, 'c').forEach(function (c) {
          var j = c.getAttribute('r') ? columna(c.getAttribute('r')) : sig, t = c.getAttribute('t'), v = c.getElementsByTagNameNS('*', 'v')[0], x = v ? v.textContent : ''; sig = j + 1;
          if (t === 's') x = textos[Number(x)] || ''; else if (t === 'inlineStr') x = T(c, 't').map(function (q) { return q.textContent; }).join(''); else if (t === 'e') x = ''; else if (!t || t === 'n') { if (x !== '') { x = Number(x); if (esFecha[Number(c.getAttribute('s')) || 0] && x > 20000 && x < 80000) x = fechaSerie(x, b1904); } } else if (t === 'd') x = x.slice(0, 10);
          fila[j] = x;
        });
        for (var q = 0; q < fila.length; q++) if (fila[q] === undefined) fila[q] = '';
        filas[i] = fila;
      });
      for (var i = 0; i < filas.length; i++) filas[i] = filas[i] || [];
      return {nombre: s.getAttribute('name'), filas: filas};
    });
  }
  function csv(t) {
    t = t.replace(/^\ufeff/, ''); var pri = t.split('\n')[0], sep = [';', '\t', ','].sort(function (a, b) { return pri.split(b).length - pri.split(a).length; })[0], filas = [], f = [], c = '', q = false;
    for (var i = 0; i < t.length; i++) { var x = t[i]; if (q) { if (x === '"') { if (t[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += x; } else if (x === '"') q = true; else if (x === sep) { f.push(c); c = ''; } else if (x === '\n') { f.push(c.replace(/\r$/, '')); filas.push(f); f = []; c = ''; } else c += x; }
    if (c || f.length) { f.push(c); filas.push(f); }
    return filas;
  }
  async function leer(archivo) {
    var u = new Uint8Array(await archivo.arrayBuffer()), nombre = archivo.name;
    if (u.length > 15e6) throw new Error('El archivo supera los 15 MB.');
    if (u[0] === 0xD0 && u[1] === 0xCF) throw new Error('Es un Excel antiguo (.xls) o tiene contraseña. Ábrelo en Excel y guárdalo como «Libro de Excel (.xlsx)» sin contraseña.');
    if (u[0] === 80 && u[1] === 75) return {archivo: nombre, hojas: await xlsx(u)};
    if (!/\.(csv|txt)$/i.test(nombre)) throw new Error('Sube un archivo .xlsx o .csv.');
    var t; try { t = new TextDecoder('utf-8', {fatal: true}).decode(u); } catch (x) { t = new TextDecoder('windows-1252').decode(u); }
    return {archivo: nombre, hojas: [{nombre: nombre.replace(/\.\w+$/, ''), filas: csv(t)}]};
  }

  // ---------- Valores ----------
  function monto(v) {
    if (typeof v === 'number') return Math.round(v);
    var s = String(v || '').replace(/clp|\$|\s|\u00a0/gi, ''), neg = /^-|^\(.*\)$|-$/.test(s); s = s.replace(/[()\-]/g, '');
    if (!/^[\d.,]+$/.test(s)) return null;
    if (/^\d{1,3}([.,]\d{3})+$/.test(s)) s = s.replace(/[.,]/g, ''); else s = s.replace(/\.(?=\d{3}(\D|$))/g, '').replace(/,(?=\d{3}(\D|$))/g, '').replace(',', '.');
    var n = Math.round(Number(s)); return isNaN(n) ? null : neg ? -n : n;
  }
  function fecha(v) {
    var s = String(v == null ? '' : v).trim().toLowerCase(), m, r = '';
    if ((m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(s))) r = m[1] + '-' + dos(m[2]) + '-' + dos(m[3]);
    else if ((m = /^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4}|\d{2})\b/.exec(s))) r = (m[3].length === 2 ? '20' + m[3] : m[3]) + '-' + dos(m[2]) + '-' + dos(m[1]);
    else if ((m = /^(\d{1,2})[-/ ]+(?:de )?([a-záéíóú]{3,})\.?[-/ ]+(?:de |del )?(\d{4}|\d{2})\b/.exec(s))) { var i = mesDe(m[2]); if (i) r = (m[3].length === 2 ? '20' + m[3] : m[3]) + '-' + dos(i) + '-' + dos(m[1]); }
    return Nucleo.fechaValida(r) ? r : '';
  }
  function mesDe(t) { t = norma(t).slice(0, 3); if (t === 'set') t = 'sep'; for (var i = 0; i < 12; i++) if (Nucleo.MESES[i].slice(0, 3) === t) return i + 1; return 0; }
  /** «enero a marzo 2026», «nov, dic», «2026-01» → ['2026-01', …]. Sin año se usa el de la fecha del pago. */
  function meses(v, anio) {
    var s = String(v || '').toLowerCase(), l = [], m, re = /(\d{4})-(\d{2})(?:-\d{2})?/g;
    while ((m = re.exec(s))) l.push(m[1] + '-' + m[2]);
    if (l.length) return l;
    var partes = [], r2 = /\b(enero|ene|febrero|feb|marzo|mar|abril|abr|mayo|may|junio|jun|julio|jul|agosto|ago|septiembre|setiembre|sept|sep|set|octubre|oct|noviembre|nov|diciembre|dic)\b\.?(?:\s*(?:de|del|-|\/)?\s*(20\d{2}|\d{2}(?!\d)))?/g, ult = String(anio);
    while ((m = r2.exec(s))) partes.push({mes: mesDe(m[1]), anio: m[2] ? (m[2].length === 2 ? '20' + m[2] : m[2]) : '', fin: r2.lastIndex, ini: m.index});
    for (var i = partes.length - 1; i >= 0; i--) { if (partes[i].anio) ult = partes[i].anio; else partes[i].anio = ult; }
    partes.forEach(function (p, i) {
      var ym = p.anio + '-' + dos(p.mes), pre = partes[i - 1];
      if (pre && /^\s*(a|al|hasta|-|–)\s*$/.test(s.slice(pre.fin, p.ini))) { var de = pre.anio + '-' + dos(pre.mes); l = l.concat(Nucleo.rangoMeses(Nucleo.sumarMes(de, 1), ym)); } else l.push(ym);
    });
    return l.filter(function (x, i) { return l.indexOf(x) === i; });
  }

  // ---------- Interpretación ----------
  var COLUMNAS = {
    fecha: /^(fecha|dia|f )/, ingreso: /^(ingresos?|entradas?|abonos?|haber|monto ingreso|recibido|creditos?)$/, egreso: /^(egresos?|salidas?|gastos?|cargos?|debe|monto egreso|pagado|debitos?)$/,
    monto: /^(monto|valor|total|importe|precio total|cantidad pagada|suma|\$)|^monto/, tipo: /^(tipo|movimiento|ingreso egreso|clase)( |$)/, concepto: /^(concepto|item|categoria|motivo|cuenta|partida)/,
    detalle: /^(detalle|descripcion|glosa|observacion|comentario|nota)/, persona: /^(persona|nombre|voluntario|bombero|proveedor|socio|quien|pagador|responsable|recibido de|pagado a|cliente)/,
    documento: /^(n (de )?(boleta|documento|doc|factura|comprobante)|no? (boleta|documento)|num|numero|boleta|documento|factura|folio|comprobante|recibo)/, caja: /^(caja|medio|forma|modo|metodo|via)/, actividad: /^(actividad|evento|beneficio|proyecto)/, meses: /^(mes|meses|cuotas? pagadas?|periodo)( |$)/
  };
  var CLAVES = {
    Ingreso: [[/cuota/, 'cuotas'], [/puerta|entrada/, 'entradas'], [/cerveza|barra|bebida|bar |trago|quiosco/, 'barra'], [/talonario|rifa|numero|bono/, 'bonos'], [/bingo|carton/, 'bingo'], [/cena|adhesion/, 'cenas'], [/donacion|aporte|colaboracion|alcancia/, 'campanas']],
    Egreso: [[/imprenta|impresion|talonario|carton/, 'imprenta'], [/premio/, 'premios'], [/cerveza|bebida|trago|licor|hielo/, 'bebidas'], [/carne|comida|aliment|pan |supermercado|verdura|pollo|colacion|cena/, 'alimentacion'], [/aseo|limpieza|cloro/, 'supermercado'], [/arriendo|servicio|amplific|musica|luz|agua|gas |internet/, 'servicios'], [/material|equipo|herramienta|guante|manguera|repuesto/, 'material-menor']]
  };
  function cabecera(filas) {
    var mejor = {puntos: 0, fila: 0, mapa: {}};
    for (var i = 0; i < Math.min(filas.length, 30); i++) {
      var mapa = {}, usados = {};
      Object.keys(COLUMNAS).forEach(function (k) { for (var j = 0; j < (filas[i] || []).length; j++) { var c = filas[i][j]; if (typeof c === 'string' && c.length < 45 && !usados[j] && COLUMNAS[k].test(norma(c) || c)) { mapa[k] = j; usados[j] = 1; break; } } });
      var p = Object.keys(mapa).length + (mapa.fecha !== undefined ? 1 : 0) + (mapa.monto !== undefined || mapa.ingreso !== undefined || mapa.egreso !== undefined ? 2 : 0);
      if (p > mejor.puntos) mejor = {puntos: p, fila: i, mapa: mapa};
    }
    return {fila: mejor.fila, mapa: mejor.mapa, segura: mejor.mapa.fecha !== undefined && (mejor.mapa.monto !== undefined || mejor.mapa.ingreso !== undefined || mejor.mapa.egreso !== undefined)};
  }
  function tipoDe(t) { t = norma(t); return /egreso|gasto|salida|compra|cargo/.test(t) ? (/ingreso/.test(t) ? '' : 'Egreso') : /ingreso|entrada|abono|recaud/.test(t) ? 'Ingreso' : ''; }
  function preparar(libro) {
    return {archivo: libro.archivo, hojas: libro.hojas.filter(function (h) { return h.filas.some(function (f) { return f.some(function (c) { return c !== ''; }); }); }).map(function (h) {
      var c = cabecera(h.filas); return {nombre: h.nombre, filas: h.filas, cab: c.fila, mapa: c.mapa, segura: c.segura, tipo: tipoDe(h.nombre) || (c.mapa.ingreso === undefined && c.mapa.egreso === undefined && c.mapa.tipo === undefined ? tipoDe(libro.archivo) : ''), usar: c.segura};
    }), caja: 'Banco', actividad: '', conceptos: {}, excluir: {}};
  }
  function parecido(lista, texto) {
    var t = norma(texto); if (!t) return null;
    return lista.filter(function (x) { return norma(x.nombre) === t; })[0] || lista.filter(function (x) { return (' ' + t + ' ').indexOf(' ' + norma(x.nombre) + ' ') >= 0; })[0] || null;
  }
  function persona(lista, texto) {
    var p = norma(texto).split(' ').filter(Boolean); if (p.length < 2) return null;
    var clave = p.slice().sort().join(' '), igual = lista.filter(function (v) { return norma(v.nombre).split(' ').sort().join(' ') === clave; });
    if (igual.length === 1) return igual[0];
    var l = lista.filter(function (v) { var n = norma(v.nombre).split(' '); return p.every(function (x) { return n.indexOf(x) >= 0; }) || n.every(function (x) { return p.indexOf(x) >= 0; }); });
    return l.length === 1 ? l[0] : null; // Si hay dos personas posibles, no se adivina.
  }

  /** Convierte las hojas en movimientos propuestos, con sus problemas y avisos. */
  function interpretar(prep, estado, hoy) {
    var filas = [], textos = {}, n = 0, ocupados = {}, abonado = {}, vivos = estado.Movimientos.filter(function (m) { return m.estado !== 'Rechazado' && m.estado !== 'Anulado'; }), existentes = {};
    vivos.forEach(function (m) { var k = [m.tipo, m.fecha, m.monto].join('|'); (existentes[k] = existentes[k] || []).push(m); });
    var cfg = Nucleo.config(estado), conceptos = estado.Conceptos.filter(function (c) { return Nucleo.esSi(c.activo); });
    prep.hojas.forEach(function (h, ih) {
      if (!h.usar) return;
      for (var i = h.cab + 1; i < h.filas.length; i++) {
        var f = h.filas[i] || [], g = function (k) { var j = h.mapa[k]; return j === undefined || j === '' || f[j] === undefined ? '' : f[j]; };
        if (!f.some(function (c) { return c !== ''; })) continue;
        var ing = monto(g('ingreso')), egr = monto(g('egreso')), un = monto(g('monto')), fe = fecha(g('fecha'));
        if (!fe && f.some(function (c) { return /^(sub ?)?total|^saldo|^suma/.test(norma(c)); })) continue; // Fila de totales.
        var dobles = Boolean(ing && egr), pares = ing || egr ? [[ing ? 'Ingreso' : 'Egreso', ing || egr]] : [[tipoDe(g('tipo')) || h.tipo || (un < 0 ? 'Egreso' : ''), un]];
        if (dobles) pares = [['Ingreso', ing], ['Egreso', egr]];
        pares.forEach(function (par) {
          var tipo = par[0], r = {n: ++n, clave: ih + ':' + i + ':' + tipo, hoja: h.nombre, fila: i + 1, tipo: tipo, fecha: fe, monto: Math.abs(par[1] || 0), detalle: String(g('detalle')).trim(), persona: String(g('persona')).trim(), documento: String(g('documento')).trim(), concepto: '', actividad: '', caja: '', voluntario: '', meses: [], problema: '', avisos: []};
          var tx = String(g('concepto')).trim(), todo = [tx, r.detalle, g('actividad')].join(' '), prop = conceptos.filter(function (c) { return c.tipo === tipo; });
          if (!fe) r.problema = g('fecha') === '' ? 'Falta la fecha' : 'No se entiende la fecha «' + g('fecha') + '»'; else if (fe > hoy) r.problema = 'La fecha está en el futuro'; else if (fe < '2015-01-01') r.problema = 'La fecha es muy antigua'; else if (!r.monto) r.problema = 'Falta el monto'; else if (!tipo) r.problema = 'No indica si es ingreso o egreso';
          // Concepto: nombre igual, palabra clave o, si viene escrito y no se reconoce, uno nuevo.
          if (tipo) {
            var c = parecido(prop, tx), k = tipo + '|' + norma(tx), pista = (CLAVES[tipo].filter(function (q) { return q[0].test(norma(tx || r.detalle) + ' '); })[0] || [])[1];
            var auto = c ? c.id : pista && prop.some(function (q) { return q.id === pista; }) ? pista : tx && tx.length <= 45 ? '+' : tipo === 'Ingreso' ? 'otros-ingresos' : 'otros-egresos';
            if (tx) { textos[k] = textos[k] || {clave: k, tipo: tipo, texto: tx, auto: auto, n: 0}; textos[k].n++; r.concepto = prep.conceptos[k] || auto; if (r.concepto === '+') r.nuevo = textos[k].texto; else if (norma(Nucleo.nombreDe(estado.Conceptos, r.concepto)) !== norma(tx) && norma(r.detalle).indexOf(norma(tx)) < 0) r.detalle = [tx, r.detalle].filter(Boolean).join(' · '); }
            else r.concepto = auto;
          }
          var a = parecido(estado.Actividades, g('actividad')) || estado.Actividades.filter(function (x) { return norma(todo).indexOf(norma(x.nombre)) >= 0 || norma(todo).replace(/ de | del /g, ' ').indexOf(norma(x.nombre)) >= 0; })[0]; r.actividad = a ? a.id : prep.actividad;
          var me = norma(g('caja')); r.caja = /protesorer/.test(me) ? 'Efectivo protesorero' : /efectivo|cash/.test(me) ? (prep.caja === 'Banco' ? 'Efectivo tesorero' : prep.caja) : /transf|banco|deposito|cuenta|debito|tarjeta/.test(me) ? 'Banco' : prep.caja;
          var v = persona(Nucleo.activos(estado), r.persona); if (v) { r.voluntario = v.id; r.persona = v.nombre; }
          if (!r.problema && r.concepto === Nucleo.CUOTAS) {
            if (!v) r.avisos.push(r.persona ? 'No encontré a «' + r.persona + '» en la lista de voluntarios: no descuenta su deuda' : 'No dice quién pagó: no descuenta deuda');
            else {
              var q = Nucleo.cuotasDe(v, estado, hoy), oc = ocupados[v.id] = ocupados[v.id] || {}, libre = function (x) { return x >= v.desde && q.mes[x] !== 'pagado' && q.mes[x] !== 'proceso' && !oc[x]; }, ms = meses(g('meses') || (/cuota/.test(norma(tx)) ? tx + ' ' + g('detalle') : g('detalle')), fe.slice(0, 4)), cuantos = q.valor > 0 && r.monto % q.valor === 0 ? r.monto / q.valor : 0;
              if (ms.length) { if (ms.every(libre) && ms.length === cuantos) r.meses = ms; else r.avisos.push(ms.length !== cuantos ? 'El monto no calza con ' + Nucleo.plural(ms.length, 'cuota', 'cuotas') + ' de ' + Nucleo.pesos(q.valor) + ': no descuenta deuda' : 'Esos meses ya están pagados o son anteriores al inicio de su cuota: no descuenta deuda'); }
              else if (cuantos) { var x = v.desde, tope = Nucleo.sumarMes(hoy.slice(0, 7), 12); while (r.meses.length < cuantos && x <= tope) { if (libre(x)) r.meses.push(x); x = Nucleo.sumarMes(x, 1); } if (r.meses.length === cuantos) r.avisos.push('Sin mes indicado: se aplica a los más antiguos'); else r.meses = []; }
              else r.avisos.push('El monto no es múltiplo de la cuota de ' + Nucleo.pesos(q.valor) + ': no descuenta deuda');
              r.meses.forEach(function (x) { oc[x] = 1; });
            }
          }
          // Un pago de cena o talonario descuenta el cobro asignado a esa persona, si existe y alcanza.
          if (!r.problema && v && tipo === 'Ingreso' && r.concepto !== Nucleo.CUOTAS) {
            var k = Nucleo.deudasDe(v, estado, hoy).cobros.filter(function (y) { return y.concepto === r.concepto && (!r.actividad || y.actividad === r.actividad) && y.saldo - (abonado[y.id] || 0) >= r.monto; })[0];
            if (k) { r.cobro = k.id; r.actividad = k.actividad; abonado[k.id] = (abonado[k.id] || 0) + r.monto; }
          }
          if (!r.problema) {
            var igual = (existentes[[tipo, fe, r.monto].join('|')] || []).filter(function (m) { return r.documento || m.documento ? norma(m.documento).replace(/^0+/, '') === norma(r.documento).replace(/^0+/, '') : (!r.voluntario && !m.voluntario) || m.voluntario === r.voluntario; })[0];
            if (igual) r.repetida = igual.folio || 'un envío por aprobar';
          }
          r.incluir = !r.problema && (prep.excluir[r.clave] === undefined ? !r.repetida : !prep.excluir[r.clave]);
          filas.push(r);
        });
      }
    });
    return {filas: filas, textos: Object.keys(textos).map(function (k) { return textos[k]; }).sort(function (a, b) { return b.n - a.n; }), cuota: cfg.cuotaMensual};
  }

  function plantilla() {
    function h(l) { return l.map(function (v) { return {v: v, s: 'cabecera'}; }); }
    function hoja(n, filas, col) { return {nombre: n, filas: [[{v: n, s: 'titulo'}], [{v: 'Borra las filas de ejemplo. Solo la fecha y el monto son obligatorios.', s: 'nota'}], [], h(col)].concat(filas), anchos: [13, 24, 18, 30, 30, 16, 14, 24], fijar: 4, horizontal: true}; }
    var d = function (v) { return {v: v, s: 'dinero'}; }, f = function (v) { return {v: v, s: 'fecha'}; };
    return [hoja('Ingresos', [[f('2026-01-10'), 'Cuotas sociales', '', 'Nombre Apellido', '', d(5000), 'Banco', 'enero 2026'], [f('2026-12-05'), 'Venta de barra', 'Cena 2026', '', 'Venta de cerveza', d(120000), 'Efectivo', '']], ['Fecha', 'Concepto', 'Actividad', 'Persona', 'Detalle', 'Monto', 'Caja', 'Meses de cuota']),
      hoja('Egresos', [[f('2026-12-03'), 'Alimentación', 'Cena 2026', 'Supermercado', 'Carne y ensaladas', d(85990), 'Banco', '0012345']], ['Fecha', 'Concepto', 'Actividad', 'Proveedor', 'Detalle', 'Monto', 'Caja', 'N.º de boleta'])];
  }
  return {norma: norma, persona: persona, mesDe: mesDe, leer: leer, preparar: preparar, interpretar: interpretar, plantilla: plantilla, monto: monto, fecha: fecha, meses: meses, csv: csv, COLUMNAS: Object.keys(COLUMNAS), cabecera: cabecera};
})();
if (typeof module !== 'undefined') { var Nucleo = require('./nucleo.js'); module.exports = Importar; }
