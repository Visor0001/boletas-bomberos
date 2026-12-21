// Prepara la página pública desde un respaldo: node scripts/publicar.cjs respaldo.json [AAAA-MM-DD]
// Escribe datos/publico.json (totales legibles y cada cuenta cifrada) y, si hay administradores, datos/privado.json (el libro completo cifrado).
// Ojo: privado.json queda sin el permiso de GitHub; un administrador tiene que volver a conectarlo.
const fs = require('fs'), path = require('path'), P = require('../src/publicar.js'), N = require('../src/nucleo.js');
const [, , origen, hoy = new Date().toISOString().slice(0, 10)] = process.argv, estado = JSON.parse(fs.readFileSync(origen, 'utf8'));
Promise.all([P.crear(estado, hoy), (estado.Administradores || []).length ? P.sellar(estado, '') : null]).then(([r, privado]) => {
  fs.mkdirSync(path.join(__dirname, '..', 'datos'), {recursive: true}); fs.writeFileSync(path.join(__dirname, '..', 'datos', 'publico.json'), JSON.stringify(r)); if (privado) fs.writeFileSync(path.join(__dirname, '..', 'datos', 'privado.json'), JSON.stringify(privado));
  console.log(`Cuentas al cierre de ${N.nombreMes(r.cuentas.ultimo)}: ${N.pesos(r.cuentas.saldo)}. Personas con código: ${r.deudas.lista.length}`);
}).catch(x => { console.error(x.message); process.exit(1); });
