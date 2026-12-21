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
if (typeof module !== 'undefined') { var Nucleo = require('./nucleo.js'); module.exports = Servicio; }
