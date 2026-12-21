// Publica solo los totales de un respaldo: node scripts/cuentas.cjs respaldo.json [AAAA-MM-DD]
// Escribe src/cuentas.js. Nunca incluye nombres, deudas ni detalles escritos a mano.
const fs = require('fs'), path = require('path'), N = require('../src/nucleo.js');
const [, , origen, hoy = new Date().toISOString().slice(0, 10)] = process.argv, estado = JSON.parse(fs.readFileSync(origen, 'utf8')), p = N.publico(estado, hoy);
if (p.cerrada) throw new Error('Las cuentas públicas están desactivadas en Ajustes.');
const sinId = l => l.map(({id, n, ...x}) => x);
p.anios = p.anios.filter(a => a.ingresos || a.egresos).map(a => ({...a, conceptos: sinId(a.conceptos), actividades: sinId(a.actividades)}));
p.cuotas = p.cuotas.filter(c => p.anios.some(a => a.anio === c.mes.slice(0, 4)) && c.mes <= p.ultimo);
const texto = JSON.stringify(p), palabras = new Set(N.norma(texto).split(' '));
for (const v of estado.Voluntarios) {
  const n = N.norma(v.nombre).split(' ').filter(x => x.length > 2);
  if (texto.includes(v.id) || n.filter(x => palabras.has(x)).length > 1) throw new Error('El resultado contiene datos de una persona. No se escribió nada.');
}
fs.writeFileSync(path.join(__dirname, '..', 'src', 'cuentas.js'), '// Cuentas públicas: solo totales. Se genera con scripts/cuentas.cjs.\nwindow.CUENTAS = ' + texto.replace(/</g, '\\u003c') + ';\n');
console.log('Cuentas públicas al cierre de ' + N.nombreMes(p.ultimo) + ': ' + N.pesos(p.saldo));
