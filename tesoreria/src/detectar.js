/**
 * Reconoce los archivos que usa la compañía sin que haya que decir qué es cada uno:
 * caja mensual, estados financieros, cuotas sociales, bonos en PDF, listas de pago (cena, polerón),
 * resumen de actividad (bingo) y gastos por cobrar al Cuerpo. Aquí solo se lee; guarda Servicio.cargarDoc.
 */
if (typeof module !== "undefined") { var Nucleo = require("./nucleo.js"), Importar = require("./importar.js"); }
var Detectar = (function () {
  'use strict';
  var N = Nucleo, norma = N.norma;
  function dos(n) { return ('0' + n).slice(-2); }
  function txt(v) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim(); }
  function esFecha(v) { return /^\d{4}-\d{2}-\d{2}$/.test(v); }
  function finDeMes(ym) { return ym + '-' + dos(new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)).getUTCDate()); }
  function suma(l, f) { return l.reduce(function (a, x) { return a + (f ? f(x) : x); }, 0); }
  function moda(l) { var c = {}, m = null; l.forEach(function (x) { c[x] = (c[x] || 0) + 1; if (m === null || c[x] > c[m]) m = x; }); return m; }

  // ---------- Clasificación por el texto del detalle ----------
  var E = [[/comision(es)? (transf|mant)|mantencion (plan |de )?(cta|cuenta)/, 'comisiones'], [/\bdev(olucion)?\b.*\b(cby|cuerpo)\b|prestamo.*(cuerpo|cby)|^guardia \d/, 'prestamos-cby'], [/microondas|lavadora|cobertor|premio/, 'premios'],
    [/talonario|entradas|cartones|timbre/, 'imprenta'], [/combustible|petroleo|bencina|kerosene|tramite|reunion peaje|traslado|estacionamiento|(entrega|retiro) dinero/, 'combustible'], [/\bgas\b/, 'gas'],
    [/paseo|obsequio|romeria|cena aniversario|navid|(arreglo|ramo) floral|flores|cumplean|bombones|vasos|coctel|placa|romeria|regalo|marcos diploma|dulces|tazones|carro nav|camaraderia|aniversario|comision (brisca|asado)|dia del nino|asado|8m|pascua|\bdj\b/, 'celebraciones'],
    [/\baseo|limpieza|cloro|\bcera|detergente|bolsa|papeleria|despensa|desechable/, 'supermercado'], [/\baguas?\b|bebida|bebestible|cachantun|cerveza|hidratacion/, 'bebidas'], [/alimentacion|colacion|colcacion|comida|almuerzo|cena|galleta|cafe|comestible|compartir|insumos almuerzo|\bcarne|longaniza|\bpan\b|queso|tomate|torta|viand?esa|vianesa|desayuno|^compras$/, 'alimentacion'],
    [/\b(bx|b|r|s|j|k|h) ?\d\b|vulcaniz|neumatico|cubicacion|eyector|bocina/, 'material-mayor'], [/manguera|motosierra|guante|extintor|grifo|storz|pilas|\be ?r ?a\b|plataforma de rescate|ventilador|cunas|atomizador|aceite hidraulico|velcro|electrodo|motobomba|cascos|rotulado/, 'material-menor'], [/polero|polera|traje|uniforme/, 'vestuario'],
    [/diploma|oficina|libreria|opalina|sobres|multifuncional|encomienda|envio|publicidad|copia llave/, 'oficina'], [/cuartel|cerradura|techumbre|vidrio|aire acondicionado|ferreteria|lavaplatos|flexible|teflon|cortina|electric|mueble|caja fuerte|candado|mochila tesoreria|broca|tornillo|maquinas|casillero|tubos? led|porton|refrigerador|living|bodega|\bac\b/, 'cuartel'],
    [/guardia/, 'guardias'], [/arriendo/, 'servicios']];
  var I = [[/cuotas? social|\bc s vol/, 'cuotas'], [/devolucion.*(cby|cuerpo|guardia preventiva)|aporte cby/, 'devolucion-cby'], [/reintegr/, 'otros-ingresos'], [/cerveza|bebida/, 'barra'], [/bonos? de cooper|talonario/, 'bonos'], [/\bcena/, 'cenas'], [/bingo/, 'bingo'], [/essbio/, 'essbio'], [/pe[aj]+e\b/, 'peaje'], [/soap/, 'soap'], [/banos? public/, 'banos'],
    [/poleron/, 'poleron'], [/\bepp\b|mochila|botas|guante|polera|jockey|souvenir/, 'epp'], [/alcancia|tarro|campana|aporte|donacion/, 'campanas']];
  function clasificar(tipo, detalle) { var t = norma(detalle), h = (tipo === 'Egreso' ? E : I).filter(function (r) { return r[0].test(t); })[0]; return h ? h[1] : tipo === 'Egreso' ? 'otros-egresos' : 'otros-ingresos'; }
  /** Actividad a la que pertenece un movimiento, para ver el resultado de cada una. */
  function actividad(detalle, anio) {
    // «Reunión (Peaje)» es un gasto de viaje, no la campaña del peaje.
    var t = norma(detalle).replace(/^reunion peaje$/, ''), y = (/(20\d\d)/.exec(t) || [])[1] || anio;
    return /bingo/.test(t) ? 'Bingo ' + y : /cena aniversario/.test(t) ? 'Cena aniversario ' + y : /bonos? de cooper|talonario/.test(t) ? 'Bono de Cooperación ' + y : /polero/.test(t) ? 'Polerón ' + y : /pe[aj]+e\b/.test(t) ? 'Peaje ' + y : /banos/.test(t) ? 'Baños públicos ' + y : /navid/.test(t) ? 'Navidad ' + y : '';
  }
  /** Quita del detalle todo lo que no sea el nombre: «Cuotas sociales Vol. Nora S. Ene-25 a Dic-25» → «Nora S.» */
  function nombreEn(d) {
    return txt(txt(d).replace(/\(.*?\)|["“”]/g, ' ').replace(/^.*\bvol(s|untari[oa])?\b\.?/i, ' ').replace(/\b(ene|feb|mar|abr|may|jun|jul|ago|sep|set|oct|nov|dic)[a-z]*[- ]?\d{2,4}.*$/i, ' ').replace(/(\s[A-ZÑ]{2})+\s*$/, ' ').replace(/\b(cuotas?|sociales?|c\.s\.|cena|aniversario|ingresos?|bonos?|de|cooperaci[oó]n|adquisici[oó]n|epp|pago|20\d\d)\b/gi, ' ')
      .replace(/\b(ene|feb|mar|abr|may|jun|jul|ago|sep|set|oct|nov|dic)[a-z]*[- ]?\d{2,4}.*$/i, ' ').replace(/\b[A-ZÑ]{1,2}(-[A-ZÑ]{1,2})+\b.*$/, ' '));
  }

  // ---------- Lectores por formato ----------
  function fila(h, re) { for (var i = 0; i < Math.min(h.filas.length, 40); i++) if (h.filas[i].some(function (c) { return typeof c === 'string' && re.test(norma(c)); })) return i; return -1; }
  function columnas(f, mapa) { var r = {}; Object.keys(mapa).forEach(function (k) { f.forEach(function (c, j) { if (r[k] === undefined && typeof c === 'string' && mapa[k].test(norma(c))) r[k] = j; }); }); return r; }

  function caja(h, archivo) {
    var cab = -1, c; h.filas.slice(0, 15).forEach(function (f, i) { var k = columnas(f, {fecha: /^fecha$/, rinde: /^rinde$/, autoriza: /^autoriza$/, detalle: /^detalle$/, valor: /^(valor|monto)$/}); if (cab < 0 && k.detalle !== undefined && k.valor !== undefined) { cab = i; c = k; } });
    if (cab < 0) return null;
    var cabeza = h.filas.slice(0, cab).map(function (f) { return f.map(txt).join(' '); }).join(' '), per = /([a-záéíóú]+) (?:del? )?(20\d\d)/i.exec((/periodo.*/i.exec(cabeza) || [''])[0].replace(/^.*?\bde\s+/i, '')) || /([a-záéíóú]+) (?:del? )?(20\d\d)/i.exec(cabeza), mes = per && Importar.mesDe(per[1]);
    if (!mes) return {clase: 'error', archivo: archivo, titulo: 'Caja mensual sin período', avisos: ['No encontré el mes en «PERIODO». Revisa esa celda y vuelve a subirla.']};
    var ym = per[2] + '-' + dos(mes), num = /rendici[oó]n n[°ºo]?:?\s*(\d+)/i.exec(cabeza), d = {clase: 'movs', sub: 'caja', archivo: archivo, periodo: ym, numero: num ? Number(num[1]) : '', titulo: 'Caja mensual · ' + N.nombreMes(ym), filas: [], totales: {}, avisos: [], obs: ''};
    var tipo = 'Egreso', sinMonto = [], sinDetalle = 0, movidas = 0;
    for (var i = cab + 1; i < h.filas.length; i++) {
      var f = h.filas[i], ini = norma(f.slice(0, c.fecha === undefined ? 1 : c.fecha + 1).join(' ')), v = Importar.monto(f[c.valor]);
      if (/^ingresos\b/.test(norma(f[0]))) tipo = 'Ingreso'; else if (/^egresos\b/.test(norma(f[0]))) tipo = 'Egreso';
      if (/^total egresos/.test(ini)) { d.totales.Egreso = v || 0; tipo = 'Ingreso'; continue; }
      if (/^total ingresos/.test(ini)) { d.totales.Ingreso = v || 0; break; }
      if (/^observaciones/.test(ini)) { var o = txt(f.join(' ')).replace(/^observaciones\s*:?\s*/i, ''); if (o) d.obs = txt(d.obs + ' ' + o); continue; }
      var det = txt(f[c.detalle]), rinde = txt(f[c.rinde]), fe = Importar.fecha(f[c.fecha]);
      if (!v) { if (det && !/^detalle$/i.test(det)) sinMonto.push(det); continue; }
      if (!det) { sinDetalle++; det = 'Sin detalle en la planilla'; }
      var m = {n: i + 1, tipo: tipo, monto: Math.abs(v), detalle: det, persona: rinde, autoriza: txt(f[c.autoriza]), concepto: clasificar(tipo, det), actividad: actividad(det, ym.slice(0, 4)), fecha: fe || finDeMes(ym), nota: ''};
      // El movimiento se contabiliza en el mes de la rendición, para que cada mes cuadre con su planilla.
      if (fe && fe.slice(0, 7) !== ym) { m.nota = 'Fecha en la planilla: ' + N.fechaTexto(fe); m.fecha = fe < ym ? ym + '-01' : finDeMes(ym); movidas++; }
      // «Pago Polerón» sin nombre: quien rinde es quien paga. En bonos o bingo no, porque ahí rinde quien junta el dinero.
      if (tipo === 'Ingreso') { m.nombre = nombreEn(det); if (!/\bvol/i.test(det) && (m.concepto === 'poleron' || m.concepto === 'cenas')) m.nombre = rinde; if (m.concepto === 'cuotas') m.meses = Importar.meses(det, ym.slice(0, 4)); if (/essbio/.test(norma(det)) && m.concepto === 'devolucion-cby') d.avisos.push('«' + det + '» mezcla dos conceptos. Quedó completo como devolución del Cuerpo.'); }
      d.filas.push(m);
    }
    ['Egreso', 'Ingreso'].forEach(function (t) { var s = suma(d.filas.filter(function (m) { return m.tipo === t; }), function (m) { return m.monto; }); if (d.totales[t] === undefined) d.avisos.push('No encontré el total de ' + t.toLowerCase() + 's para comparar.'); else if (s !== d.totales[t]) { d.descuadre = true; d.avisos.push('Los ' + t.toLowerCase() + 's suman ' + N.pesos(s) + ', pero la planilla dice ' + N.pesos(d.totales[t]) + '.'); } });
    if (sinMonto.length) d.avisos.push('Sin monto en la planilla: ' + sinMonto.join('; ') + '.');
    if (sinDetalle) d.avisos.push(N.plural(sinDetalle, 'movimiento no tiene', 'movimientos no tienen') + ' detalle.');
    if (movidas) d.avisos.push(N.plural(movidas, 'movimiento tiene', 'movimientos tienen') + ' fecha de otro mes. Se cuentan en ' + N.nombreMes(ym) + ' y se anota la fecha original.');
    if (d.obs) d.avisos.push('Observación de la planilla: ' + d.obs);
    return d;
  }

  function libroDatos(h, archivo) {
    var cab = fila(h, /^clase movimiento$/); if (cab < 0) return null;
    var c = columnas(h.filas[cab], {mes: /^mes$/, anio: /^ano$/, clase: /^clase movimiento$/, concepto: /^concepto$/, tipo: /^tipo movimiento$/, fecha: /^fecha transaccion$/, monto: /^monto$/, detalle: /^detalle$/, usuario: /^usuario$/, autoriza: /^autoriza$/, rinde: /^rinde$/});
    var anios = {}, sinFecha = 0, fuera = 0, alias = {'supermercado': 'supermercado', 'combustible': 'combustible'}, conc = {};
    N.CONCEPTOS_INICIALES.forEach(function (x) { conc[x[2] + '|' + norma(x[1])] = x[0]; });
    h.filas.slice(cab + 1).forEach(function (f, i) {
      var v = Importar.monto(f[c.monto]), mes = Importar.mesDe(txt(f[c.mes])), y = txt(f[c.anio]);
      if (norma(f[c.clase]) !== 'real' || !v || !mes || !/^20\d\d$/.test(y)) return;
      var tipo = /egreso/.test(norma(f[c.tipo])) ? 'Egreso' : 'Ingreso', ym = y + '-' + dos(mes), fe = Importar.fecha(f[c.fecha]), det = txt(f[c.detalle]) || txt(f[c.concepto]), nom = norma(f[c.concepto]), id = conc[tipo + '|' + nom] || alias[nom] || clasificar(tipo, det);
      if (/^otros (ingresos|egresos)$/.test(nom)) id = clasificar(tipo, det); // «Otros» se afina con el detalle.
      if (!fe) sinFecha++;
      var m = {n: cab + i + 2, tipo: tipo, monto: Math.abs(v), detalle: det, persona: txt(f[c.rinde]) || txt(f[c.usuario]), autoriza: txt(f[c.autoriza]), concepto: id, actividad: actividad(det, y), fecha: fe || finDeMes(ym), nota: ''};
      if (fe && fe.slice(0, 7) !== ym) { fuera++; m.nota = 'Fecha en la planilla: ' + N.fechaTexto(fe); m.fecha = fe < ym ? ym + '-01' : finDeMes(ym); }
      if (tipo === 'Ingreso') { m.nombre = nombreEn(det); if (id === 'cuotas') m.meses = Importar.meses(det, y); }
      (anios[y] = anios[y] || []).push(m);
    });
    return Object.keys(anios).map(function (y) {
      var d = {clase: 'movs', sub: 'libro', archivo: archivo, periodo: y, numero: '', titulo: 'Estados financieros · movimientos ' + y, filas: anios[y], totales: {}, avisos: []};
      if (sinFecha) d.avisos.push(N.plural(sinFecha, 'movimiento no trae', 'movimientos no traen') + ' fecha exacta. Se usa el último día del mes que indica la planilla.');
      if (fuera) d.avisos.push(N.plural(fuera, 'movimiento tiene', 'movimientos tienen') + ' fecha de otro mes. Se cuentan en el mes que indica la planilla.');
      // Una fila que repite el total de cuotas de un mes anterior suele ser el mismo dinero anotado dos veces.
      d.filas.forEach(function (m) { var k = /cuotas sociales mes ([a-z]+)/.exec(norma(m.detalle)), q = k && Importar.mesDe(k[1]); if (!q) return; var s = suma(d.filas.filter(function (x) { return x !== m && x.concepto === 'cuotas' && x.fecha.slice(5, 7) === dos(q); }), function (x) { return x.monto; }); if (s === m.monto) d.avisos.push('Posible doble registro: «' + m.detalle + '» (' + N.pesos(m.monto) + ') es igual a la suma de las cuotas ya anotadas en ese mes.'); });
      return d;
    });
  }
  /** Saldo real informado en la hoja «I.M.», que sirve de punto de partida. */
  function apertura(h, archivo) {
    var r = null, mes = '', nom = '';
    h.filas.forEach(function (f) { f.forEach(function (c, j) { if (typeof c === 'string' && /compa..a .*bomba|bomba .*compa..a/i.test(c)) nom = txt(c); var t = norma(c), sig = f.slice(j + 1).filter(function (x) { return x !== ''; })[0]; if (t === 'mes' && esFecha(sig)) mes = mes || sig.slice(0, 7); if (t === 'monto mes actual' && typeof sig === 'number') r = sig; }); });
    return r && mes ? {clase: 'apertura', archivo: archivo, titulo: 'Saldo informado · ' + N.nombreMes(mes), mes: mes, saldo: Math.round(r), compania: nom, avisos: []} : null;
  }

  function cuotas(h, archivo) {
    var cab = -1; h.filas.slice(0, 10).forEach(function (f, i) { if (cab < 0 && f.filter(esFecha).length >= 12) cab = i; });
    if (cab < 0) return null;
    var corte = Importar.fecha((/(\d{1,2}[- ][a-z]{3,}[- ]\d{4})/i.exec(h.nombre) || [])[1] || ''), tope = corte ? corte.slice(0, 7) : '';
    var F = h.filas[cab], ms = [], c = columnas(F, {cargo: /^cargo$/, nombre: /^nombres?$/, ap: /^apellido paterno$/, am: /^apellido materno$/}), base = 0, P = {}, orden = [], av = [];
    if (c.nombre === undefined) return null;
    F.forEach(function (v, j) { if (esFecha(v)) ms.push([j, v.slice(0, 7)]); });
    h.filas.slice(0, cab).forEach(function (f) { f.forEach(function (v, j) { if (norma(v) === 'cuota' && typeof f[j + 1] === 'number') base = f[j + 1]; }); });
    h.filas.slice(cab + 1).forEach(function (f) {
      var nom = [f[c.nombre], f[c.ap], f[c.am]].map(txt).filter(Boolean).join(' '); if (nom.split(' ').length < 2) return;
      var ap = ms.filter(function (m) { return typeof f[m[0]] === 'number'; }), pos = ap.filter(function (m) { return f[m[0]] > 0; }), val = Number(moda(pos.slice(-24).map(function (m) { return f[m[0]]; }))) || base;
      // «N/A» después de haber pagado significa que dejó de corresponderle la cuota. Lo posterior a la fecha de la planilla no cuenta.
      var hasta = ap.filter(function (m) { return !tope || m[1] <= tope; }), ult = hasta.length ? hasta[hasta.length - 1][1] : '', ini = 0;
      // Un tramo «N/A» intermedio tampoco se debe: se parte del último tramo si el anterior quedó pagado.
      hasta.forEach(function (m, i) { if (i && N.sumarMes(hasta[i - 1][1], 1) !== m[1] && hasta.slice(ini, i).every(function (x) { return f[x[0]] > 0; })) ini = i; });
      var p = {nombre: nom, cargo: txt(f[c.cargo]), desde: hasta.length ? hasta[ini][1] : ap.length ? ap[0][1] : '', hasta: ult && ult < (tope || ms[ms.length - 1][1]) ? ult : '', cuota: val === base ? '' : val,
        // Un mes anterior con el valor antiguo también está pagado; solo es parcial si es menor que lo habitual en ese año.
        pagadas: pos.filter(function (m) { return f[m[0]] >= val; }).map(function (m) { return m[1]; }), parciales: pos.filter(function (m) { return f[m[0]] < val; }).map(function (m) { return [m[1], f[m[0]]]; })};
      var ya = P[norma(nom)];
      if (ya) { av.push(nom + ' aparece dos veces. Se usó la fila con pagos más recientes.'); if ((ya.pagadas[ya.pagadas.length - 1] || '') >= (p.pagadas[p.pagadas.length - 1] || '')) return; p.cargo = p.cargo || ya.cargo; } else orden.push(norma(nom));
      P[norma(nom)] = p;
    });
    return {clase: 'cuotas', archivo: archivo, titulo: 'Cuotas sociales' + (corte ? ' al ' + N.fechaTexto(corte) : ''), corte: corte, cuota: base, personas: orden.map(function (k) { return P[k]; }), avisos: av};
  }

  function cuerpo(h, archivo) {
    if (fila(h, /deudas por cobrar/) < 0) return null;
    var cab = -1, c; h.filas.slice(0, 15).forEach(function (f, i) { var k = columnas(f, {rinde: /^rinde$/, autoriza: /^autoriza$/, monto: /^monto$/, detalle: /^(descripcion|detalle)$/, fecha: /^fecha$/, estado: /^estado$/}); if (cab < 0 && k.monto !== undefined && k.estado !== undefined) { cab = i; c = k; } });
    if (cab < 0) return null;
    var d = {clase: 'cuerpo', archivo: archivo, titulo: 'Gastos por cobrar al Cuerpo', filas: [], avisos: [], corte: ''};
    h.filas.slice(cab + 1).forEach(function (f) { var m = Importar.monto(f[c.monto]), fe = Importar.fecha(f[c.fecha]); if (/actualizaci/.test(norma(f.join(' ')))) d.corte = f.filter(esFecha)[0] || ''; if (m && fe && txt(f[c.detalle])) d.filas.push({fecha: fe, rinde: txt(f[c.rinde]), autoriza: txt(f[c.autoriza]), detalle: txt(f[c.detalle]), monto: m, estado: /cobrar|pend/.test(norma(f[c.estado])) ? 'Por cobrar' : 'Recibido'}); });
    if (d.corte) d.avisos.push('La planilla está actualizada al ' + N.fechaTexto(d.corte) + '. Si el Cuerpo ya pagó algo, márcalo como recibido.');
    return d;
  }

  /** Lista de personas con pago o estado: cena, polerón u otra cuota extraordinaria. */
  function pagos(h, archivo) {
    var cab = -1, c; h.filas.slice(0, 10).forEach(function (f, i) { var k = columnas(f, {nombre: /^nombres?$/, ap: /^apellido paterno$/, am: /^apellido materno$/, pago: /^(pago|monto|valor)$/, fecha: /^fecha( de pago)?$/, estado: /^estado$/}); if (cab < 0 && k.nombre !== undefined && k.pago !== undefined) { cab = i; c = k; } });
    if (cab < 0) return null;
    var todo = norma(h.filas.slice(0, cab).map(function (f) { return f.join(' '); }).join(' ')), fuente = todo || norma(archivo.replace(/\.\w+$/, '')), corte = '', L = [];
    h.filas.slice(cab + 1).forEach(function (f) {
      var j = norma(f.join(' ')); if (/actualizado/.test(j)) { corte = f.filter(esFecha)[0] || Importar.fecha((/\d{1,2} de [a-záéíóú]+ de[l]? \d{4}/i.exec(f.join(' ')) || [''])[0]); return; }
      var nom = [f[c.nombre], c.ap === undefined ? '' : f[c.ap], c.am === undefined ? '' : f[c.am]].map(txt).filter(Boolean).join(' '); if (nom.split(' ').length < 2) return;
      L.push({nombre: nom, pago: Importar.monto(f[c.pago]) || 0, fecha: c.fecha === undefined ? '' : Importar.fecha(f[c.fecha]), estado: c.estado === undefined ? '' : norma(f[c.estado])});
    });
    if (!L.length) return null;
    var fechas = L.map(function (x) { return x.fecha; }).filter(Boolean).sort(), anio = (/20\d\d/.exec(todo) || /^20\d\d$/.exec(txt(h.nombre)) || /20\d\d/.exec((fechas[0] || '') + corte) || [''])[0];
    var clase = /cena/.test(fuente) ? ['cenas', 'Cena aniversario'] : /polero/.test(fuente) ? ['poleron', 'Polerón'] : ['otros-ingresos', txt(archivo.replace(/\.\w+$/, '').replace(/[_-]+/g, ' ')).slice(0, 40)], conEstado = c.estado !== undefined, ult = fechas[fechas.length - 1] || '';
    var d = {clase: 'cobros', sub: 'pagos', archivo: archivo, titulo: clase[1] + (anio ? ' ' + anio : ''), actividad: clase[1] + (anio ? ' ' + anio : ''), anio: anio, concepto: clase[0], origen: clase[0] + '-' + (anio || norma(clase[1]).replace(/ /g, '-')), corte: ult > corte ? ult : corte, filas: [], avisos: [], sinPago: []};
    var tipico = Number(moda(L.filter(function (x) { return x.pago; }).map(function (x) { return x.pago; }))) || 0, sinMonto = [];
    L.forEach(function (x) {
      if (conEstado) {
        if (/deud|debe|pend/.test(x.estado)) { if (x.pago) d.filas.push({nombre: x.nombre, monto: x.pago, abonado: 0, detalle: ''}); else sinMonto.push(x.nombre); }
        else if (x.pago) d.filas.push({nombre: x.nombre, monto: x.pago, abonado: x.pago, detalle: ''});
      } else if (x.pago) d.filas.push({nombre: x.nombre, monto: x.pago, abonado: x.pago, detalle: x.fecha ? 'Pagado el ' + N.fechaTexto(x.fecha) : ''});
      else d.sinPago.push(x.nombre);
    });
    d.valor = tipico;
    if (sinMonto.length) d.avisos.push('Figuran como deudores, pero sin monto: ' + sinMonto.join(', ') + '. No se les cargó deuda; asígnala con «Asignar cobro».');
    if (d.sinPago.length) d.avisos.push(d.sinPago.length + ' personas no tienen pago anotado. La planilla no dice si lo deben o si no participaron.');
    return d;
  }

  function resumenActividad(h, archivo) {
    var par = null, i, nota = [];
    h.filas.forEach(function (f, k) {
      var a = -1, b = -1; f.forEach(function (c, j) { var t = norma(c); if (t === 'ingresos') a = j; if (t === 'egresos') b = j; });
      if (a >= 0 && b >= 0) for (i = k + 1; i < k + 3 && i < h.filas.length; i++) { var x = h.filas[i][a], y = h.filas[i][b]; if (typeof x === 'number' && typeof y === 'number' && x > 0) par = [Math.round(x), Math.round(y)]; }
      f.forEach(function (c, j) { if (/^faltante$/.test(norma(c)) && typeof f[j + 1] === 'number') nota.push('Faltante anotado: ' + N.pesos(f[j + 1])); if (/^en disputa$/.test(norma(c))) { for (var q = k, s = 0; q < k + 8 && h.filas[q]; q++) { if (/^total$/.test(norma(h.filas[q][j]))) { s = h.filas[q][j + 1]; break; } } if (s) nota.push('En disputa: ' + N.pesos(s)); } });
    });
    if (!par) return null;
    var n = txt(archivo.replace(/\.\w+$/, '').replace(/[_-]+/g, ' ')), y = (/20\d\d/.exec(n) || [''])[0];
    return {clase: 'actividad', archivo: archivo, titulo: 'Resumen de ' + n, actividad: n, anio: y, ingresos: par[0], egresos: par[1], nota: nota.join('. '), avisos: ['Se guarda solo como resumen de la actividad. El dinero ya figura en las cajas mensuales y no se suma otra vez.'].concat(nota)};
  }

  // ---------- PDF de bonos ----------
  var pdfLib;
  function cargarPdf() {
    return pdfLib || (pdfLib = new Promise(function (ok, no) { var s = document.createElement('script'); s.src = 'lib/pdf.min.js'; s.onload = function () { window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'lib/pdf.worker.min.js'; ok(window.pdfjsLib); }; s.onerror = function () { pdfLib = null; no(new Error('No se pudo abrir el lector de PDF. Revisa tu conexión.')); }; document.head.appendChild(s); }));
  }
  async function bonos(datos, archivo) {
    var lib = await cargarPdf(), doc = await lib.getDocument({data: datos, isEvalSupported: false}).promise, docs = [];
    for (var n = 1; n <= Math.min(doc.numPages, 10); n++) {
      var pag = await doc.getPage(n), t = await pag.getTextContent(), it = t.items.filter(function (x) { return x.str.trim(); }).map(function (x) { return {t: x.str.trim(), x: x.transform[4], y: x.transform[5], c: x.transform[4] + x.width / 2}; }), filas = [];
      it.forEach(function (x) { var f = filas.filter(function (q) { return Math.abs(q.y - x.y) <= 2.6; })[0]; if (f) f.l.push(x); else filas.push({y: x.y, l: [x]}); });
      filas.forEach(function (f) { f.l.sort(function (a, b) { return a.x - b.x; }); f.s = f.l.map(function (x) { return x.t; }).join(' '); }); filas.sort(function (a, b) { return b.y - a.y; });
      var tit = filas.filter(function (f) { return /talonario|bono/i.test(f.s) && /20\d\d/.test(f.s); })[0], cab = filas.filter(function (f) { return f.l.length >= 4 && f.l.every(function (x) { return /^\d$/.test(x.t); }); })[0], totx = it.filter(function (x) { return /^total$/i.test(x.t); })[0];
      if (!tit || !cab) continue;
      // Los números de columna se repiten: primero folios y después dineros recibidos.
      var corte = cab.l.findIndex(function (x, i) { return i && Number(x.t) === 1; }), cf = cab.l.slice(0, corte), cm = cab.l.slice(corte), af = cf.length > 1 ? cf[1].c - cf[0].c : 24, am = cm.length > 1 ? cm[1].c - cm[0].c : 34, izq = cf[0].c - af * .55;
      var vp = pag.getViewport({scale: 2}), k = document.createElement('canvas'); k.width = vp.width; k.height = vp.height; var g = k.getContext('2d', {willReadFrequently: true}); g.fillStyle = '#fff'; g.fillRect(0, 0, k.width, k.height); await pag.render({canvasContext: g, viewport: vp}).promise;
      var color = function (x, y, ancho) { var r = {rojo: 0, oscuro: 0, otro: 0}; [-.38, -.3, .3, .38].forEach(function (d) { var q = vp.convertToViewportPoint(x + ancho * d, y + 2.4), p = g.getImageData(Math.round(q[0]), Math.round(q[1]), 1, 1).data; if (p[0] > 225 && p[1] < 70 && p[2] < 70) r.rojo++; else if (p[0] > 150 && p[1] < 50 && p[2] < 50) r.oscuro++; else if (p[0] + p[1] + p[2] > 200) r.otro++; }); return r.rojo > 1 ? 'rojo' : r.oscuro > 1 ? 'oscuro' : ''; };
      var P = [], anio = /20\d\d/.exec(tit.s)[0], d = {clase: 'cobros', sub: 'bonos', archivo: archivo, titulo: 'Bono de Cooperación ' + anio, actividad: 'Bono de Cooperación ' + anio, anio: anio, concepto: 'bonos', origen: 'bonos-' + anio, corte: '', filas: [], avisos: [], lista: []}, hayRojo = false, declarado = 0, sumaTot = 0, oscuros = [], sinFolio = [], porRendir = [];
      filas.forEach(function (f) {
        var fe = Importar.fecha((/\d{1,2} de [a-záéíóú]+ de \d{4}/i.exec(f.s) || [''])[0]); if (fe) { d.corte = fe; return; }
        if (/pagado/i.test(f.s) && !/por pagar/i.test(f.s)) { var q = /([\d][\d. ]{5,})$/.exec(f.s.replace(/\$/g, ' ').trim()); if (q) declarado = Number(q[1].replace(/\D/g, '')); return; }
        var nom = txt(f.l.filter(function (x) { return x.c < izq && !/^\d+$/.test(x.t); }).map(function (x) { return x.t; }).join(' ')).replace(/^\d+ /, '');
        if (f.y >= cab.y - 1 || nom.split(' ').length < 2 || /apellido|total|pagar|actualizado/i.test(nom)) return;
        var en = function (cs, a) { return cs.map(function (c) { return f.l.filter(function (x) { return Math.abs(x.c - c.c) < a / 2; }).map(function (x) { return x.t; }).join(''); }); };
        var p = {nombre: nom, folios: en(cf, af), pagos: en(cm, am).map(function (x) { return Number(x.replace(/\D/g, '')) || 0; }), col: cm.map(function (c) { return color(c.c, f.y, am); })};
        if (p.col.some(Boolean)) hayRojo = true; P.push(p);
      });
      var valor = Number(moda([].concat.apply([], P.map(function (p) { return p.pagos.filter(Boolean); })))) || 0;
      P.forEach(function (p) {
        var pag = suma(p.pagos), debe = 0, fol = p.folios.filter(Boolean); sumaTot += pag; d.lista.push(p.nombre);
        p.pagos.forEach(function (v, i) { if (v >= valor) return; if (p.col[i] || v) debe += valor - v; else if (!hayRojo && p.folios[i]) debe += valor; });
        if (!hayRojo && !pag && fol.length) porRendir.push(p.nombre);
        if (p.col.indexOf('oscuro') >= 0) oscuros.push(p.nombre);
        if (pag && !fol.length) sinFolio.push(p.nombre);
        if (pag || debe) d.filas.push({nombre: p.nombre, monto: pag + debe, abonado: pag, detalle: fol.length ? 'Folios ' + fol.join(', ') : 'Sin folio anotado'});
      });
      d.valor = valor;
      if (declarado && declarado !== sumaTot) { d.descuadre = true; d.avisos.push('Las filas suman ' + N.pesos(sumaTot) + ' pagados, pero el PDF dice ' + N.pesos(declarado) + '.'); }
      if (hayRojo) d.avisos.push('Las celdas en rojo se cuentan como deuda de ' + N.pesos(valor) + ' cada una.');
      if (oscuros.length) d.avisos.push('En rojo oscuro, distinto del resto: ' + oscuros.join(', ') + '. Confirma si es una deuda normal.');
      if (porRendir.length) d.avisos.push(porRendir.length + ' personas tienen talonarios entregados sin dinero recibido. Se cargan como deuda.');
      if (sinFolio.length) d.avisos.push('Pagaron sin folio anotado: ' + sinFolio.join(', ') + '.');
      if (P.length) docs.push(d);
    }
    return docs;
  }

  // ---------- Análisis de una carga completa ----------
  var CONOCIDAS = /^(status|resumen mensual|datos|elementos|estructura|conceptos lista desplegable|i m pag \d|listado bomberos|remates cartones)$/;
  async function analizar(archivos, estado, hoy) {
    var docs = [], otros = [], sueltas = [], aperturas = [];
    for (var a = 0; a < archivos.length; a++) {
      var f = archivos[a], nom = txt(f.name);
      try {
        if (/\.pdf$/i.test(nom)) { var b = await bonos(new Uint8Array(await f.arrayBuffer()), nom); if (b.length) docs = docs.concat(b); else otros.push({archivo: nom, motivo: 'No reconozco este PDF. Hoy leo los de «Bono de Cooperación».'}); continue; }
        var L = await Importar.leer(f), antes = docs.length + aperturas.length, sin = [];
        // El Excel que genera este sistema trae la rendición en su primera hoja; las demás son resúmenes de lo mismo.
        if (L.hojas[0] && L.hojas[0].nombre === 'Rendición') L.hojas = L.hojas.slice(0, 1);
        L.hojas.forEach(function (h) {
          if (!h.filas.some(function (x) { return x.some(function (c) { return c !== ''; }); })) return;
          var r = /^i ?\.?m/i.test(h.nombre) ? null : cuotas(h, nom) || libroDatos(h, nom) || cuerpo(h, nom) || caja(h, nom) || pagos(h, nom) || resumenActividad(h, nom);
          if (r) { docs = docs.concat(r); return; }
          var ap = apertura(h, nom); if (ap) aperturas.push(ap); else if (!CONOCIDAS.test(norma(h.nombre))) sin.push(h);
        });
        if (docs.length + aperturas.length === antes) { var g = sin.filter(function (h) { return Importar.cabecera(h.filas).segura; }); if (g.length) sueltas.push(L); else otros.push({archivo: nom, motivo: 'No reconozco el formato de este archivo.'}); }
      } catch (x) { otros.push({archivo: nom, motivo: x.message}); }
    }
    aperturas.sort(function (x, y) { return x.mes < y.mes ? -1 : 1; }); if (aperturas.length) docs.push(aperturas[aperturas.length - 1]);
    return ordenar(docs, otros, sueltas, estado, hoy);
  }
  function ordenar(docs, otros, sueltas, estado, hoy) {
    // El mismo contenido puede venir en dos archivos: se deja uno y se explica por qué.
    var vistos = {}, fin = [];
    docs.forEach(function (d) {
      var k = d.clase === 'movs' ? d.sub + d.periodo : d.clase === 'cobros' ? d.origen : d.clase === 'actividad' ? d.actividad : d.clase, ya = vistos[k];
      if (d.clase === 'error' || !ya) { vistos[k] = d; fin.push(d); return; }
      var peso = function (x) { return x.personas ? suma(x.personas, function (p) { return p.pagadas.length; }) : x.filas ? x.filas.length : 0; }, gana = peso(d) > peso(ya) ? d : ya, pierde = gana === d ? ya : d, igual = JSON.stringify([d.personas, d.filas]) === JSON.stringify([ya.personas, ya.filas]);
      if (!igual && d.personas) { var dif = gana.personas.filter(function (p) { var q = pierde.personas.filter(function (z) { return z.nombre === p.nombre; })[0]; return !q || q.pagadas.length !== p.pagadas.length; }).map(function (p) { return p.nombre; }); gana.avisos.push('«' + d.archivo + '» y «' + ya.archivo + '» no coinciden en: ' + dif.join(', ') + '. Se usa «' + gana.archivo + '», que trae más pagos.'); }
      else gana.avisos.push('También venía en «' + pierde.archivo + '»' + (igual ? ', con el mismo contenido.' : '. Se usa este por ser más completo.'));
      fin[fin.indexOf(ya)] = gana; vistos[k] = gana;
    });
    var cajas = {}; fin.forEach(function (d) { if (d.sub === 'caja') cajas[d.periodo] = 1; }); (estado.Cargas || []).forEach(function (c) { if (c.clase === 'caja') cajas[c.periodo] = 1; });
    // Si un mes está en su caja mensual y en los estados financieros, manda la caja mensual.
    fin.forEach(function (d) { if (d.sub !== 'libro') return; var q = d.filas.filter(function (m) { return cajas[m.fecha.slice(0, 7)]; }).length; if (q) { d.filas = d.filas.filter(function (m) { return !cajas[m.fecha.slice(0, 7)]; }); d.avisos.push(q + ' movimientos se omiten porque sus meses ya vienen en la caja mensual.'); } });
    var P = {cuotas: 0, cobros: 1, actividad: 2, movs: 3, apertura: 4, cuerpo: 5, error: 6};
    fin.sort(function (x, y) { return P[x.clase] - P[y.clase] || (x.origen || x.periodo || '').localeCompare(y.origen || y.periodo || ''); });
    // Personas que ya no están en la lista de bonos más reciente: se proponen como inactivas.
    var q = fin.filter(function (d) { return d.clase === 'cuotas'; })[0], b = fin.filter(function (d) { return d.sub === 'bonos'; }).pop();
    if (q && b && Number(b.anio) >= Number(hoy.slice(0, 4)) - 1) { var lista = b.lista.map(function (n) { return {nombre: n}; }), no = q.personas.filter(function (p) { return !N.buscarPersona(lista, p.nombre).v; }).map(function (p) { return p.nombre; }); if (no.length) q.ausentes = {nombres: no, de: b.titulo}; }
    fin.forEach(function (d, i) { d.id = i; d.usar = d.clase !== 'error'; });
    return {docs: fin, otros: otros, sueltas: sueltas};
  }
  return {analizar: analizar, ordenar: ordenar, clasificar: clasificar, actividad: actividad, nombreEn: nombreEn, caja: caja, cuotas: cuotas, cuerpo: cuerpo, pagos: pagos, libroDatos: libroDatos, apertura: apertura, resumenActividad: resumenActividad};
})();
if (typeof module !== 'undefined') module.exports = Detectar;
