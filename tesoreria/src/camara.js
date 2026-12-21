/** Cámara guiada: muestra un marco, avisa si falta luz o está borrosa y revisa la foto antes de aceptarla. */
var Camara = (function () {
  'use strict';
  var LADO = 1900, dlg, video, pista, timer, terminar;

  /** Mide luz y nitidez sobre una copia pequeña en grises. */
  function medir(fuente, w, h) {
    var a = 420, b = Math.max(1, Math.round(a * h / w)), c = document.createElement('canvas'), x = c.getContext('2d', {willReadFrequently: true});
    c.width = a; c.height = b; x.drawImage(fuente, 0, 0, a, b);
    var d = x.getImageData(0, 0, a, b).data, g = new Float32Array(a * b), suma = 0, claros = 0, i, s = 0, s2 = 0, n = 0;
    for (i = 0; i < g.length; i++) { g[i] = .299 * d[i * 4] + .587 * d[i * 4 + 1] + .114 * d[i * 4 + 2]; suma += g[i]; if (g[i] > 252) claros++; }
    for (var y = 1; y < b - 1; y++) for (var z = 1; z < a - 1; z++) { i = y * a + z; var l = g[i - 1] + g[i + 1] + g[i - a] + g[i + a] - 4 * g[i]; s += l; s2 += l * l; n++; }
    var luz = suma / g.length, nitidez = s2 / n - Math.pow(s / n, 2), quemado = claros / g.length;
    if (luz < 55) return {bien: false, texto: 'Falta luz', ayuda: 'Acércate a una ventana o enciende la luz.', luz: luz, nitidez: nitidez};
    if (nitidez < 45) return {bien: false, texto: 'Se ve borrosa', ayuda: 'Afirma el teléfono y espera a que enfoque.', luz: luz, nitidez: nitidez};
    if (quemado > .55 && luz > 235) return {bien: false, texto: 'Hay mucho reflejo', ayuda: 'Inclina un poco el teléfono para evitar el brillo.', luz: luz, nitidez: nitidez};
    return {bien: true, texto: 'Se ve bien', ayuda: 'Comprueba que se lean el número, la fecha y el total.', luz: luz, nitidez: nitidez};
  }
  function apagar() {
    clearInterval(timer); if (video && video.srcObject) video.srcObject.getTracks().forEach(function (t) { t.stop(); });
    video = pista = null; if (dlg.open) dlg.close(); dlg.innerHTML = '';
  }
  function fin(v) { var f = terminar; terminar = null; apagar(); if (f) f(v); }
  function reducir(fuente, w, h) {
    var k = Math.min(1, LADO / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
    var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(fuente, 0, 0, c.width, c.height); return c;
  }
  /** Recorta a lo que la persona ve en pantalla: el video llena la vista y sobra por los lados. */
  function visible(v) {
    var k = Math.max(v.clientWidth / v.videoWidth, v.clientHeight / v.videoHeight), w = v.clientWidth / k, h = v.clientHeight / k, c = document.createElement('canvas');
    c.width = Math.round(w); c.height = Math.round(h); c.getContext('2d').drawImage(v, (v.videoWidth - w) / 2, (v.videoHeight - h) / 2, w, h, 0, 0, c.width, c.height);
    return reducir(c, c.width, c.height);
  }
  function revisar(lienzo, repetir) {
    var r = medir(lienzo, lienzo.width, lienzo.height), url = lienzo.toDataURL('image/jpeg', .86);
    clearInterval(timer); if (video && video.srcObject) video.srcObject.getTracks().forEach(function (t) { t.stop(); });
    dlg.innerHTML = '<div class="rev"><img alt="Foto tomada"><div class="pila"><div><h3></h3><p></p></div><div class="fila"><button type="button" class="btn" data-c="otra">Repetir foto</button><button type="button" class="btn p" data-c="usar"></button></div></div></div>';
    dlg.querySelector('img').src = url; dlg.querySelector('h3').textContent = r.texto; dlg.querySelector('p').textContent = r.ayuda;
    var usar = dlg.querySelector('[data-c=usar]'); usar.textContent = r.bien ? 'Usar esta foto' : 'Usar igual, se alcanza a leer';
    if (!r.bien) usar.classList.remove('p'), dlg.querySelector('[data-c=otra]').classList.add('p');
    usar.onclick = function () { fin({base64: url.split(',')[1], mime: 'image/jpeg', vista: url, bien: r.bien, texto: r.texto}); };
    dlg.querySelector('[data-c=otra]').onclick = repetir; if (!dlg.open) dlg.showModal();
  }
  function elegir(conCamara) {
    var i = document.createElement('input'); i.type = 'file'; i.accept = conCamara ? 'image/*' : 'image/*,application/pdf'; if (conCamara) i.capture = 'environment';
    i.onchange = function () { if (i.files[0]) leer(i.files[0], function () { elegir(conCamara); }); };
    i.oncancel = function () { if (!dlg.open || !video) fin(null); };
    i.click();
  }
  function leer(f, repetir) {
    if (f.size > 10 * 1024 * 1024 && f.type === 'application/pdf') return fin({error: 'El PDF supera los 10 MB.'});
    if (f.type === 'application/pdf') { var l = new FileReader(); l.onload = function () { fin({base64: String(l.result).split(',')[1], mime: f.type, vista: '', bien: true, texto: f.name}); }; return l.readAsDataURL(f); }
    var im = new Image(), u = URL.createObjectURL(f);
    im.onload = function () { URL.revokeObjectURL(u); revisar(reducir(im, im.naturalWidth, im.naturalHeight), repetir); };
    im.onerror = function () { URL.revokeObjectURL(u); fin({error: 'No se pudo abrir esa imagen. Usa una foto JPG o PNG.'}); };
    im.src = u;
  }
  async function encender() {
    dlg.innerHTML = '<div class="vis"><video playsinline muted autoplay></video><div class="marco"></div><div class="guia"><span>Buscando la boleta…</span><small>Boleta estirada, completa dentro del marco y sin sombras.</small></div><div class="pie"><button type="button" class="btn" data-c="archivo">Elegir archivo</button><button type="button" class="disparo" aria-label="Sacar la foto"></button><button type="button" class="btn" data-c="cerrar">Cancelar</button></div></div>';
    video = dlg.querySelector('video');
    dlg.querySelector('[data-c=cerrar]').onclick = function () { fin(null); };
    dlg.querySelector('[data-c=archivo]').onclick = function () { elegir(false); };
    if (!dlg.open) dlg.showModal();
    var flujo = await navigator.mediaDevices.getUserMedia({video: {facingMode: {ideal: 'environment'}, width: {ideal: 2560}, height: {ideal: 1440}}, audio: false});
    if (!terminar || !video) return flujo.getTracks().forEach(function (t) { t.stop(); });
    video.srcObject = flujo; pista = flujo.getVideoTracks()[0]; await video.play();
    var guia = dlg.querySelector('.guia span'), marco = dlg.querySelector('.marco');
    timer = setInterval(function () { if (!video || !video.videoWidth) return; var r = medir(video, video.videoWidth, video.videoHeight); guia.textContent = r.bien ? 'Bien. Saca la foto ahora.' : r.texto + '. ' + r.ayuda; marco.classList.toggle('bien', r.bien); }, 450);
    dlg.querySelector('.disparo').onclick = function () { if (video && video.videoWidth) revisar(visible(video), abrirCamara); };
  }
  function abrirCamara() {
    if (!window.isSecureContext || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || window.claude) return elegir(!window.claude);
    // Sin permiso o sin cámara: se ofrece la cámara propia del teléfono o un archivo.
    encender().catch(function () {
      clearInterval(timer);
      dlg.innerHTML = '<div class="rev"><div><h2>No pudimos abrir la cámara aquí</h2><p>Revisa el permiso de cámara del navegador o usa una de estas opciones.</p></div><div class="fila"><button type="button" class="btn p" data-c="nativa">Abrir cámara del teléfono</button><button type="button" class="btn" data-c="archivo">Elegir archivo</button><button type="button" class="btn" data-c="cerrar">Cancelar</button></div></div>';
      dlg.querySelector('[data-c=nativa]').onclick = function () { elegir(true); }; dlg.querySelector('[data-c=archivo]').onclick = function () { elegir(false); }; dlg.querySelector('[data-c=cerrar]').onclick = function () { fin(null); };
    });
  }
  return {
    abrir: function () { dlg = document.getElementById('cam'); dlg.oncancel = function (e) { e.preventDefault(); fin(null); }; return new Promise(function (r) { terminar = r; abrirCamara(); }); },
    archivo: function () { dlg = document.getElementById('cam'); return new Promise(function (r) { terminar = r; elegir(false); }); }, medir: medir
  };
})();
