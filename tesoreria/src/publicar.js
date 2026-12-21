/**
 * Página pública sin servidor. Prepara datos/publico.json con dos partes:
 * cuentas: solo totales de la compañía, legibles por cualquiera.
 * deudas: la cuenta de cada persona, cifrada con su código personal. Sin el código no se sabe ni de quién es.
 * grupo: las cuentas de todos, cifradas con la llave del enlace que se manda a la compañía. Solo existe si se creó ese enlace.
 * Aparte, datos/privado.json guarda el libro completo cifrado; solo lo abren los administradores con su código.
 */
var Publicar = (function () {
  'use strict';
  var LETRAS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ', LARGO = 12, LARGO_ADMIN = 16, VUELTAS = 300000, VUELTAS_ADMIN = 600000;
  var utf = new TextEncoder();
  function azar(n) { return crypto.getRandomValues(new Uint8Array(n)); }
  function a64(b) { var s = ''; new Uint8Array(b).forEach(function (x) { s += String.fromCharCode(x); }); return btoa(s); }
  function de64(t) { return Uint8Array.from(atob(t), function (c) { return c.charCodeAt(0); }); }
  /** Doce caracteres al azar (60 bits), sin letras que se confundan con números. */
  function codigo(largo) { return Array.from(azar(largo || LARGO), function (x) { return LETRAS[x % 32]; }).join(''); }
  function limpiar(t) { return String(t || '').toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1'); }
  function valido(t, largo) { return new RegExp('^[' + LETRAS + ']{' + (largo || LARGO) + '}$').test(t); }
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
    var r = {version: 1, cuentas: cuentas(estado, hoy), deudas: {sal: a64(sal), vueltas: vueltas || VUELTAS, lista: lista}};
    if (valido(estado.EnlaceGrupo || '', LARGO_ADMIN)) r.grupo = await paraGrupo(estado, hoy, vueltas || VUELTAS);
    return r;
  }
  /** Enlace para toda la compañía: con él se elige el nombre, sin escribir códigos. La llave viaja en el enlace y no está en el archivo. */
  async function paraGrupo(estado, hoy, vueltas) {
    var sal = azar(16), k = await derivar(estado.EnlaceGrupo, sal, vueltas), l = estado.Voluntarios.filter(function (v) { return Nucleo.esSi(v.activo); }).map(function (v) { return cuenta(v, estado, hoy); });
    l.sort(function (a, b) { return a.nombre.localeCompare(b.nombre); });
    var x = await cifrar(k.llave, await comprimir(utf.encode(JSON.stringify(l)), CompressionStream));
    return {sal: a64(sal), vueltas: vueltas, m: k.marca, iv: x.iv, d: x.d};
  }
  /** Devuelve las cuentas de todos, o null si el enlace ya no sirve. */
  async function abrirGrupo(g, llave) {
    llave = limpiar(llave); if (!g || !valido(llave, LARGO_ADMIN)) return null;
    var k = await derivar(llave, de64(g.sal), g.vueltas); if (k.marca !== g.m) return null;
    return JSON.parse(new TextDecoder().decode(await comprimir(await descifrar(k.llave, g), DecompressionStream)));
  }
  /** Devuelve la cuenta que abre ese código, o null si no existe. */
  async function abrir(deudas, cod) {
    cod = limpiar(cod); if (!valido(cod)) return null;
    var k = await derivar(cod, de64(deudas.sal), deudas.vueltas), x = deudas.lista.filter(function (y) { return y.m === k.marca; })[0];
    if (!x) return null;
    return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name: 'AES-GCM', iv: de64(x.iv)}, k.llave, de64(x.d))));
  }

  // ---------- Administradores ----------
  async function comprimir(b, Clase) { return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new Clase('gzip'))).arrayBuffer()); }
  async function cifrar(llave, bytes) { var iv = azar(12); return {iv: a64(iv), d: a64(await crypto.subtle.encrypt({name: 'AES-GCM', iv: iv}, llave, bytes))}; }
  async function descifrar(llave, x) { return new Uint8Array(await crypto.subtle.decrypt({name: 'AES-GCM', iv: de64(x.iv)}, llave, de64(x.d))); }
  function llaveDe(b) { return crypto.subtle.importKey('raw', b, 'AES-GCM', false, ['encrypt', 'decrypt']); }
  function usuario(t) { return Nucleo.norma(String(t || '').replace(/[_.\-]/g, ' ')).replace(/ /g, ''); }
  /** Libro completo cifrado con una llave nueva cada vez; esa llave va guardada una vez por administrador. */
  async function sellar(estado, permiso, vueltas) {
    var admins = (estado.Administradores || []).filter(function (a) { return valido(a.codigo, LARGO_ADMIN); }), sal = azar(16), dek = azar(32), n = vueltas || VUELTAS_ADMIN;
    if (!admins.length) throw new Error('No hay administradores con código: nadie podría abrir los datos.');
    var llaves = await Promise.all(admins.map(async function (a) { var k = await derivar(a.codigo, sal, n), x = await cifrar(k.llave, utf.encode(JSON.stringify({id: a.id, llave: a64(dek)}))); return {m: k.marca, iv: x.iv, d: x.d}; }));
    var todo = await cifrar(await llaveDe(dek), await comprimir(utf.encode(JSON.stringify({estado: estado, permiso: permiso || ''})), CompressionStream));
    return {version: 1, sal: a64(sal), vueltas: n, llaves: llaves.sort(function (a, b) { return a.m < b.m ? -1 : 1; }), iv: todo.iv, d: todo.d};
  }
  /** Devuelve {admin, estado, permiso}, o null si ese código ya no abre los datos. */
  async function abrirAdmin(p, cod) {
    cod = limpiar(cod); if (!valido(cod, LARGO_ADMIN)) return null;
    var k = await derivar(cod, de64(p.sal), p.vueltas), x = p.llaves.filter(function (y) { return y.m === k.marca; })[0];
    if (!x) return null;
    var texto = new TextDecoder(), l = JSON.parse(texto.decode(await descifrar(k.llave, x))), r = JSON.parse(texto.decode(await comprimir(await descifrar(await llaveDe(de64(l.llave)), p), DecompressionStream)));
    var admin = r.estado.Administradores.filter(function (a) { return a.id === l.id; })[0];
    return admin ? {admin: admin, estado: r.estado, permiso: r.permiso} : null;
  }
  /** El código queda en el equipo cifrado con la clave que elige cada administrador. La clave no se guarda ni se envía. */
  async function guardarCodigo(cod, clave, vueltas) { var sal = azar(16), n = vueltas || VUELTAS_ADMIN, k = await derivar(clave, sal, n), x = await cifrar(k.llave, utf.encode(limpiar(cod))); return {sal: a64(sal), vueltas: n, iv: x.iv, d: x.d}; }
  async function leerCodigo(x, clave) { try { return new TextDecoder().decode(await descifrar((await derivar(clave, de64(x.sal), x.vueltas)).llave, x)); } catch (y) { return null; } }
  return {LARGO_ADMIN: LARGO_ADMIN, abrirGrupo: abrirGrupo, usuario: usuario, sellar: sellar, abrirAdmin: abrirAdmin, guardarCodigo: guardarCodigo, leerCodigo: leerCodigo, codigo: codigo, limpiar: limpiar, valido: valido, bonito: bonito, cuentas: cuentas, cuenta: cuenta, conCodigo: conCodigo, crear: crear, abrir: abrir};
})();
if (typeof module !== 'undefined') { var Nucleo = require('./nucleo.js'); module.exports = Publicar; }
