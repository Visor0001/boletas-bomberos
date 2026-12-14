'use strict';
const $ = id => document.getElementById(id);
const form = $('receipt-form');
const fileInput = $('receiptFile');
const MAX_BYTES = 10 * 1024 * 1024;
const ready = document.body.dataset.ready === 'true' && Boolean(window.google?.script?.run);
let busy = false;
let saved = false;
let previewUrl;
function newRequest() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c => (Number(c) ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> Number(c) / 4).toString(16));
}
$('requestId').value = newRequest();
$('purchaseDate').max = new Intl.DateTimeFormat('en-CA', {timeZone:'America/Santiago',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
if (!ready) {
  $('setup-notice').hidden = false;
  $('submit-button').disabled = true;
  $('submit-label').textContent = 'Recepción todavía no habilitada';
}
function showError(message) {
  $('form-error').textContent = message;
  $('form-error').hidden = false;
}
function clearError() {$('form-error').hidden = true;}
function clearPreview() {
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = null;
  $('preview-image').removeAttribute('src');
  $('preview-image').hidden = true;
  $('file-preview').hidden = true;
  $('upload-title').textContent = 'Elige una foto o un archivo';
}
function validateFile(file) {
  if (!file) return 'Adjunta la foto de la boleta o un PDF.';
  const allowed = ['image/jpeg','image/png','application/pdf'];
  if (!allowed.includes(file.type)) return 'Elige una foto JPG, PNG o un PDF. Las fotos HEIC deben exportarse a JPG.';
  if (!file.size || file.size > MAX_BYTES) return 'El archivo debe pesar como máximo 10 MB y no estar vacío.';
  return '';
}
fileInput.addEventListener('change', () => {
  clearPreview();
  clearError();
  const file = fileInput.files[0];
  if (!file) return;
  const error = validateFile(file);
  if (error) {showError(error); fileInput.value = ''; return;}
  $('file-name').textContent = file.name;
  $('file-size').textContent = (file.size / 1024 / 1024).toFixed(2) + ' MB';
  $('file-preview').hidden = false;
  $('upload-title').textContent = 'Archivo seleccionado. Puedes cambiarlo.';
  if (file.type.startsWith('image/')) {
    previewUrl = URL.createObjectURL(file);
    $('preview-image').src = previewUrl;
    $('preview-image').hidden = false;
  }
});
$('remove-file').addEventListener('click', () => {if (!busy) fileInput.click();});
['dragenter','dragover'].forEach(name => $('upload-zone').addEventListener(name, () => $('upload-zone').classList.add('is-dragging')));
['dragleave','drop'].forEach(name => $('upload-zone').addEventListener(name, () => $('upload-zone').classList.remove('is-dragging')));
$('amount').addEventListener('input', () => {
  const amount = Number($('amount').value);
  $('amount-help').textContent = Number.isInteger(amount) && amount > 0
    ? 'Total: ' + new Intl.NumberFormat('es-CL', {style:'currency',currency:'CLP',maximumFractionDigits:0}).format(amount)
    : 'Escribe el total de la boleta, sin puntos ni decimales.';
});
function setBusy(value) {
  busy = value;
  $('submit-button').disabled = value || !ready;
  $('spinner').hidden = !value;
  $('submit-label').textContent = value ? 'Guardando tu boleta…' : 'Enviar a Tesorería';
  $('upload-status').textContent = value ? 'Espera la confirmación. El respaldo puede tardar unos segundos; no cierres esta página.' : '';
  for (const input of form.querySelectorAll('input,textarea,button')) {
    if (input.id !== 'submit-button') input.readOnly = value;
  }
  fileInput.style.pointerEvents = value ? 'none' : '';
  $('remove-file').disabled = value;
}
form.addEventListener('submit', event => {
  event.preventDefault();
  if (busy || !ready || saved) return;
  clearError();
  if (!form.reportValidity()) return;
  if (!$('fullName').value.trim().match(/\S+\s+\S+/)) {showError('Escribe tu nombre y apellido completos.'); $('fullName').focus(); return;}
  if (!/^\d+$/.test($('amount').value)) {showError('Escribe el monto en pesos, sin puntos, decimales ni letras.'); $('amount').focus(); return;}
  const fileError = validateFile(fileInput.files[0]);
  if (fileError) {showError(fileError); return;}
  setBusy(true);
  // El formulario se envía como único argumento: Apps Script convierte el archivo en un Blob.
  // No se marca como enviado hasta recibir confirmación real del servidor.
  google.script.run.withSuccessHandler(result => {
    if (!result?.ok || !result.receiptId) {setBusy(false); showError('No llegó una confirmación válida. Reintenta el envío sin recargar la página.'); return;}
    saved = true;
    setBusy(false);
    $('receipt-code').textContent = result.receiptId;
    $('success-detail').textContent = result.notificationPending
      ? 'El respaldo quedó guardado. El aviso por correo a Tesorería está pendiente y se reintentará automáticamente.'
      : 'Se guardó el respaldo y se envió el aviso por correo a Tesorería.';
    $('form-view').hidden = true;
    $('success-view').hidden = false;
    $('success-view').focus();
    window.scrollTo({top:0,behavior:'smooth'});
  }).withFailureHandler(error => {
    setBusy(false);
    showError((error?.message || 'No se pudo completar el envío.') + ' Puedes reintentar sin recargar esta página.');
  }).enviarBoleta(form);
});
$('another-receipt').addEventListener('click', () => {
  form.reset(); clearPreview(); clearError();
  $('requestId').value = newRequest();
  saved = false;
  $('success-view').hidden = true;
  $('form-view').hidden = false;
  $('amount-help').textContent = 'Escribe el total de la boleta, sin puntos ni decimales.';
  $('fullName').focus();
});
window.addEventListener('beforeunload', event => {if (busy) {event.preventDefault(); event.returnValue = '';}});
