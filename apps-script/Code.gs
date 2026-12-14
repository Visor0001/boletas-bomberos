/** Recepción de boletas. Los archivos y la planilla nunca se publican en GitHub. */
const DEFAULTS = Object.freeze({
  folderId: '',
  recipient: '',
  companyName: 'Compañía de Bomberos'
});
const APP = Object.freeze({
  timezone: 'America/Santiago',
  maxBytes: 10 * 1024 * 1024,
  maxDaily: 80,
  registryName: 'Registro de boletas · Tesorería',
  headers: ['ID solicitud', 'Comprobante', 'Recibido', 'Nombre completo', 'Fecha de compra',
    'Número de boleta', 'Monto CLP', 'Concepto', 'Archivo original', 'Resumen PDF',
    'Carpeta del respaldo', 'Revisión', 'Procesamiento', 'Aviso por correo', 'Detalle técnico', 'Huella del envío']
});

function doGet(e) {
  const template = HtmlService.createTemplateFromFile('Index');
  const settings = settings_();
  template.companyName = settings.companyName;
  template.isReady = Boolean(settings.folderId && settings.recipient && settings.registryId);
  template.embed = Boolean(e && e.parameter && e.parameter.embed === '1');
  return template.evaluate().setTitle('Enviar boleta · Tesorería de Bomberos')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/** Ejecutar una vez desde el editor, con la cuenta propietaria de la carpeta. */
function prepararTesoreria() {
  const settings = settings_();
  const activeEmail = Session.getActiveUser().getEmail();
  const effectiveEmail = Session.getEffectiveUser().getEmail();
  if (!activeEmail || activeEmail !== effectiveEmail || activeEmail.toLowerCase() !== settings.recipient.toLowerCase()) {
    throw new Error('La preparación solo puede ejecutarla la cuenta de Tesorería desde el editor.');
  }
  if (!settings.folderId || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(settings.recipient)) {
    throw new Error('Configura FOLDER_ID y NOTIFICATION_EMAIL en Propiedades de la secuencia de comandos.');
  }
  const root = DriveApp.getFolderById(settings.folderId);
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const properties = PropertiesService.getScriptProperties();
    properties.setProperty('FOLDER_ID', settings.folderId);
    properties.setProperty('NOTIFICATION_EMAIL', settings.recipient);
    let book;
    const existing = properties.getProperty('REGISTRY_ID');
    if (existing) {
      book = SpreadsheetApp.openById(existing);
    } else {
      const matches = root.getFilesByName(APP.registryName);
      if (matches.hasNext()) book = SpreadsheetApp.openById(matches.next().getId());
      else {
        book = SpreadsheetApp.create(APP.registryName);
        DriveApp.getFileById(book.getId()).moveTo(root);
      }
      properties.setProperty('REGISTRY_ID', book.getId());
    }
    book.setSpreadsheetTimeZone(APP.timezone);
    book.setSpreadsheetLocale('es_CL');
    let sheet = book.getSheetByName('Boletas');
    if (!sheet) sheet = book.getSheets()[0].setName('Boletas');
    if (sheet.getLastRow() === 0) {
      sheet.appendRow(APP.headers);
      sheet.setFrozenRows(1);
      sheet.getRange(1, 1, 1, APP.headers.length).setBackground('#882332').setFontColor('#ffffff').setFontWeight('bold');
      sheet.getRange(1, 1, sheet.getMaxRows(), APP.headers.length).createFilter();
      sheet.getRange('C2:C').setNumberFormat('dd/MM/yyyy HH:mm');
      sheet.getRange('E2:F').setNumberFormat('@');
      sheet.getRange('G2:G').setNumberFormat('"$" #,##0');
      sheet.getRange('L2:L').setDataValidation(SpreadsheetApp.newDataValidation()
        .requireValueInList(['Pendiente', 'Revisada', 'Observada'], true).build());
      sheet.setColumnWidths(1, APP.headers.length, 170);
      sheet.setColumnWidth(4, 240);
      sheet.setColumnWidth(8, 260);
      sheet.hideColumns(1);
      sheet.hideColumns(15, 2);
    }
    let summary = book.getSheetByName('Resumen mensual');
    if (!summary) {
      summary = book.insertSheet('Resumen mensual');
      summary.getRange('A1').setValue('Resumen de gastos enviados a Tesorería');
      summary.getRange('A1').setFontWeight('bold').setFontSize(16);
      summary.getRange('A3').setValue('Todos los envíos guardados, agrupados por mes de compra. La revisión se controla en la pestaña Boletas.');
      summary.getRange('A5:C5').setValues([['Mes de compra', 'Total CLP', 'Boletas']]).setFontWeight('bold');
      summary.setColumnWidths(1, 3, 190);
      summary.getRange('B6:B').setNumberFormat('"$" #,##0');
    }
    updateMonthly_(book);
    if (!ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'reenviarAvisosPendientes_')) {
      ScriptApp.newTrigger('reenviarAvisosPendientes_').timeBased().everyHours(1).create();
    }
    console.log('Preparación terminada. Planilla privada: ' + book.getUrl());
    return {registryUrl: book.getUrl(), folderUrl: root.getUrl()};
  } finally {lock.releaseLock();}
}

/** Única operación de escritura disponible para el formulario público. */
function enviarBoleta(form) {
  const settings = settings_();
  if (!settings.folderId || !settings.recipient || !settings.registryId) throw new Error('Tesorería todavía no habilita la recepción.');
  const data = validate_(form, new Date());
  const fingerprint = fingerprint_(data);
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('Hay otro envío en proceso. Espera unos segundos y vuelve a intentarlo.');
  let sheet, rowIndex, row;
  try {
    sheet = SpreadsheetApp.openById(settings.registryId).getSheetByName('Boletas');
    const values = sheet.getDataRange().getValues();
    const byRequest = values.findIndex((r, i) => i > 0 && r[0] === data.requestId);
    const byContent = values.findIndex((r, i) => i > 0 && r[15] === fingerprint);
    const index = byRequest > 0 ? byRequest : byContent;
    if (index > 0) {
      rowIndex = index + 1;
      row = values[index];
      if (row[15] !== fingerprint) throw new Error('El envío cambió. Recarga el formulario antes de enviar otra boleta.');
      if (row[12] === 'Listo') return result_(row, true);
    } else {
      const today = Utilities.formatDate(new Date(), APP.timezone, 'yyyy-MM-dd');
      const count = values.filter((r, i) => i > 0 && r[2] instanceof Date && Utilities.formatDate(r[2], APP.timezone, 'yyyy-MM-dd') === today).length;
      if (count >= APP.maxDaily) throw new Error('Se alcanzó el límite de recepción del día. Comunícate con Tesorería.');
      const receiptId = 'B-' + today.replace(/-/g, '') + '-' + Utilities.getUuid().slice(0, 8).toUpperCase();
      row = [data.requestId, receiptId, new Date(), cellText_(data.name), data.purchaseDate, cellText_(data.receiptNumber),
        data.amount, cellText_(data.description), '', '', '', 'Pendiente', 'Procesando', 'Pendiente', '', fingerprint];
      sheet.appendRow(row);
      rowIndex = sheet.getLastRow();
      SpreadsheetApp.flush();
    }
    const root = DriveApp.getFolderById(settings.folderId);
    const yearFolder = folder_(root, data.purchaseDate.slice(0, 4));
    const monthFolder = folder_(yearFolder, data.purchaseDate.slice(0, 7));
    const recordFolder = folder_(monthFolder, data.purchaseDate + '_' + row[1] + '_' + slug_(data.name));
    row[10] = recordFolder.getUrl();
    saveRow_(sheet, rowIndex, row);
    const extension = {'image/jpeg': 'jpg', 'image/png': 'png', 'application/pdf': 'pdf'}[data.mime];
    const originalName = 'Boleta_' + slug_(data.receiptNumber) + '.' + extension;
    if (!row[8]) {
      const existingOriginal = recordFolder.getFilesByName(originalName);
      const original = existingOriginal.hasNext() ? existingOriginal.next() : recordFolder.createFile(data.blob.copyBlob().setName(originalName));
      row[8] = original.getUrl();
      saveRow_(sheet, rowIndex, row);
    }
    if (!row[9]) {
      const pdfName = row[1] + '_resumen.pdf';
      const existingPdf = recordFolder.getFilesByName(pdfName);
      const pdf = existingPdf.hasNext() ? existingPdf.next() : createPdf_(recordFolder, pdfName, row, data, settings.companyName);
      row[9] = pdf.getUrl();
    }
    row[12] = 'Listo';
    row[14] = '';
    saveRow_(sheet, rowIndex, row);
    try {updateMonthly_(SpreadsheetApp.openById(settings.registryId));}
    catch (error) {console.error('Resumen mensual pendiente de actualizar.');}
    try {notify_(row, settings);} catch (error) {row[13] = 'Pendiente'; row[14] = 'Aviso pendiente; se reintentará automáticamente.';}
    saveRow_(sheet, rowIndex, row);
    return result_(row, false);
  } catch (error) {
    if (sheet && rowIndex && row && row[12] !== 'Listo') {
      row[12] = 'Error';
      row[14] = 'El respaldo está incompleto. Reenviar la misma solicitud permite retomarlo.';
      saveRow_(sheet, rowIndex, row);
    }
    console.error('No se completó el envío de boleta.');
    throw new Error(error && error.message ? error.message : 'No se completó el envío. Reintenta sin recargar la página.');
  } finally {lock.releaseLock();}
}

function settings_() {
  const p = PropertiesService.getScriptProperties();
  return {folderId: p.getProperty('FOLDER_ID') || DEFAULTS.folderId,
    recipient: p.getProperty('NOTIFICATION_EMAIL') || DEFAULTS.recipient,
    companyName: p.getProperty('COMPANY_NAME') || DEFAULTS.companyName,
    registryId: p.getProperty('REGISTRY_ID') || ''};
}

function validate_(form, now) {
  if (!form || typeof form !== 'object' || form.website) throw new Error('Revisa el formulario antes de enviarlo.');
  const name = String(form.fullName || '').trim().replace(/\s+/g, ' ');
  if (name.length < 5 || name.length > 140 || !/\S+\s+\S+/.test(name)) throw new Error('Escribe tu nombre y apellido completos.');
  const purchaseDate = String(form.purchaseDate || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(purchaseDate)) throw new Error('Indica una fecha de compra válida.');
  const parsed = new Date(purchaseDate + 'T12:00:00Z');
  if (isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== purchaseDate || purchaseDate < '2000-01-01' || purchaseDate > Utilities.formatDate(now, APP.timezone, 'yyyy-MM-dd')) {
    throw new Error('La fecha debe ser real y no puede estar en el futuro.');
  }
  const receiptNumber = String(form.receiptNumber || '').trim();
  if (!receiptNumber || receiptNumber.length > 60 || /[\r\n]/.test(receiptNumber)) throw new Error('Indica el número de boleta, con un máximo de 60 caracteres.');
  const amountText = String(form.amount || '').trim();
  if (!/^\d{1,10}$/.test(amountText) || Number(amountText) <= 0 || Number(amountText) > 1000000000) throw new Error('Indica el monto total en pesos chilenos, sin puntos ni decimales.');
  const description = String(form.description || '').trim();
  if (description.length > 500) throw new Error('El concepto debe tener como máximo 500 caracteres.');
  const requestId = String(form.requestId || '');
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(requestId)) throw new Error('Recarga el formulario para iniciar un envío válido.');
  const blob = form.receiptFile;
  if (!blob || typeof blob.getBytes !== 'function') throw new Error('Adjunta la imagen de la boleta o un PDF.');
  const bytes = blob.getBytes();
  if (bytes.length === 0 || bytes.length > APP.maxBytes) throw new Error('El archivo debe pesar entre 1 byte y 10 MB.');
  const b = bytes.slice(0, 8).map(n => (n + 256) % 256);
  let detected = '';
  if (b[0] === 255 && b[1] === 216 && b[2] === 255) detected = 'image/jpeg';
  if (b.slice(0, 8).join(',') === '137,80,78,71,13,10,26,10') detected = 'image/png';
  if (String.fromCharCode.apply(null, b.slice(0, 5)) === '%PDF-') detected = 'application/pdf';
  if (!detected) throw new Error('Usa una foto JPG, PNG o un PDF. Si tu teléfono usa HEIC, exporta la foto a JPG.');
  blob.setContentType(detected);
  return {name: name, purchaseDate: purchaseDate, receiptNumber: receiptNumber, amount: Number(amountText),
    description: description, requestId: requestId, blob: blob, mime: detected, bytes: bytes};
}

function fingerprint_(data) {
  const fileHash = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, data.bytes)
    .map(n => ('0' + ((n + 256) % 256).toString(16)).slice(-2)).join('');
  const payload = [data.name, data.purchaseDate, data.receiptNumber, data.amount, data.description, fileHash].join('\n');
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, payload, Utilities.Charset.UTF_8)
    .map(n => ('0' + ((n + 256) % 256).toString(16)).slice(-2)).join('');
}
function cellText_(value) {return /^[=+@\-\t\r]/.test(String(value)) ? "'" + value : value;}
function slug_(value) {return String(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 65) || 'boleta';}
function folder_(parent, name) {const found = parent.getFoldersByName(name); return found.hasNext() ? found.next() : parent.createFolder(name);}
function saveRow_(sheet, index, row) {sheet.getRange(index, 1, 1, APP.headers.length).setValues([row]); SpreadsheetApp.flush();}
function result_(row, repeated) {return {ok: true, receiptId: row[1], alreadyReceived: repeated, notificationPending: row[13] !== 'Enviado'};}
function pesos_(amount) {return '$' + String(amount).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ' CLP';}
function purchaseDateText_(value) {return value instanceof Date ? Utilities.formatDate(value, APP.timezone, 'yyyy-MM-dd') : String(value);}

function monthlyTotals_(rows) {
  const months = {};
  rows.slice(1).filter(row => row[12] === 'Listo').forEach(row => {
    const month = purchaseDateText_(row[4]).slice(0, 7);
    if (!months[month]) months[month] = [month, 0, 0];
    months[month][1] += Number(row[6]);
    months[month][2] += 1;
  });
  return Object.keys(months).sort().map(month => months[month]);
}
function updateMonthly_(book) {
  const summary = book.getSheetByName('Resumen mensual');
  if (!summary) return;
  const totals = monthlyTotals_(book.getSheetByName('Boletas').getDataRange().getValues());
  const oldRows = Math.max(summary.getLastRow() - 5, 0);
  if (oldRows) summary.getRange(6, 1, oldRows, 3).clearContent();
  if (totals.length) summary.getRange(6, 1, totals.length, 3).setValues(totals);
}

function createPdf_(folder, name, row, data, companyName) {
  const doc = DocumentApp.create(row[1] + '_ficha');
  const docFile = DriveApp.getFileById(doc.getId());
  docFile.moveTo(folder);
  const body = doc.getBody();
  body.setMarginTop(42).setMarginBottom(42).setMarginLeft(45).setMarginRight(45);
  body.appendParagraph(companyName).setHeading(DocumentApp.ParagraphHeading.HEADING1);
  body.appendParagraph('RECEPCIÓN DE BOLETA · ' + row[1]).editAsText().setBold(true);
  body.appendParagraph('Estado inicial: pendiente de revisión por Tesorería.');
  const rows = [['Nombre completo', data.name], ['Fecha de compra', data.purchaseDate],
    ['Número de boleta', data.receiptNumber], ['Monto total', pesos_(data.amount)],
    ['Concepto', data.description || 'Sin observaciones'],
    ['Recibida el', Utilities.formatDate(row[2], APP.timezone, 'dd/MM/yyyy HH:mm')]];
  body.appendTable(rows);
  body.appendParagraph('Archivo original: ' + row[8]);
  if (data.mime !== 'application/pdf') {
    body.appendParagraph('Imagen de la boleta').setHeading(DocumentApp.ParagraphHeading.HEADING2);
    const image = body.appendImage(data.blob);
    const ratio = Math.min(480 / image.getWidth(), 510 / image.getHeight(), 1);
    image.setWidth(Math.round(image.getWidth() * ratio)).setHeight(Math.round(image.getHeight() * ratio));
  } else body.appendParagraph('La boleta se adjuntó como PDF y se conserva íntegra como archivo original en la misma carpeta.');
  doc.saveAndClose();
  const pdf = folder.createFile(docFile.getAs(MimeType.PDF).setName(name));
  // Solo se envía a Papelera el documento temporal creado para esta conversión.
  docFile.setTrashed(true);
  return pdf;
}

function notify_(row, settings) {
  if (row[13] === 'Enviado') return;
  if (MailApp.getRemainingDailyQuota() < 1) throw new Error('Sin cuota de avisos.');
  const text = ['Se recibió una boleta para revisión.', '', 'Comprobante: ' + row[1],
    'Nombre: ' + String(row[3]).replace(/^'/, ''), 'Fecha de compra: ' + purchaseDateText_(row[4]),
    'Número de boleta: ' + String(row[5]).replace(/^'/, ''), 'Monto: ' + pesos_(row[6]),
    'Concepto: ' + (String(row[7] || '').replace(/^'/, '') || 'Sin observaciones'), '', 'Resumen PDF: ' + row[9],
    'Archivo original: ' + row[8], 'Carpeta: ' + row[10], '', 'Este aviso confirma la recepción, no la aprobación del gasto.'].join('\n');
  MailApp.sendEmail({to: settings.recipient, subject: 'Nueva boleta · ' + row[1] + ' · ' + pesos_(row[6]),
    body: text, name: 'Tesorería · ' + settings.companyName});
  row[13] = 'Enviado';
  row[14] = '';
}

/** Disparador privado: retoma avisos cuyo envío falló sin volver a guardar boletas. */
function reenviarAvisosPendientes_() {
  const settings = settings_();
  if (!settings.registryId) return;
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    const sheet = SpreadsheetApp.openById(settings.registryId).getSheetByName('Boletas');
    const rows = sheet.getDataRange().getValues();
    updateMonthly_(SpreadsheetApp.openById(settings.registryId));
    for (let i = 1; i < rows.length; i++) {
      if (rows[i][12] === 'Listo' && rows[i][13] !== 'Enviado') {
        if (MailApp.getRemainingDailyQuota() < 1) break;
        try {notify_(rows[i], settings); saveRow_(sheet, i + 1, rows[i]);}
        catch (error) {console.error('Aviso pendiente para ' + rows[i][1]); break;}
      }
    }
  } finally {lock.releaseLock();}
}
