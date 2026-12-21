{
  'use strict';
  const N = Nucleo, $ = s => document.querySelector(s), vista = $('#vista'), dlg = $('#dlg');
  const API = (window.TESORERIA || {}).apiUrl || '', demo = API ? null : Demo.crear();
  const e = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const S = {pub: null, anio: '', cuenta: null, admin: null, tab: 'inicio', foto: null, solicitud: '', filtro: {q: '', tipo: '', estado: '', mes: ''}, anioCuotas: '', periodo: ''};
  const guardado = {get: k => { try { return localStorage.getItem(k) || ''; } catch { return ''; } }, set: (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch { /* sin almacenamiento */ } }};
  const uuid = () => crypto.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16));

  async function pedir(op, datos = {}) {
    let r;
    if (demo) r = demo.atender({op, ...datos});
    else {
      try { r = await (await fetch(API, {method: 'POST', headers: {'Content-Type': 'text/plain;charset=utf-8'}, body: JSON.stringify({op, ...datos})})).json(); }
      catch { throw new Error('No hay conexión con Tesorería. Revisa tu internet y vuelve a intentar; no se perdió lo que escribiste.'); }
    }
    if (!r.ok) { if (r.sesion) { S.admin = null; S.token = ''; if (dlg.open) dlg.close(); pintar(); } throw new Error(r.error); }
    return r.datos;
  }
  function avisar(t) { const p = document.createElement('p'); p.textContent = t; const a = $('#aviso'); a.replaceChildren(p); try { a.hidePopover(); a.showPopover(); } catch { /* navegador sin popover */ } setTimeout(() => { p.remove(); if (!a.children.length) try { a.hidePopover(); } catch { /* nada */ } }, 5000); }
  function dialogo(titulo, html) { dlg.innerHTML = `<div class="dl"><header><h2 id="dlg-t">${e(titulo)}</h2><button type="button" class="btn ch" data-a="cerrar">Cerrar</button></header>${html}</div>`; if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; }
  const op = (v, t, sel) => `<option value="${e(v)}"${v === sel ? ' selected' : ''}>${e(t)}</option>`;
  const campo = (t, c, clase = '') => `<label class="campoF ${clase}"><span>${t}</span>${c}</label>`;
  const punto = c => `<i class="pt" style="background:var(--${c})"></i>`;
  const ESTADOS = {Aprobado: 'ok', 'En proceso': 'es', Rechazado: 'ma', Anulado: 'ma'};
  const etiqueta = s => `<span class="eti ${ESTADOS[s] || ''}">${e(s)}</span>`;
  const fechaLarga = f => `${Number(f.slice(8, 10))} de ${N.nombreMes(f).replace(' ', ' de ')}`;

  // ---------- Cuentas públicas ----------
  function verCuentas() {
    const p = S.pub, a = p.anios.find(x => x.anio === S.anio) || p.anios[0], res = a.ingresos - a.egresos;
    S.anio = a.anio;
    const barras = (tipo, c) => { const l = a.conceptos.filter(x => x.tipo === tipo), mx = Math.max(1, ...a.conceptos.map(x => x.total)); return l.length ? `<div class="hb">${l.map(x => `<div><span>${e(x.nombre)}</span><b>${N.pesos(x.total)}</b><i style="width:${x.total / mx * 100}%;background:var(--${c})"></i></div>`).join('')}</div>` : '<p>Sin movimientos.</p>'; };
    const cu = N.MESES.map((m, i) => ({m, d: p.cuotas.find(c => c.mes === `${a.anio}-${String(i + 1).padStart(2, '0')}`)}));
    return `<section class="portada"><div class="campo"><h1>En caja hay</h1><div class="num">${N.pesos(p.saldo)}</div><p>Al ${fechaLarga(p.hoy)}: ${N.pesos(p.banco)} en el banco y ${N.pesos(p.efectivo)} en efectivo.</p></div>
      <div class="graf"><div class="fila entre"><h2>${e(a.anio)}: ${res >= 0 ? 'entró' : 'salió'} ${N.pesos(Math.abs(res))} más de lo que ${res >= 0 ? 'salió' : 'entró'}</h2><div class="seg" role="group" aria-label="Año">${p.anios.map(x => `<button type="button" data-a="anio" data-v="${e(x.anio)}" aria-pressed="${x === a}">${e(x.anio)}</button>`).join('')}</div></div>
      <p class="clave" style="margin-top:12px"><span>${punto('entra')}Ingresos ${N.pesos(a.ingresos)}</span><span>${punto('sale')}Egresos ${N.pesos(a.egresos)}</span></p><svg class="barras" id="graf" role="img" aria-label="Ingresos y egresos por mes de ${e(a.anio)}"></svg></div></section>
    <section class="banda sua"><div class="in dos"><div><h2>De dónde entró</h2>${barras('Ingreso', 'entra')}</div><div><h2>En qué se gastó</h2>${barras('Egreso', 'sale')}</div></div></section>
    <section class="banda"><div class="in pila"><h2>Resultado de cada actividad</h2>${a.actividades.length ? `<table><thead><tr><th>Actividad</th><th class="n">Ingresos</th><th class="n">Egresos</th><th class="n">Resultado</th></tr></thead><tbody>${a.actividades.map(x => `<tr><td><b>${e(x.nombre)}</b></td><td class="n">${N.pesos(x.ingresos)}</td><td class="n">${N.pesos(x.egresos)}</td><td class="n ${x.ingresos >= x.egresos ? 'pos' : 'neg'}">${N.pesos(x.ingresos - x.egresos)}</td></tr>`).join('')}</tbody></table>` : '<p>Sin actividades este año.</p>'}</div></section>
    <section class="banda sua"><div class="in dos"><div><h2>${p.alDia} de ${p.obligados} voluntarios tienen sus cuotas al día</h2><p>Porcentaje de cuotas pagadas por mes en ${e(a.anio)}. Los nombres solo los ve Tesorería.</p><div class="col12">${cu.map(({m, d}) => { const q = d && d.total ? Math.round(d.pagadas / d.total * 100) : null; return `<div>${q === null ? '' : q + '%'}<i style="height:${q === null ? 0 : q}%"></i>${m.slice(0, 3)}</div>`; }).join('')}</div></div>
      <div><h2>Gastos más grandes de ${e(a.anio)}</h2><table style="margin-top:14px"><thead><tr><th>Gasto</th><th>Respaldo</th><th class="n">Monto</th></tr></thead><tbody>${a.gastos.map(g => `<tr><td>${e(g.concepto)}<br><small>${e([g.actividad, N.fechaTexto(g.fecha)].filter(Boolean).join(' · '))}</small></td><td>${g.respaldo ? '<span class="eti ok">Con foto</span>' : '<span class="eti ma">Sin foto</span>'}</td><td class="n">${N.pesos(g.monto)}</td></tr>`).join('') || '<tr><td>Sin gastos</td><td></td><td></td></tr>'}</tbody></table></div></div></section>`;
  }
  function dibujar() {
    const svg = $('#graf'); if (!svg || !S.pub) return;
    const a = S.pub.anios.find(x => x.anio === S.anio), W = svg.clientWidth, H = svg.clientHeight, L = 52, B = 26, T = 10; if (!W) return;
    const d = N.MESES.map((m, i) => a.meses.find(x => x.mes === `${a.anio}-${String(i + 1).padStart(2, '0')}`) || {ingresos: 0, egresos: 0});
    const max = Math.max(1, ...d.flatMap(x => [x.ingresos, x.egresos])), base = 10 ** Math.floor(Math.log10(max / 3)), paso = [1, 2, 5, 10].map(x => x * base).find(x => max / x <= 4), tope = Math.ceil(max / paso) * paso;
    const y = v => H - B - v / tope * (H - B - T), g = (W - L) / 12, w = Math.min(20, (g - 6) / 2);
    const barra = (x, v, c) => { if (!v) return ''; const h = Math.max(2, H - B - y(v)), r = Math.min(4, w / 2, h); return `<path fill="var(--${c})" d="M${x} ${H - B}v${-(h - r)}q0 ${-r} ${r} ${-r}h${w - 2 * r}q${r} 0 ${r} ${r}v${h - r}z"/>`; };
    let s = ''; for (let v = 0; v <= tope; v += paso) s += `<line x1="${L}" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="var(--linea)"/><text x="${L - 8}" y="${y(v) + 5}" text-anchor="end">${v >= 1e6 ? (v / 1e6).toLocaleString('es-CL') + ' M' : v ? Math.round(v / 1000) + ' mil' : 0}</text>`;
    d.forEach((x, i) => { const cx = L + g * (i + .5); s += barra(cx - w - 1, x.ingresos, 'entra') + barra(cx + 1, x.egresos, 'sale') + `<text x="${cx}" y="${H - 6}" text-anchor="middle">${W < 460 ? N.MESES[i][0].toUpperCase() : N.MESES[i].slice(0, 3)}</text><rect data-m="${i}" x="${L + g * i}" y="0" width="${g}" height="${H}" fill="transparent"/>`; });
    svg.innerHTML = s;
    const tip = $('.tip') || document.body.appendChild(Object.assign(document.createElement('div'), {className: 'tip', hidden: true}));
    svg.onpointermove = ev => { const i = ev.target.dataset?.m; if (i === undefined) return void (tip.hidden = true); tip.innerHTML = `<b>${N.MESES[i]}</b><br>Ingresos ${N.pesos(d[i].ingresos)}<br>Egresos ${N.pesos(d[i].egresos)}`; tip.hidden = false; tip.style.left = Math.min(ev.clientX + 12, innerWidth - tip.offsetWidth - 8) + 'px'; tip.style.top = ev.clientY + 14 + 'px'; };
    svg.onpointerleave = () => { tip.hidden = true; };
  }
  const ro = new ResizeObserver(dibujar);

  // ---------- Mi cuenta ----------
  function verCuenta() {
    const c = S.cuenta;
    if (!c) return `<section class="banda"><form class="entrar" data-f="codigo"><h1>Mi cuenta</h1><p>Escribe tu código personal para ver tus cuotas, informar un pago o rendir una compra.</p>${campo('Código personal', '<input id="codigo" name="codigo" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="Ej. K7MP-4XQ2" required>')}<label class="fila"><input type="checkbox" name="recordar" id="recordar" checked> Recordarme en este teléfono</label><div class="error" hidden></div><button class="btn p">Entrar</button><small>¿No tienes código? Pídeselo al tesorero.</small></form></section>`;
    const q = c.cuotas, n = q.atrasados.length, meses = Object.keys(q.mes).sort().slice(-14);
    const est = q.valor <= 0 ? ['', 'Estás exento de cuota', 'No tienes pagos pendientes.'] : q.alerta ? ['ma', `Debes ${N.plural(n, 'mes', 'meses')} de cuota: ${N.pesos(q.deuda)}`, `Llegaste al límite de ${N.plural(c.mesesAlerta, 'mes', 'meses')} del reglamento. Regulariza tu pago o habla con Tesorería.`] :
      n ? ['es', `Debes ${N.plural(n, 'mes', 'meses')} de cuota: ${N.pesos(q.deuda)}`, 'Ponte al día antes de llegar al límite del reglamento.'] : q.enProceso ? ['es', 'Tu pago está en proceso', 'Quedarás al día cuando Tesorería lo confirme.'] : ['', 'Estás al día', q.debeActual ? `Queda por pagar la cuota de este mes: ${N.pesos(q.valor)}.` : 'También pagaste la cuota de este mes.'];
    return `<section class="banda"><div class="in pila" style="gap:28px"><div class="fila entre"><h1>Hola, ${e(c.nombre.split(' ')[0])}</h1><button type="button" class="enlace" data-a="salir-cuenta">Salir</button></div>
      <div class="estado ${est[0]}"><h2>${est[1]}</h2><p>${est[2]}</p></div>
      <div class="acc"><button type="button" data-a="nuevo" data-v="cuota"><svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 2v5M16 2v5M9 16l2 2 4-4"/></svg><b>Pagar cuotas</b><span>Transferencia o efectivo</span></button>
        <button type="button" data-a="nuevo" data-v="pago"><svg viewBox="0 0 24 24"><path d="M3 8a2 2 0 0 0 0 4v6h18v-6a2 2 0 0 1 0-4V4H3zM14 4v14"/></svg><b>Pagar otra cosa</b><span>Cena, talonario, bingo, aporte</span></button>
        <button type="button" data-a="nuevo" data-v="compra"><svg viewBox="0 0 24 24"><path d="M4 8h4l2-3h4l2 3h4v12H4z"/><circle cx="12" cy="14" r="3.5"/></svg><b>Rendir una compra</b><span>Con foto de la boleta</span></button></div>
      ${meses.length ? `<div class="pila"><h2>Mis cuotas</h2><div class="meses">${meses.map(m => `<div class="${q.mes[m].replace(' ', '-')}">${N.nombreMes(m, true)}<small>${{pagado: 'Pagada', proceso: 'En proceso', atrasado: 'Atrasada', 'por pagar': 'Por pagar'}[q.mes[m]]}</small></div>`).join('')}</div></div>` : ''}
      <div class="pila"><h2>Mis envíos y comprobantes</h2>${c.movimientos.slice(0, S.todos ? 60 : 5).map(tarjetaMia).join('') || '<p>Todavía no has enviado nada.</p>'}${c.movimientos.length > 5 && !S.todos ? `<div><button type="button" class="btn" data-a="todos">Ver los ${c.movimientos.length}</button></div>` : ''}</div></div></section>`;
  }
  function pasos(m) {
    const ef = m.medio === 'Efectivo' && m.tipo === 'Ingreso', malo = m.estado === 'Rechazado' || m.estado === 'Anulado', ok = m.estado === 'Aprobado';
    return `<ol class="pasos"><li class="h">${ef ? 'Informaste la entrega' : 'Enviado'}</li>${malo ? `<li class="x">${m.estado}</li>` : `<li class="${ok ? 'h' : ''}">${ef ? (ok ? 'Dinero recibido por ' : 'Falta que confirme el ') + (m.caja === 'Efectivo protesorero' ? 'protesorero' : 'tesorero') : ok ? 'Validado por Tesorería' : 'En revisión'}</li><li class="${ok ? 'h' : ''}">${ok ? 'Comprobante ' + e(m.folio) : 'Comprobante'}</li>`}</ol>`;
  }
  function tarjetaMia(m) {
    return `<article class="ficha"><div class="fila entre"><div><b>${e([m.concepto, m.actividad].filter(Boolean).join(' · '))}</b><br><small>${m.tipo === 'Egreso' ? 'Compra' : 'Pago'} del ${N.fechaTexto(m.fecha)}${m.meses ? ' · ' + m.meses.split(',').map(x => N.nombreMes(x, true)).join(', ') : ''}${m.documento ? ' · Boleta N.º ' + e(m.documento) : ''}</small></div><span class="m">${N.pesos(m.monto)}</span></div>${pasos(m)}${m.nota && m.estado !== 'Aprobado' ? `<p><b>Motivo:</b> ${e(m.nota)}</p>` : ''}${m.comprobante ? `<div><button type="button" class="btn ch" data-a="mi-comprobante" data-v="${e(m.id)}">Ver comprobante</button></div>` : ''}</article>`;
  }

  // ---------- Formularios ----------
  function cajaFoto(obligatoria, texto) {
    const f = S.foto;
    return `<div class="todo" id="caja-foto">${f ? `<div class="foto">${f.vista ? `<img src="${f.vista}" alt="Foto elegida">` : '<b>PDF</b>'}<div class="pila" style="gap:8px"><b>${e(f.texto)}</b><div class="fila"><button type="button" class="btn ch" data-a="foto">Cambiar foto</button></div></div></div>` :
      `<div class="foto vacia"><div><b>${texto}${obligatoria ? '' : ' (opcional)'}</b><br><small>Boleta estirada, con buena luz y completa dentro del marco.</small></div><div class="fila"><button type="button" class="btn p" data-a="foto">Sacar foto</button><button type="button" class="btn" data-a="archivo">Elegir archivo</button></div></div>`}</div>`;
  }
  function opcionesMes(q, desde, hoy) {
    const act = hoy.slice(0, 7), l = q.atrasados.concat(q.debeActual ? [act] : []);
    for (let i = 1; i <= 6; i++) { const m = N.sumarMes(act, i); if (!q.mes[m] && m >= desde) l.push(m); }
    return `<div class="meses">${l.map(m => `<label class="${q.mes[m] === 'atrasado' ? 'atrasado' : ''}"><input type="checkbox" name="meses" value="${m}"${q.mes[m] === 'atrasado' ? ' checked' : ''}> <span>${N.nombreMes(m, true)}<small>${q.mes[m] === 'atrasado' ? 'Atrasada' : m === act ? 'Este mes' : 'Adelantada'}</small></span></label>`).join('')}</div>`;
  }
  function formEnviar(clase) {
    const c = S.cuenta; S.foto = null; S.solicitud = uuid(); S.clase = clase;
    if (clase === 'cuota' && c.cuotas.valor <= 0) return avisar('No tienes cuota asignada.');
    const tipo = clase === 'compra' ? 'Egreso' : 'Ingreso', conc = c.conceptos.filter(x => x.tipo === tipo && x.id !== N.CUOTAS);
    const medio = `<fieldset class="todo campoF" style="border:0;padding:0;margin:0"><span>¿Cómo pagaste?</span><div class="op"><label><input type="radio" name="medio" value="Transferencia" checked> Transferencia</label><label><input type="radio" name="medio" value="Efectivo"> En efectivo</label></div></fieldset>
      <div class="todo pila" id="efectivo" hidden>${campo('¿A quién se lo entregaste?', `<select name="recibe" id="f-recibe">${op('tesorero', 'Tesorero' + (c.tesorero !== 'Tesorero' ? ' · ' + c.tesorero : ''))}${op('protesorero', 'Protesorero' + (c.protesorero !== 'Protesorero' ? ' · ' + c.protesorero : ''))}</select>`)}<p><small>Quedará «en proceso» hasta que esa persona confirme que recibió el dinero. Ahí se emite tu comprobante.</small></p></div>`;
    const resto = campo('Fecha', `<input type="date" id="f-fecha" name="fecha" max="${c.hoy}" value="${clase === 'compra' ? '' : c.hoy}" required>`);
    const comun = campo('Concepto', `<select name="concepto" id="f-concepto" required>${op('', 'Elige…')}${conc.map(x => op(x.id, x.nombre)).join('')}</select>`) + campo('Actividad (si corresponde)', `<select name="actividad" id="f-actividad">${op('', 'Ninguna')}${c.actividades.slice().reverse().map(x => op(x.id, x.nombre)).join('')}</select>`) + campo('Monto total', '<input name="monto" id="f-monto" inputmode="numeric" placeholder="Ej. 15990" required>');
    dialogo({cuota: 'Pagar cuotas', pago: 'Pagar otra cosa', compra: 'Rendir una compra'}[clase], `<form class="pila" data-f="enviar" novalidate><div class="formu">
      ${clase === 'cuota' ? `<div class="todo pila"><b>¿Qué meses pagas?</b>${opcionesMes(c.cuotas, c.desde, c.hoy)}<h3 id="total-cuota"></h3></div>${medio}${cajaFoto(true, 'Foto o captura de la transferencia')}${resto}` : clase === 'pago' ? comun + resto + medio + cajaFoto(true, 'Foto o captura de la transferencia') : cajaFoto(true, 'Foto de la boleta') + campo('Número de boleta', '<input name="documento" id="f-documento" placeholder="Ej. 0012345" maxlength="40" required>') + resto + comun}
      ${campo('Detalle (opcional)', '<textarea name="detalle" id="f-detalle" maxlength="300"></textarea>', 'todo')}</div><div class="error" hidden></div><button class="btn p">Enviar a Tesorería</button></form>`);
    sumarCuotas();
  }
  function sumarCuotas() {
    const t = $('#total-cuota'); if (!t) return;
    const n = dlg.querySelectorAll('[name=meses]:checked').length, v = S.valorCuota ?? S.cuenta?.cuotas.valor ?? 0; t.textContent = n ? `Total: ${N.pesos(n * v)}` : 'Elige al menos un mes';
  }
  function repintarFoto() { const c = $('#caja-foto'); if (!c) return; const f = dlg.querySelector('form'), ef = f.querySelector('[name=medio]:checked')?.value === 'Efectivo'; c.outerHTML = cajaFoto(!ef && f.dataset.f !== 'registrar', S.clase === 'compra' ? 'Foto de la boleta' : f.dataset.f === 'registrar' ? 'Foto del respaldo' : ef ? 'Foto del recibo físico, si te dieron uno' : 'Foto o captura de la transferencia'); }

  // ---------- Comprobante ----------
  const htmlComp = c => `<div class="comp"><span class="c">${e(c.compania)}</span><h2>${e(c.titulo)}</h2><span>N.º ${e(c.folio)}</span><span class="v">${e(c.monto)}</span><span>Son ${e(c.palabras)}</span><dl>${c.filas.map(f => `<dt>${e(f[0])}</dt><dd>${e(f[1])}</dd>`).join('')}</dl><div class="firmas"><span>Firma Tesorería</span><span>Firma quien entrega o recibe</span></div></div>`;
  function verComprobante(c) {
    S.comp = c;
    dialogo('Comprobante', `${htmlComp(c)}<div class="fila"><button type="button" class="btn p" data-a="comp-imagen">${navigator.canShare && !window.claude ? 'Compartir imagen' : 'Descargar imagen'}</button>${window.claude ? '' : '<button type="button" class="btn" data-a="comp-imprimir">Imprimir o guardar PDF</button>'}</div><small>Digital para enviar por WhatsApp o impreso con espacio para las firmas.</small>`);
  }
  async function guardarArchivo(nombre, datos, mime) {
    const blob = new Blob([datos], {type: mime});
    if (window.claude) { const d = await window.claude.use('downloads'); if (!d) throw new Error('La descarga no está disponible en esta vista.'); try { await d.save({filename: nombre, data: blob}); } catch { /* la persona canceló */ } return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nombre; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  async function compartirComp() {
    const c = S.comp, k = document.createElement('canvas'), x = k.getContext('2d'), W = 1080; k.width = W; k.height = 2200; await document.fonts?.ready;
    const F = (p, t, f = 'Barlow') => { x.font = `${p} ${t}px ${f}, Arial, sans-serif`; };
    x.fillStyle = '#fff'; x.fillRect(0, 0, W, k.height); x.fillStyle = '#a3161e'; x.fillRect(0, 0, W, 150); x.fillStyle = '#fff'; F(600, 42); x.fillText(c.compania, 64, 92, W - 128);
    x.fillStyle = '#1f1a17'; F(700, 72, '"Barlow Condensed"'); x.fillText(c.titulo, 64, 250); F(500, 38); x.fillText('N.º ' + c.folio, 64, 308); F(700, 150, '"Barlow Condensed"'); x.fillText(c.monto, 64, 480);
    let y = 540; const parrafo = (t, px, ancho, alto) => { let l = ''; for (const w of t.split(' ')) { if (x.measureText(l + w).width > ancho && l) { x.fillText(l.trim(), px, y); y += alto; l = ''; } l += w + ' '; } x.fillText(l.trim(), px, y); y += alto; };
    F(400, 36); parrafo('Son ' + c.palabras, 64, W - 128, 46); y += 30;
    for (const [a, b] of c.filas) { x.fillStyle = '#dcd3cc'; x.fillRect(64, y - 38, W - 128, 2); y += 14; x.fillStyle = '#645b55'; F(400, 34); x.fillText(a, 64, y); x.fillStyle = '#1f1a17'; F(500, 36); parrafo(b, 390, W - 454, 46); y += 24; }
    const r = document.createElement('canvas'); r.width = W; r.height = y + 20; r.getContext('2d').drawImage(k, 0, 0);
    const blob = await new Promise(f => r.toBlob(f, 'image/png')), arch = new File([blob], c.folio + '.png', {type: 'image/png'});
    if (!window.claude && navigator.canShare?.({files: [arch]})) { try { await navigator.share({files: [arch], title: c.titulo + ' ' + c.folio}); return; } catch (x) { if (x.name === 'AbortError') return; } }
    await guardarArchivo(arch.name, blob, 'image/png');
  }

  // ---------- Administración ----------
  const TABS = [['inicio', 'Inicio'], ['movimientos', 'Movimientos'], ['cuotas', 'Cuotas'], ['rendicion', 'Rendición'], ['ajustes', 'Ajustes']];
  function verAdmin() {
    if (!S.admin) return `<section class="banda"><form class="entrar" data-f="clave"><h1>Administrar</h1><p>Acceso para el tesorero y el protesorero. Cada uno usa su propia clave, así queda registrado quién aprobó cada movimiento.</p>${campo('Clave', '<input type="password" id="clave" name="clave" autocomplete="current-password" required>')}<div class="error" hidden></div><button class="btn p">Entrar</button></form></section>`;
    return `<div class="tabs" role="tablist">${TABS.map(t => `<button type="button" role="tab" aria-selected="${t[0] === S.tab}" data-a="tab" data-v="${t[0]}">${t[1]}</button>`).join('')}<button type="button" data-a="salir-admin" style="margin-left:auto">Salir</button></div><section class="banda"><div class="in pila" style="gap:34px">${{inicio: admInicio, movimientos: admMovs, cuotas: admCuotas, rendicion: admRend, ajustes: admAjustes}[S.tab]()}</div></section>`;
  }
  const est = () => S.admin.estado;
  const nomC = m => N.nombreDe(est().Conceptos, m.concepto) || m.tipo, nomA = m => N.nombreDe(est().Actividades, m.actividad);
  const nuevos = '<div class="fila"><button type="button" class="btn p" data-a="registrar" data-v="Ingreso">Nuevo ingreso</button><button type="button" class="btn p" data-a="registrar" data-v="Egreso">Nuevo egreso</button><button type="button" class="btn" data-a="registrar" data-v="Traspaso">Traspaso entre cajas</button></div>';
  function admInicio() {
    const E = est(), s = N.cajas(E), pen = E.Movimientos.filter(m => m.estado === 'En proceso').sort((a, b) => a.creado < b.creado ? -1 : 1), al = N.alertas(E, S.admin.hoy), rep = N.repetidas(E);
    return `<div class="fila entre"><h1>${pen.length ? N.plural(pen.length, 'envío espera', 'envíos esperan') + ' tu aprobación' : 'No hay envíos por aprobar'}</h1>${nuevos}</div>
      <div class="cajas"><div class="t"><small>Total en caja</small><b>${N.pesos(N.total(s))}</b></div>${N.CAJAS.map(c => `<div><small>${c}</small><b>${N.pesos(s[c])}</b></div>`).join('')}</div>
      ${pen.length ? `<div class="dos" style="gap:16px">${pen.map(m => { const ef = m.medio === 'Efectivo', d = rep.find(r => r.id === m.id); return `<article class="ficha"><div class="fila entre"><div><b>${e(m.persona)}</b><br><small>${ef ? 'Dice que entregó efectivo al ' + (m.caja === 'Efectivo protesorero' ? 'protesorero' : 'tesorero') : m.tipo === 'Egreso' ? 'Pide reembolso de una compra' : 'Informó una transferencia'} · ${N.fechaTexto(m.creado)}</small></div><span class="m">${N.pesos(m.monto)}</span></div>
        <p>${e([nomC(m), nomA(m), m.meses && m.meses.split(',').map(x => N.nombreMes(x, true)).join(', '), m.documento && 'Boleta N.º ' + m.documento].filter(Boolean).join(' · '))}${m.detalle ? `<br><small>${e(m.detalle)}</small>` : ''}</p>${d ? '<p class="error">Otra boleta tiene el mismo número y monto. Compara las fotos.</p>' : ''}
        <div class="fila">${m.respaldo ? `<button type="button" class="btn ch" data-a="foto-ver" data-v="${e(m.id)}">Ver foto</button>` : ''}<button type="button" class="btn ch p" data-a="aprobar" data-v="${e(m.id)}">${ef ? 'Recibí el efectivo' : 'Aprobar'}</button><button type="button" class="btn ch" data-a="rechazar" data-v="${e(m.id)}">Rechazar</button></div></article>`; }).join('')}</div>` : ''}
      <div><h2>${al.length ? N.plural(al.length, 'alerta', 'alertas') : 'Sin alertas'}</h2><ul class="aler">${al.map(a => `<li><span class="eti ${a.nivel === 'grave' ? 'ma' : a.nivel === 'media' ? 'es' : ''}">${{grave: 'Urgente', media: 'Revisar', leve: 'Aviso'}[a.nivel]}</span><div><b>${e(a.titulo)}</b><p>${e(a.detalle)}</p></div>${a.clase === 'reglamento' ? `<button type="button" class="btn ch" data-a="cobrar" data-v="${e(a.ref)}">Cobrar</button>` : /repetida|respaldo|efectivo/.test(a.clase) ? `<button type="button" class="btn ch" data-a="ver" data-v="${e(a.ref)}">Revisar</button>` : a.clase === 'cuotas' ? '<button type="button" class="btn ch" data-a="tab" data-v="cuotas">Ver cuotas</button>' : ''}</li>`).join('')}</ul></div>`;
  }
  function listaMovs() {
    const f = S.filtro, q = f.q.toLowerCase(), l = est().Movimientos.filter(m => (!f.tipo || m.tipo === f.tipo) && (!f.estado || m.estado === f.estado) && (!f.mes || m.fecha.startsWith(f.mes)) && (!q || [m.folio, m.persona, m.detalle, m.documento, nomC(m), nomA(m), m.monto].join(' ').toLowerCase().includes(q))).sort((a, b) => a.fecha === b.fecha ? (a.creado < b.creado ? 1 : -1) : a.fecha < b.fecha ? 1 : -1);
    const suma = t => l.filter(m => m.tipo === t && m.estado === 'Aprobado').reduce((a, m) => a + m.monto, 0), max = S.max || 60;
    return `<p><b>${N.plural(l.length, 'movimiento', 'movimientos')}</b> · Ingresos ${N.pesos(suma('Ingreso'))} · Egresos ${N.pesos(suma('Egreso'))}</p><table class="stack"><thead><tr><th>Fecha</th><th>Folio</th><th>Concepto</th><th>Persona o detalle</th><th>Caja</th><th class="n">Monto</th><th>Estado</th><th></th></tr></thead><tbody>${l.slice(0, max).map(m => `<tr><td data-l="Fecha">${N.fechaTexto(m.fecha)}</td><td data-l="Folio">${e(m.folio || '—')}</td><td data-l="Concepto">${e(nomC(m))}${m.actividad ? `<br><small>${e(nomA(m))}</small>` : ''}</td><td data-l="Persona">${e(m.persona || m.detalle)}</td><td data-l="Caja">${e(m.tipo === 'Traspaso' ? m.caja + ' → ' + m.cajaDestino : m.caja)}</td><td data-l="Monto" class="n ${m.tipo === 'Ingreso' ? 'pos' : m.tipo === 'Egreso' ? 'neg' : ''}">${m.tipo === 'Egreso' ? '-' : ''}${N.pesos(m.monto)}</td><td data-l="Estado">${etiqueta(m.estado)}</td><td data-l="Detalle"><button type="button" class="btn ch" data-a="ver" data-v="${e(m.id)}">Ver</button></td></tr>`).join('')}</tbody></table>${l.length > max ? '<div><button type="button" class="btn" data-a="mas">Mostrar más</button></div>' : ''}`;
  }
  function admMovs() {
    const f = S.filtro, ms = [...new Set(est().Movimientos.map(m => m.fecha.slice(0, 7)))].sort().reverse();
    return `<div class="fila entre"><h1>Movimientos</h1>${nuevos}</div><form class="formu" data-f="nada">${campo('Buscar', `<input type="search" id="q" value="${e(f.q)}" placeholder="Nombre, boleta, folio…">`)}${campo('Mes', `<select id="fm">${op('', 'Todos')}${ms.map(m => op(m, N.nombreMes(m), f.mes)).join('')}</select>`)}${campo('Tipo', `<select id="ft">${op('', 'Todos')}${['Ingreso', 'Egreso', 'Traspaso', 'Saldo inicial'].map(x => op(x, x, f.tipo)).join('')}</select>`)}${campo('Estado', `<select id="fe">${op('', 'Todos')}${Object.keys(ESTADOS).map(x => op(x, x, f.estado)).join('')}</select>`)}</form><div id="lista" class="pila">${listaMovs()}</div>`;
  }
  function admCuotas() {
    const E = est(), hoy = S.admin.hoy, an = S.anioCuotas || hoy.slice(0, 4), vs = N.activos(E).map(v => ({v, c: N.cuotasDe(v, E, hoy)})).sort((a, b) => b.c.atrasados.length - a.c.atrasados.length || a.v.nombre.localeCompare(b.v.nombre)), deuda = vs.reduce((a, x) => a + x.c.deuda, 0), des = vs.map(x => x.v.desde.slice(0, 4)).sort()[0] || an, L = {pagado: 'P', proceso: 'E', atrasado: 'D', 'por pagar': '·'};
    const anios = []; for (let y = Number(des); y <= Number(hoy.slice(0, 4)); y++) anios.push(String(y));
    return `<div class="fila entre"><h1>${deuda ? 'Se deben ' + N.pesos(deuda) + ' en cuotas' : 'Todas las cuotas están al día'}</h1><div class="seg" role="group" aria-label="Año">${anios.map(y => `<button type="button" data-a="anio-cuotas" data-v="${y}" aria-pressed="${y === an}">${y}</button>`).join('')}</div></div><p>P: pagada. E: en proceso. D: debe. ·: mes en curso por pagar. Primero aparecen quienes más deben.</p>
      <div class="scroll"><table class="mat"><thead><tr><th>Voluntario</th>${N.MESES.map(m => `<th>${m.slice(0, 3)}</th>`).join('')}<th>Deuda</th><th></th></tr></thead><tbody>${vs.map(({v, c}) => `<tr><td><b>${e(v.nombre)}</b>${c.alerta ? '<br><span class="eti ma">Alerta reglamento</span>' : c.valor <= 0 ? '<br><small>Exento</small>' : ''}</td>${N.MESES.map((m, i) => { const s = c.mes[`${an}-${String(i + 1).padStart(2, '0')}`]; return `<td>${s ? `<span class="q ${s.split(' ')[0]}" title="${m}: ${s}">${L[s]}</span>` : ''}</td>`; }).join('')}<td>${c.deuda ? N.pesos(c.deuda) : '—'}</td><td>${c.atrasados.length ? `<button type="button" class="btn ch" data-a="cobrar" data-v="${e(v.id)}">Cobrar</button>` : ''}</td></tr>`).join('')}</tbody></table></div><div><button type="button" class="btn p" data-a="registrar" data-v="cuota">Registrar pago de cuota</button></div>`;
  }
  function admRend() {
    const E = est(), hoy = S.admin.hoy, ms = [...new Set(E.Movimientos.map(m => m.fecha.slice(0, 7)).concat(hoy.slice(0, 7)))].sort().reverse(), as = [...new Set(ms.map(m => m.slice(0, 4)))], p = S.periodo || hoy.slice(0, 7), r = N.resumen(E, p), ini = p.length === 4 ? p + '-01-01' : p + '-01', fin = p.length === 4 ? (Number(p) + 1) + '-01-01' : N.sumarMes(p, 1) + '-01';
    const cierre = N.total(N.cajas(E, fin)), ap = cierre - r.ingresos + r.egresos, sin = E.Movimientos.filter(m => m.estado === 'Aprobado' && m.tipo === 'Egreso' && !m.respaldo && m.fecha >= ini && m.fecha < fin).length, tabla = t => { const l = r.conceptos.filter(c => c.tipo === t); return `<div><h2>${t}s</h2><table style="margin-top:12px"><thead><tr><th>Concepto</th><th class="n">Cantidad</th><th class="n">Monto</th></tr></thead><tbody>${l.map(c => `<tr><td>${e(c.nombre)}</td><td class="n">${c.n}</td><td class="n">${N.pesos(c.total)}</td></tr>`).join('') || '<tr><td>Sin movimientos</td><td></td><td></td></tr>'}</tbody></table></div>`; };
    return `<div class="fila entre"><h1>Rendición de ${p.length === 4 ? p : N.nombreMes(p)}</h1><div class="fila"><select id="periodo" aria-label="Período" style="width:auto"><optgroup label="Año completo">${as.map(a => op(a, 'Año ' + a, p)).join('')}</optgroup><optgroup label="Mes">${ms.map(m => op(m, N.nombreMes(m), p)).join('')}</optgroup></select><button type="button" class="btn p" data-a="excel">Descargar Excel</button></div></div>
      <div class="cajas"><div><small>Saldo de apertura</small><b>${N.pesos(ap)}</b></div><div><small>Ingresos</small><b>${N.pesos(r.ingresos)}</b></div><div><small>Egresos</small><b>${N.pesos(r.egresos)}</b></div><div class="t"><small>Saldo de cierre</small><b>${N.pesos(cierre)}</b></div></div>${sin ? `<p class="error">${N.plural(sin, 'egreso no tiene', 'egresos no tienen')} foto de respaldo en este período.</p>` : ''}<div class="dos">${tabla('Ingreso')}${tabla('Egreso')}</div>
      <p>El Excel trae resumen, movimientos, cuotas por voluntario, resultado por actividad y pendientes. Con Google conectado, el día 1 de cada mes se guarda en Drive y te llega por correo.</p>`;
  }
  function admAjustes() {
    const E = est(), cfg = {}; E.Config.forEach(c => { cfg[c.clave] = c.valor; });
    const T = {compania: 'Nombre de la compañía', tesorero: 'Tesorero', protesorero: 'Protesorero', cuotaMensual: 'Cuota mensual en pesos', mesesAlerta: 'Meses atrasados para alerta', diasEfectivo: 'Días de espera del efectivo'};
    const lista = (t, cab, f) => `<div class="pila"><div class="fila entre"><h2>${t}</h2><div class="fila">${t === 'Voluntarios' ? '<button type="button" class="btn" data-a="pegar">Pegar lista</button>' : ''}<button type="button" class="btn" data-a="ficha" data-t="${t}">Agregar</button></div></div><table class="stack"><thead><tr>${cab.map(c => `<th>${c}</th>`).join('')}<th></th></tr></thead><tbody>${E[t].map(x => `<tr>${f(x).map((c, i) => `<td data-l="${cab[i]}">${c}</td>`).join('')}<td data-l="Cambiar"><button type="button" class="btn ch" data-a="ficha" data-t="${t}" data-v="${e(x.id)}">Editar</button></td></tr>`).join('')}</tbody></table></div>`;
    const act = x => N.esSi(x.activo) ? 'Activo' : '<span class="eti">Inactivo</span>';
    return `<h1>Ajustes</h1><form class="pila" data-f="config"><div class="formu">${Object.keys(T).map(k => campo(T[k], `<input name="${k}" id="c-${k}" value="${e(cfg[k])}" ${/Mensual|Alerta|Efectivo/.test(k) ? 'inputmode="numeric"' : ''} required>`)).join('')}</div><div class="error" hidden></div><div class="fila"><button class="btn p">Guardar ajustes</button><button type="button" class="btn" data-a="registrar" data-v="Saldo inicial">Cargar saldo inicial de una caja</button></div></form>
      ${lista('Voluntarios', ['Nombre', 'Código personal', 'Correo', 'Paga desde', 'Estado'], x => [`<b>${e(x.nombre)}</b>`, `<code>${e(x.codigo)}</code>`, e(x.correo || '—'), e(N.nombreMes(x.desde, true)), x.cuota === 0 || x.cuota === '0' ? 'Exento' : act(x)])}
      ${lista('Actividades', ['Nombre', 'Año', 'Estado'], x => [`<b>${e(x.nombre)}</b>`, e(x.anio), act(x)])}${lista('Conceptos', ['Nombre', 'Tipo', 'Estado'], x => [`<b>${e(x.nombre)}</b>`, e(x.tipo), act(x)])}
      <div class="pila"><h2>Últimos cambios</h2><table class="stack"><thead><tr><th>Fecha</th><th>Quién</th><th>Qué hizo</th></tr></thead><tbody>${S.admin.bitacora.slice(0, 15).map(b => `<tr><td data-l="Fecha">${N.fechaTexto(b.fecha)} ${e(b.fecha.slice(11))}</td><td data-l="Quién">${e(b.quien)}</td><td data-l="Qué hizo">${e([b.accion, b.detalle].filter(Boolean).join(': '))}</td></tr>`).join('') || '<tr><td>Todavía no hay cambios</td><td></td><td></td></tr>'}</tbody></table></div>`;
  }
  function formRegistrar(clase) {
    const E = est(), cuota = clase === 'cuota', tipo = cuota ? 'Ingreso' : clase; S.foto = null; S.solicitud = uuid(); S.clase = tipo === 'Egreso' ? 'compra' : ''; S.valorCuota = 0;
    const mia = S.admin.rol === 'Protesorero' ? 'Efectivo protesorero' : 'Efectivo tesorero', cajasOp = N.CAJAS.map(c => op(c, c, tipo === 'Traspaso' ? mia : '')).join(''), vols = N.activos(E).slice().sort((a, b) => a.nombre.localeCompare(b.nombre)).map(v => op(v.id, v.nombre)).join('');
    const con = `<label class="campoF"><span>Concepto</span><select name="concepto" id="r-concepto" required>${op('', 'Elige…')}${E.Conceptos.filter(c => c.tipo === tipo && N.esSi(c.activo)).map(c => op(c.id, c.nombre, cuota ? N.CUOTAS : '')).join('')}</select></label>`;
    dialogo({Ingreso: cuota ? 'Registrar pago de cuota' : 'Nuevo ingreso', Egreso: 'Nuevo egreso', Traspaso: 'Traspaso entre cajas', 'Saldo inicial': 'Saldo inicial'}[tipo], `<form class="pila" data-f="registrar" data-tipo="${tipo}" novalidate><div class="formu">
      ${tipo === 'Traspaso' ? campo('Sale de', `<select name="caja" id="r-caja">${cajasOp}</select>`) + campo('Entra a', `<select name="cajaDestino" id="r-destino">${cajasOp.replace(' selected', '')}</select>`) : tipo === 'Saldo inicial' ? campo('Caja', `<select name="caja" id="r-caja">${cajasOp}</select>`) :
        `${con}${campo('Actividad (si corresponde)', `<select name="actividad" id="r-actividad">${op('', 'Ninguna')}${E.Actividades.filter(a => N.esSi(a.activo)).reverse().map(a => op(a.id, a.nombre)).join('')}</select>`)}${campo(tipo === 'Ingreso' ? 'Voluntario que paga' : 'Voluntario que compró', `<select name="voluntario" id="r-voluntario">${op('', 'No es voluntario')}${vols}</select>`)}<div id="r-otra">${campo(tipo === 'Ingreso' ? 'Nombre de quien paga' : 'Proveedor o persona', '<input name="persona" id="r-persona" maxlength="140">')}</div>${campo(tipo === 'Ingreso' ? 'Entra a' : 'Sale de', `<select name="caja" id="r-caja">${cajasOp}</select>`)}`}
      <div id="r-meses" class="todo pila" hidden></div><div id="r-monto-c">${campo('Monto', '<input name="monto" id="r-monto" inputmode="numeric" placeholder="Ej. 15990">')}</div>${campo('Fecha', `<input type="date" name="fecha" id="r-fecha" max="${S.admin.hoy}" value="${S.admin.hoy}" required>`)}${tipo === 'Egreso' ? campo('Número de boleta', '<input name="documento" id="r-documento" maxlength="40">') : ''}
      ${tipo === 'Ingreso' || tipo === 'Egreso' ? cajaFoto(false, 'Foto del respaldo') : ''}${campo('Detalle (opcional)', '<textarea name="detalle" id="r-detalle" maxlength="300"></textarea>', 'todo')}</div><div class="error" hidden></div><button class="btn p">Guardar</button></form>`);
    ajustarRegistro();
  }
  function ajustarRegistro() {
    const f = dlg.querySelector('[data-f=registrar]'), k = f?.concepto; if (!k) return;
    const cuota = k.value === N.CUOTAS, v = est().Voluntarios.find(x => x.id === f.voluntario.value); $('#r-meses').hidden = !cuota; $('#r-monto-c').hidden = cuota; $('#r-otra').hidden = Boolean(v) || cuota;
    if (cuota) { const q = v && N.cuotasDe(v, est(), S.admin.hoy); S.valorCuota = q ? q.valor : 0; $('#r-meses').innerHTML = !v ? '<p>Elige el voluntario para ver sus meses.</p>' : q.valor <= 0 ? '<p>Esta persona está exenta de cuota.</p>' : `<b>¿Qué meses paga?</b>${opcionesMes(q, v.desde, S.admin.hoy)}<h3 id="total-cuota"></h3>`; sumarCuotas(); }
  }
  function verMov(id) {
    const m = est().Movimientos.find(x => x.id === id), fila = (a, b) => b ? `<tr><th>${a}</th><td>${e(b)}</td></tr>` : '';
    dialogo((m.folio || 'Por aprobar') + ' · ' + N.pesos(m.monto), `<div>${etiqueta(m.estado)}</div><table><tbody>${fila('Tipo', m.tipo)}${fila('Concepto', [nomC(m), nomA(m)].filter(Boolean).join(' · '))}${fila('Persona', m.persona)}${fila('Fecha', N.fechaTexto(m.fecha))}${fila('Meses', m.meses && m.meses.split(',').map(x => N.nombreMes(x)).join(', '))}${fila('Medio', m.medio)}${fila('Caja', m.tipo === 'Traspaso' ? m.caja + ' → ' + m.cajaDestino : m.caja)}${fila('N.º de boleta', m.documento)}${fila('Detalle', m.detalle)}${fila('Ingresado por', m.creadoPor + ' · ' + N.fechaTexto(m.creado))}${fila('Resuelto por', m.resuelto && m.resueltoPor + ' · ' + N.fechaTexto(m.resuelto))}${fila('Nota', m.nota)}</tbody></table>${fotoHtml(m)}
      <div class="fila">${m.estado === 'En proceso' ? `<button type="button" class="btn p" data-a="aprobar" data-v="${e(id)}">${m.medio === 'Efectivo' ? 'Recibí el efectivo' : 'Aprobar'}</button><button type="button" class="btn" data-a="rechazar" data-v="${e(id)}">Rechazar</button>` : ''}${m.estado === 'Aprobado' && /greso/.test(m.tipo) ? `<button type="button" class="btn p" data-a="comprobante" data-v="${e(id)}">Ver comprobante</button>` : ''}${m.estado === 'Aprobado' ? `<button type="button" class="btn" data-a="anular" data-v="${e(id)}">Anular</button>` : ''}</div>`);
  }
  function fotoHtml(m) {
    if (!m.respaldo) return m.tipo === 'Egreso' ? '<p class="error">Este egreso no tiene foto de respaldo.</p>' : '';
    if (/^data:image\//.test(m.respaldo)) return `<img class="grande" src="${m.respaldo}" alt="Respaldo">`;
    if (/^https:\/\//.test(m.respaldo)) return `<p><a class="btn" href="${e(m.respaldo)}" target="_blank" rel="noopener">Abrir la foto en Drive</a></p>`;
    if (m.respaldo !== 'ejemplo') return '<p>El respaldo es un PDF.</p>';
    const L = m.tipo === 'Egreso' ? ['BOLETA DE EJEMPLO', 'N.º ' + (m.documento || '—'), N.fechaTexto(m.fecha), nomC(m), 'TOTAL ' + N.pesos(m.monto)] : ['TRANSFERENCIA DE EJEMPLO', N.fechaTexto(m.fecha), m.persona, nomC(m), 'MONTO ' + N.pesos(m.monto)];
    return `<svg class="grande" viewBox="0 0 400 320" role="img" aria-label="Respaldo de ejemplo"><rect width="400" height="320" fill="#8b6f5c"/><path d="M85 18h230v278l-12 9-12-9-12 9-12-9-12 9-12-9-12 9-12-9-12 9-12-9-12 9-12-9-12 9-12-9-12 9-12-9-12 9-12-9-12 9-2-2z" fill="#fff"/>${L.map((t, i) => `<text x="200" y="${64 + i * 46}" text-anchor="middle" style="fill:#222;font-size:${i === 4 ? 23 : 16}px;font-weight:${i === 4 || i === 0 ? 600 : 400}">${e(t)}</text>`).join('')}</svg>`;
  }
  function formAprobar(id) {
    const m = est().Movimientos.find(x => x.id === id), ef = m.medio === 'Efectivo', cs = m.medio === 'Transferencia' ? ['Banco'] : ef ? N.CAJAS.slice(1) : N.CAJAS;
    dialogo(ef ? 'Confirmar que recibiste el efectivo' : m.tipo === 'Egreso' ? 'Aprobar el reembolso' : 'Aprobar la transferencia', `<form class="pila" data-f="aprobar" data-id="${e(id)}"><p><b>${e(m.persona)}</b> · ${e(nomC(m))} · <b>${N.pesos(m.monto)}</b></p>${campo(ef ? '¿Quién tiene el dinero ahora?' : m.tipo === 'Egreso' ? '¿De qué caja sale el dinero?' : 'Entra a', `<select name="caja" id="a-caja">${cs.map(c => op(c, c, m.caja)).join('')}</select>`)}<p><small>${ef ? 'Cuenta el dinero antes de confirmar. Se sumará a esa caja y se emitirá el comprobante.' : 'Revisa la foto y el monto. Al aprobar se emite el comprobante.'}</small></p><div class="error" hidden></div><button class="btn p">${ef ? 'Sí, recibí ' + N.pesos(m.monto) : 'Aprobar'}</button></form>`);
  }
  const formMotivo = (id, a) => dialogo(a === 'anular' ? 'Anular movimiento' : 'Rechazar envío', `<form class="pila" data-f="${a}" data-id="${e(id)}"><p>${a === 'anular' ? 'No se borra: queda en el historial como anulado y deja de sumar en las cajas.' : 'La persona verá este motivo en su cuenta.'}</p>${campo('Motivo', '<textarea name="motivo" id="motivo" maxlength="300" required></textarea>')}<div class="error" hidden></div><button class="btn p">${a === 'anular' ? 'Anular' : 'Rechazar'}</button></form>`);
  function formFicha(t, id) {
    const x = est()[t].find(y => y.id === id) || {nombre: '', activo: 'Sí', tipo: 'Ingreso', anio: S.admin.hoy.slice(0, 4), desde: S.admin.hoy.slice(0, 7), correo: '', cuota: ''};
    dialogo((id ? 'Editar ' : 'Agregar ') + {Voluntarios: 'voluntario', Conceptos: 'concepto', Actividades: 'actividad'}[t], `<form class="pila" data-f="ficha" data-t="${t}" data-id="${e(id || '')}"><div class="formu">${campo('Nombre', `<input name="nombre" id="x-nombre" value="${e(x.nombre)}" required>`)}${t === 'Conceptos' ? campo('Tipo', `<select name="tipo" id="x-tipo">${op('Ingreso', 'Ingreso', x.tipo)}${op('Egreso', 'Egreso', x.tipo)}</select>`) : t === 'Actividades' ? campo('Año', `<input name="anio" id="x-anio" inputmode="numeric" value="${e(x.anio)}" required>`) : campo('Correo (opcional)', `<input type="email" name="correo" id="x-correo" value="${e(x.correo)}">`) + campo('Paga cuota desde', `<input type="month" name="desde" id="x-desde" value="${e(x.desde)}" required>`) + campo('Cuota especial (vacío = normal, 0 = exento)', `<input name="cuota" id="x-cuota" inputmode="numeric" value="${e(x.cuota)}">`)}</div><label class="fila"><input type="checkbox" name="activo" id="x-activo"${N.esSi(x.activo) ? ' checked' : ''}> Activo</label>${t === 'Voluntarios' && id ? '<label class="fila"><input type="checkbox" name="nuevoCodigo" id="x-codigo"> Crear un código personal nuevo (el anterior deja de servir)</label>' : ''}<div class="error" hidden></div><button class="btn p">Guardar</button></form>`);
  }
  function cobrar(id) {
    const v = est().Voluntarios.find(x => x.id === id), t = N.recordatorio(v, est(), S.admin.hoy);
    dialogo('Cobrar a ' + v.nombre, `<pre class="msg" id="msg">${e(t)}</pre><div class="fila"><button type="button" class="btn p" data-a="copiar">Copiar para WhatsApp</button>${v.correo ? `<button type="button" class="btn" data-a="recordar" data-v="${e(id)}">Enviar a ${e(v.correo)}</button>` : ''}</div>${v.correo ? '' : '<small>No tiene correo registrado. Puedes agregarlo en Ajustes.</small>'}`);
  }

  // ---------- Navegación y eventos ----------
  const ruta = () => ({'#mi-cuenta': 'cuenta', '#administrar': 'admin'}[location.hash] || 'cuentas');
  async function pintar() {
    const r = ruta(); document.querySelectorAll('nav a').forEach(a => { a.getAttribute('href') === ({cuentas: '#cuentas', cuenta: '#mi-cuenta', admin: '#administrar'})[r] ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'); });
    try {
      if (r === 'cuentas') { S.pub = await pedir('publico'); $('#compania').textContent = S.pub.compania; }
      if (r === 'cuenta') { const c = S.codigo || guardado.get('tesoreria-codigo'); if (c) try { S.cuenta = await pedir('miCuenta', {codigo: c}); S.codigo = c; } catch (x) { S.cuenta = null; S.codigo = ''; avisar(x.message); } }
      if (r === 'admin' && S.token) S.admin = await pedir('admin', {token: S.token});
      if (r !== ruta()) return;
      ro.disconnect(); vista.innerHTML = {cuentas: verCuentas, cuenta: verCuenta, admin: verAdmin}[r]();
      if (r === 'cuentas') { dibujar(); ro.observe($('#graf')); }
    } catch (x) { if (r === 'admin' && !S.token) vista.innerHTML = verAdmin(); else vista.innerHTML = `<div class="espera pila"><p>${e(x.message)}</p><div><button type="button" class="btn" data-a="recargar">Reintentar</button></div></div>`; }
  }
  const acciones = {
    cerrar: () => dlg.close(), recargar: pintar, reiniciar: () => { demo.reiniciar(); S.token = S.codigo = ''; S.admin = S.cuenta = null; guardado.set('tesoreria-codigo', ''); avisar('Datos de ejemplo reiniciados.'); pintar(); },
    anio: v => { S.anio = v; vista.innerHTML = verCuentas(); dibujar(); ro.disconnect(); ro.observe($('#graf')); }, 'anio-cuotas': v => { S.anioCuotas = v; vista.innerHTML = verAdmin(); }, tab: v => { S.tab = v; vista.innerHTML = verAdmin(); scrollTo(0, 0); }, mas: () => { S.max = (S.max || 60) + 100; $('#lista').innerHTML = listaMovs(); },
    'salir-cuenta': () => { guardado.set('tesoreria-codigo', ''); S.codigo = ''; S.cuenta = null; pintar(); }, 'salir-admin': async () => { const t = S.token; S.token = ''; S.admin = null; pintar(); try { await pedir('salir', {token: t}); } catch { /* ya salió */ } },
    todos: () => { S.todos = true; vista.innerHTML = verCuenta(); },
    nuevo: v => { S.valorCuota = null; formEnviar(v); }, registrar: formRegistrar, ver: verMov, aprobar: formAprobar, rechazar: v => formMotivo(v, 'rechazar'), anular: v => formMotivo(v, 'anular'), cobrar, ficha: (v, b) => formFicha(b.dataset.t, v),
    foto: async () => { const f = await Camara.abrir(); if (f?.error) avisar(f.error); else if (f) { S.foto = f; repintarFoto(); } }, archivo: async () => { const f = await Camara.archivo(); if (f?.error) avisar(f.error); else if (f) { S.foto = f; repintarFoto(); } },
    'foto-ver': v => { const m = est().Movimientos.find(x => x.id === v); dialogo('Respaldo de ' + m.persona, fotoHtml(m)); },
    comprobante: v => verComprobante(N.comprobante(est().Movimientos.find(x => x.id === v), est())), 'mi-comprobante': v => verComprobante(S.cuenta.movimientos.find(x => x.id === v).comprobante),
    'comp-imagen': compartirComp, 'comp-imprimir': () => { $('#impresion').innerHTML = htmlComp(S.comp); dlg.close(); print(); },
    copiar: async () => { try { await navigator.clipboard.writeText($('#msg').textContent); avisar('Mensaje copiado.'); } catch { getSelection().selectAllChildren($('#msg')); avisar('Quedó seleccionado: cópialo con el menú del teléfono.'); } },
    recordar: async v => { await pedir('recordar', {token: S.token, voluntario: v}); dlg.close(); avisar(demo ? 'Correo simulado: en la demo no se envía nada.' : 'Recordatorio enviado.'); },
    excel: async () => { const l = N.libro(est(), S.periodo || S.admin.hoy.slice(0, 7), S.admin.hoy); await guardarArchivo(l.archivo, Xlsx.crear(l.hojas), Xlsx.MIME); },
    pegar: () => dialogo('Pegar lista de voluntarios', `<form class="pila" data-f="pegar"><p>Una persona por línea: nombre, correo y desde qué mes paga, separados por punto y coma o copiados desde Excel. El correo y el mes son opcionales.</p>${campo('Lista', '<textarea name="lista" id="p-lista" rows="8" placeholder="Nombre Apellido; correo@ejemplo.cl; 2026-01" required></textarea>')}<div class="error" hidden></div><button class="btn p">Agregar a todos</button></form>`)
  };
  document.addEventListener('click', async ev => { const b = ev.target.closest('[data-a]'); if (!b) return; try { await acciones[b.dataset.a](b.dataset.v, b); } catch (x) { avisar(x.message); } });
  document.addEventListener('input', ev => { if (ev.target.id === 'q') { S.filtro.q = ev.target.value; $('#lista').innerHTML = listaMovs(); } });
  document.addEventListener('change', ev => {
    const t = ev.target, k = {fm: 'mes', ft: 'tipo', fe: 'estado'}[t.id];
    if (k) { S.filtro[k] = t.value; $('#lista').innerHTML = listaMovs(); }
    if (t.id === 'periodo') { S.periodo = t.value; vista.innerHTML = verAdmin(); }
    if (t.name === 'meses') sumarCuotas();
    if (t.name === 'medio') { $('#efectivo').hidden = t.value !== 'Efectivo'; repintarFoto(); }
    if (t.id === 'r-concepto' || t.id === 'r-voluntario') ajustarRegistro();
  });
  const formularios = {
    nada: () => {},
    codigo: async d => { S.cuenta = await pedir('miCuenta', {codigo: d.codigo}); S.codigo = d.codigo; guardado.set('tesoreria-codigo', d.recordar ? d.codigo : ''); await pintar(); },
    clave: async d => { const r = await pedir('entrar', {clave: d.clave}); S.token = r.token; S.tab = 'inicio'; await pintar(); },
    enviar: async (d, f) => {
      if (d.medio !== 'Efectivo' && !S.foto) throw new Error(S.clase === 'compra' ? 'Falta la foto de la boleta.' : 'Falta la foto o captura de la transferencia.');
      const r = await pedir('enviar', {...d, clase: S.clase, codigo: S.codigo, solicitud: S.solicitud, meses: [...f.querySelectorAll('[name=meses]:checked')].map(x => x.value), archivo: S.foto && {base64: S.foto.base64}});
      dlg.close(); avisar(r.enEfectivo ? 'Quedó en proceso. Falta que confirmen que recibieron el dinero.' : 'Enviado. Tesorería lo revisará.'); await pintar();
    },
    registrar: async (d, f) => { const r = await pedir('registrar', {...d, tipo: f.dataset.tipo, token: S.token, solicitud: S.solicitud, meses: [...f.querySelectorAll('[name=meses]:checked')].map(x => x.value), archivo: S.foto && {base64: S.foto.base64}}); await pintar(); avisar('Guardado con folio ' + r.folio + '.'); r.comprobante ? verComprobante(r.comprobante) : dlg.close(); },
    aprobar: async (d, f) => { const r = await pedir('resolver', {token: S.token, id: f.dataset.id, aprobar: true, caja: d.caja}); await pintar(); avisar('Aprobado con folio ' + r.folio + '.'); verComprobante(r.comprobante); },
    rechazar: async (d, f) => { await pedir('resolver', {token: S.token, id: f.dataset.id, aprobar: false, nota: d.motivo}); dlg.close(); await pintar(); avisar('Envío rechazado.'); },
    anular: async (d, f) => { await pedir('anular', {token: S.token, id: f.dataset.id, motivo: d.motivo}); dlg.close(); await pintar(); avisar('Movimiento anulado.'); },
    config: async d => { for (const c of est().Config) if (d[c.clave] !== undefined && d[c.clave].trim() !== String(c.valor)) await pedir('ficha', {token: S.token, tabla: 'Config', ficha: {clave: c.clave, valor: d[c.clave]}}); await pintar(); avisar('Ajustes guardados.'); },
    ficha: async (d, f) => { const r = await pedir('ficha', {token: S.token, tabla: f.dataset.t, ficha: {...d, id: f.dataset.id, activo: Boolean(d.activo), nuevoCodigo: Boolean(d.nuevoCodigo)}}); dlg.close(); await pintar(); avisar(!f.dataset.id && r.codigo ? 'Agregado. Su código personal es ' + r.codigo + '.' : 'Guardado.'); },
    pegar: async d => {
      const malas = []; let n = 0;
      for (const l of d.lista.split('\n').map(x => x.trim()).filter(Boolean)) { const [nombre, a = '', b = ''] = l.split(/[;\t]/).map(x => x.trim()), mes = [a, b].find(x => /^20\d\d-\d\d$/.test(x)) || S.admin.hoy.slice(0, 7), correo = [a, b].find(x => x.includes('@')) || ''; try { await pedir('ficha', {token: S.token, tabla: 'Voluntarios', ficha: {nombre, correo, desde: mes, cuota: '', activo: true}}); n++; } catch (x) { malas.push(nombre + ': ' + x.message); } }
      await pintar(); if (malas.length) throw new Error(`Se agregaron ${n}. No se pudo con: ${malas.join(' ')}`); dlg.close(); avisar(N.plural(n, 'voluntario agregado', 'voluntarios agregados') + '.');
    }
  };
  document.addEventListener('submit', async ev => {
    ev.preventDefault(); const f = ev.target, b = f.querySelector('button.p:not([type=button])'), caja = [...f.querySelectorAll('.error')].pop(); if (f.dataset.f === 'nada') return;
    if (caja) caja.hidden = true; if (!f.reportValidity()) return; const t = b.textContent; b.disabled = true; b.textContent = 'Guardando…';
    try { await formularios[f.dataset.f](Object.fromEntries(new FormData(f)), f); } catch (x) { if (caja?.isConnected) { caja.textContent = x.message; caja.hidden = false; caja.scrollIntoView({block: 'nearest'}); } else avisar(x.message); } finally { b.disabled = false; b.textContent = t; }
  });
  addEventListener('hashchange', () => { pintar(); scrollTo(0, 0); });
  if (demo) $('#demo').hidden = false;
  pintar();
}
