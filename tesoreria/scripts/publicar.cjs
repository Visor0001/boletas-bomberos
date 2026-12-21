// Prepara la página pública desde un respaldo: node scripts/publicar.cjs respaldo.json [AAAA-MM-DD]
// Escribe datos/publico.json: totales legibles y la cuenta de cada persona cifrada con su código.
const fs = require('fs'), path = require('path'), P = require('../src/publicar.js'), N = require('../src/nucleo.js');
const [, , origen, hoy = new Date().toISOString().slice(0, 10)] = process.argv, estado = JSON.parse(fs.readFileSync(origen, 'utf8'));
P.crear(estado, hoy).then(r => {
  fs.mkdirSync(path.join(__dirname, '..', 'datos'), {recursive: true}); fs.writeFileSync(path.join(__dirname, '..', 'datos', 'publico.json'), JSON.stringify(r));
  console.log(`Cuentas al cierre de ${N.nombreMes(r.cuentas.ultimo)}: ${N.pesos(r.cuentas.saldo)}. Personas con código: ${r.deudas.lista.length}`);
}).catch(x => { console.error(x.message); process.exit(1); });
