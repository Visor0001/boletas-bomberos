/** Lee y publica archivos en GitHub desde el navegador. Todo entra en un solo cambio y nunca pisa lo que publicó otra persona. */
var Repositorio = (function () {
  'use strict';
  var BASE = 'https://api.github.com/repos/';
  function falla(t, clase) { var e = new Error(t); e.clase = clase; return e; }
  async function pedir(o, metodo, ruta, cuerpo, crudo) {
    var h = {Accept: crudo ? 'application/vnd.github.raw+json' : 'application/vnd.github+json'}, r;
    if (o.token) h.Authorization = 'Bearer ' + o.token;
    try { r = await fetch(BASE + o.repo + ruta, {method: metodo, headers: h, cache: 'no-store', body: cuerpo ? JSON.stringify(cuerpo) : undefined}); }
    catch (x) { throw falla('No hay conexión con GitHub. Tus cambios siguen aquí: vuelve a intentar.', 'red'); }
    if (r.status === 401) throw falla('GitHub no reconoce el permiso: está mal copiado, venció o fue revocado. Crea uno nuevo en Ajustes → Administradores y GitHub.', 'permiso');
    if (r.status === 403 || r.status === 404) throw falla('GitHub no aceptó el permiso. Revisa que sea para este repositorio y que tenga «Contents: Read and write».', 'permiso');
    if (r.status === 409 || r.status === 422) throw falla('GitHub no pudo unir el cambio.', 'choque');
    if (!r.ok) throw falla('GitHub no respondió bien (' + r.status + '). Vuelve a intentar.', 'red');
    return crudo ? r.text() : r.json();
  }
  /** Identificador que Git le da a un texto; sirve para saber si alguien publicó algo entremedio. */
  async function sha(texto) {
    var t = new TextEncoder(), c = t.encode(texto), a = t.encode('blob ' + c.length + '\0'), b = new Uint8Array(a.length + c.length); b.set(a); b.set(c, a.length);
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-1', b)), function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
  }
  async function leer(o, archivo) { return pedir(o, 'GET', '/contents/' + archivo + '?ref=' + o.rama, null, true); }
  /** archivos: {ruta: texto}. vigila: {ruta, sha} del archivo que no debe haber cambiado. */
  async function publicar(o, archivos, vigila, mensaje, otra) {
    var punta = (await pedir(o, 'GET', '/git/ref/heads/' + o.rama)).object.sha, base = (await pedir(o, 'GET', '/git/commits/' + punta)).tree.sha;
    var carpeta = vigila.ruta.replace(/\/[^/]*$/, ''), hay = (await pedir(o, 'GET', '/contents/' + carpeta + '?ref=' + punta)).filter(function (x) { return x.path === vigila.ruta; })[0];
    if (hay && hay.sha !== vigila.sha) throw falla('Otra persona publicó cambios mientras trabajabas. Sal y vuelve a entrar para traerlos.', 'otro');
    var hojas = [];
    for (var ruta of Object.keys(archivos)) hojas.push({path: ruta, mode: '100644', type: 'blob', sha: (await pedir(o, 'POST', '/git/blobs', {content: archivos[ruta], encoding: 'utf-8'})).sha});
    var arbol = await pedir(o, 'POST', '/git/trees', {base_tree: base, tree: hojas}), cambio = await pedir(o, 'POST', '/git/commits', {message: mensaje, tree: arbol.sha, parents: [punta]});
    try { await pedir(o, 'PATCH', '/git/refs/heads/' + o.rama, {sha: cambio.sha, force: false}); }
    catch (x) { if (x.clase === 'choque' && !otra) return publicar(o, archivos, vigila, mensaje, true); throw x; }
    return hojas.filter(function (h) { return h.path === vigila.ruta; })[0].sha;
  }
  return {sha: sha, leer: leer, publicar: publicar};
})();
if (typeof module !== 'undefined') module.exports = Repositorio;
