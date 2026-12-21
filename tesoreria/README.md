# Tesorería de la compañía

Sistema web para llevar la tesorería de una compañía de Bomberos: ingresos y egresos, cuotas sociales, actividades, boletas con foto, comprobantes y rendición mensual o anual en Excel.

Mientras `apiUrl` esté vacío en `config.js`, la página funciona como **demostración con datos ficticios** y no envía nada.

## Qué hace

| Sección | Quién entra | Qué permite |
| --- | --- | --- |
| Voluntarios | Cualquiera con el enlace: elige su nombre, sin clave | Ver sus deudas de cuotas, cenas y talonarios, informar un pago por transferencia o efectivo, rendir una compra con foto y descargar comprobantes. |
| Cuentas | Cualquiera con el enlace, o solo el administrador según Ajustes | Saldo, ingresos y egresos por concepto, resultado de cada actividad y gastos principales. Solo totales. |
| Administrar | Tesorero y protesorero, cada uno con su clave | Aprobar o rechazar, registrar movimientos, subir Excel, asignar cobros, deudas, alertas, rendición y ajustes. |

## Reglas principales

- Todo envío queda **En proceso** y no suma en caja hasta que Tesorería lo aprueba.
- Un pago en efectivo entra a la caja de quien confirma tener el dinero: *Efectivo tesorero* o *Efectivo protesorero*. El depósito posterior se registra como **traspaso** al banco, sin contarlo dos veces como ingreso.
- Al aprobar se asigna un folio correlativo y se emite el comprobante, para imprimir y firmar o para enviar.
- La foto es obligatoria en compras y transferencias. La cámara muestra un marco y avisa si falta luz o está borrosa.
- El mes en curso no cuenta como atraso. La alerta de reglamento se activa con la cantidad de meses terminados e impagos indicada en Ajustes (inicialmente 3).
- Una boleta con el mismo número y monto que otra se marca como posible repetida. No se rechaza sola.
- Las cenas y talonarios se asignan como **cobros** a cada persona y admiten abonos.
- **Subir Excel** reconoce las columnas por su título, muestra todo antes de guardar, deja sin marcar lo que ya existe y permite deshacer la carga completa. Acepta `.xlsx` y `.csv`.
- Nada se borra: los errores se anulan con motivo y quedan en el historial.

## Activación con Google

Se instala en un proyecto **nuevo** de Apps Script. No reutilices el del formulario anterior.

1. Crea un proyecto en <https://script.google.com/home> y reemplaza el contenido de `Código.gs` por el de `apps-script/Codigo.gs`.
2. En **Configuración del proyecto → Propiedades de la secuencia de comandos**, agrega:

   | Propiedad | Valor |
   | --- | --- |
   | `FOLDER_ID` | ID de la carpeta privada de Drive |
   | `NOTIFICATION_EMAIL` | Correo del tesorero, dueño del proyecto |
   | `CLAVE_TESORERO` | Clave de al menos 10 caracteres |
   | `CLAVE_PROTESORERO` | Clave distinta para el protesorero (opcional) |

3. Ejecuta `prepararTesoreria` y acepta los permisos. Crea la planilla, guarda solo la huella de las claves y borra las claves escritas. También programa el cierre del día 1 y el aviso de los lunes.
4. **Implementar → Nueva implementación → Aplicación web**. Ejecutar como: **Yo**. Acceso: **Cualquier persona**.
5. Copia la dirección terminada en `/exec` en `apiUrl`, dentro de `config.js`, y publica.
6. Entra a **Administrar → Ajustes**: nombre de la compañía, valor de la cuota, voluntarios y saldo inicial de cada caja.

Para cambiar una clave, vuelve a escribir la propiedad `CLAVE_…` y ejecuta `prepararTesoreria`.

## Privacidad

- La planilla, las fotos y los comprobantes quedan en el Drive privado del tesorero. Para que el protesorero abra las fotos hay que compartirle la carpeta.
- Este repositorio y `config.js` son públicos: no guardes aquí claves, listas de voluntarios, boletas ni datos bancarios.
- Los voluntarios entran sin clave: cualquiera con el enlace puede ver los nombres y las deudas de todos, e informar un pago a nombre de otro. Ningún envío suma hasta que Tesorería lo aprueba. La página pide a los buscadores no mostrarla.

## Desarrollo

`src/nucleo.js` (reglas), `src/servicio.js` (operaciones), `src/xlsx.js` (Excel), `src/google.js` (Google), `src/importar.js` (lectura de Excel), `src/demo.js` (demostración), `src/camara.js` y `src/app.js` (pantallas).

```text
npm run construir   # genera apps-script/Codigo.gs
npm test            # construye y ejecuta las pruebas
```
