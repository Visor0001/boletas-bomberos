// Une los archivos del servidor en uno solo, para copiarlo una vez en Google Apps Script.
const fs = require('fs'), path = require('path'), raiz = path.join(__dirname, '..');
const partes = ['google', 'nucleo', 'xlsx', 'servicio'].map(n => fs.readFileSync(path.join(raiz, 'src', n + '.js'), 'utf8').replace(/^if \(typeof module.*$/gm, ''));
fs.mkdirSync(path.join(raiz, 'apps-script'), {recursive: true});
fs.writeFileSync(path.join(raiz, 'apps-script', 'Codigo.gs'), '// Archivo generado con «npm run construir». Edita src/, no este archivo.\n' + partes.join('\n'));
console.log('Generado apps-script/Codigo.gs');
