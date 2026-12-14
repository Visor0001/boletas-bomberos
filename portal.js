'use strict';
const portalConfig = window.BOLETAS_CONFIG || {};
document.getElementById('company-name').textContent = portalConfig.companyName || 'Compañía de Bomberos';
let formUrl;
try {
  const url = new URL(portalConfig.formUrl);
  if (url.protocol !== 'https:' || url.hostname !== 'script.google.com' || !/^\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url.pathname)) throw new Error('URL no válida');
  formUrl = url;
} catch {formUrl = null;}
if (formUrl) {
  document.getElementById('direct-form').href = formUrl.href;
  formUrl.searchParams.set('embed','1');
  document.getElementById('receipt-frame').src = formUrl.href;
  document.getElementById('form-container').hidden = false;
} else document.getElementById('not-ready').hidden = false;
