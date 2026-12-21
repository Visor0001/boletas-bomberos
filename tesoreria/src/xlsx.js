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
if (typeof module !== 'undefined') module.exports = Xlsx;
