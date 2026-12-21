/**
 * Página pública sin servidor. Prepara datos/publico.json con dos partes:
 * cuentas: solo totales de la compañía, legibles por cualquiera.
 * deudas: la cuenta de cada persona, cifrada con su código personal. Sin el código no se sabe ni de quién es.
 */
var Publicar = (function () {
  'use strict';
  var LETRAS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ', LARGO = 12, VUELTAS = 300000;
  var utf = new TextEncoder();
  function azar(n) { return crypto.getRandomValues(new Uint8Array(n)); }
  function a64(b) { var s = ''; new Uint8Array(b).forEach(function (x) { s += String.fromCharCode(x); }); return btoa(s); }
  function de64(t) { return Uint8Array.from(atob(t), function (c) { return c.charCodeAt(0); }); }
  /** Doce caracteres al azar (60 bits), sin letras que se confundan con números. */
  function codigo() { return Array.from(azar(LARGO), function (x) { return LETRAS[x % 32]; }).join(''); }
  function limpiar(t) { return String(t || '').toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1'); }
  function valido(t) { return new RegExp('^[' + LETRAS + ']{' + LARGO + '}$').test(t); }
  function bonito(t) { return String(t || '').replace(/(.{4})(?=.)/g, '$1-'); }

  /** Del código salen dos valores independientes: la marca para ubicar la cuenta y la llave para abrirla. */
  async function derivar(cod, sal, vueltas) {
    var base = await crypto.subtle.importKey('raw', utf.encode(cod), 'PBKDF2', false, ['deriveBits']);
    var b = await crypto.subtle.deriveBits({name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: vueltas}, base, 512);
    return {marca: a64(b.slice(0, 16)), llave: await crypto.subtle.importKey('raw', b.slice(32), 'AES-GCM', false, ['encrypt', 'decrypt'])};
  }

  function cuentas(estado, hoy) {
    var p = Nucleo.publico(estado, hoy);
    if (p.cerrada) return p;
    var limpia = function (l) { return l.map(function (x) { var r = {}; Object.keys(x).forEach(function (k) { if (k !== 'id' && k !== 'n') r[k] = x[k]; }); return r; }); };
    p.anios = p.anios.filter(function (a) { return a.ingresos || a.egresos; });
    p.anios.forEach(function (a) { a.conceptos = limpia(a.conceptos); a.actividades = limpia(a.actividades); });
    p.cuotas = p.cuotas.filter(function (c) { return c.mes <= p.ultimo && p.anios.some(function (a) { return a.anio === c.mes.slice(0, 4); }); });
    var t = JSON.stringify(p), palabras = Nucleo.norma(t).split(' ');
    estado.Voluntarios.forEach(function (v) {
      var n = Nucleo.norma(v.nombre).split(' ').filter(function (x) { return x.length > 2 && palabras.indexOf(x) >= 0; });
      if (t.indexOf(v.id) >= 0 || n.length > 1) throw new Error('Los totales contienen datos de una persona. No se preparó nada.');
    });
    return p;
  }

  /** Lo que verá una persona. No incluye datos de contacto, cargo ni notas internas. */
  function cuenta(v, estado, hoy) {
    var d = Nucleo.deudasDe(v, estado, hoy), c = d.cuotas, cfg = Nucleo.config(estado), pagados = Object.keys(c.mes || {}).filter(function (m) { return c.mes[m] === 'pagado'; }).sort();
    return {nombre: v.nombre, hoy: hoy, ultimo: Nucleo.meses(estado, hoy).ultimo, limite: cfg.mesesAlerta, total: d.total,
      cuotas: {valor: c.valor, atrasados: c.atrasados, deuda: c.deuda, alerta: c.alerta, sinDatos: Boolean(c.sinDatos), hasta: pagados[pagados.length - 1] || ''},
      cobros: d.cobros.map(function (k) { return {nombre: k.actividad ? Nucleo.nombreDe(estado.Actividades, k.actividad) : k.nombre, detalle: k.detalle, monto: k.monto, pagado: k.pagado, saldo: k.saldo}; }),
      pagos: Nucleo.aprobados(estado).filter(function (m) { return m.voluntario === v.id && m.tipo === 'Ingreso'; }).sort(function (a, b) { return a.fecha < b.fecha ? 1 : -1; }).slice(0, 12).map(function (m) {
        return {fecha: m.fecha, monto: m.monto, texto: Nucleo.nombreDe(estado.Actividades, m.actividad) || Nucleo.nombreDe(estado.Conceptos, m.concepto), meses: m.meses || ''}; })};
  }
  function conCodigo(estado) { return estado.Voluntarios.filter(function (v) { return Nucleo.esSi(v.activo) && valido(v.codigo || ''); }); }

  async function crear(estado, hoy, vueltas) {
    var sal = azar(16), gente = conCodigo(estado), textos = gente.map(function (v) { return utf.encode(JSON.stringify(cuenta(v, estado, hoy))); });
    // Todas miden lo mismo: el tamaño no delata quién debe más.
    var ancho = Math.ceil(Math.max.apply(null, [1].concat(textos.map(function (t) { return t.length; }))) / 1024) * 1024;
    var lista = await Promise.all(gente.map(async function (v, i) {
      var k = await derivar(v.codigo, sal, vueltas || VUELTAS), iv = azar(12), t = new Uint8Array(ancho).fill(32); t.set(textos[i]);
      return {m: k.marca, iv: a64(iv), d: a64(await crypto.subtle.encrypt({name: 'AES-GCM', iv: iv}, k.llave, t))};
    }));
    lista.sort(function (a, b) { return a.m < b.m ? -1 : 1; });
    return {version: 1, cuentas: cuentas(estado, hoy), deudas: {sal: a64(sal), vueltas: vueltas || VUELTAS, lista: lista}};
  }
  /** Devuelve la cuenta que abre ese código, o null si no existe. */
  async function abrir(deudas, cod) {
    cod = limpiar(cod); if (!valido(cod)) return null;
    var k = await derivar(cod, de64(deudas.sal), deudas.vueltas), x = deudas.lista.filter(function (y) { return y.m === k.marca; })[0];
    if (!x) return null;
    return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name: 'AES-GCM', iv: de64(x.iv)}, k.llave, de64(x.d))));
  }
  return {codigo: codigo, limpiar: limpiar, valido: valido, bonito: bonito, cuentas: cuentas, cuenta: cuenta, conCodigo: conCodigo, crear: crear, abrir: abrir};
})();
if (typeof module !== 'undefined') { var Nucleo = require('./nucleo.js'); module.exports = Publicar; }
