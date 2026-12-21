# Tesorería de la compañía

Sistema web para llevar la tesorería de una compañía de Bomberos: ingresos y egresos, cuotas sociales, actividades, boletas con foto, comprobantes y rendición mensual o anual en Excel.

Mientras `apiUrl` esté vacío en `config.js`, la página lee `datos/publico.json`, que tiene dos partes:

- **Cuentas:** solo totales de la compañía, sin nombres.
- **Deudas:** la cuenta de cada persona, cifrada (AES-256-GCM, con la llave derivada de su código personal de 60 bits mediante PBKDF2). El archivo no dice de quién es cada una y todas miden lo mismo.

### Enlace para todos

En **Personas → Enlace y códigos** se crea un solo enlace para la compañía (`#grupo=…`). Quien lo abre elige su nombre y ve su deuda, sin código. La llave (80 bits) va en el enlace, después de `#`, y no se envía al servidor ni está en el repositorio: `publico.json` solo trae las cuentas cifradas con ella. Quien tenga el enlace puede ver la deuda de cualquiera; al cambiarlo, el anterior deja de abrir los datos nuevos, pero sigue abriendo las versiones viejas del historial.

### Administradores

Entran en `#administrar` con su usuario. La primera vez en cada equipo usan su código de activación y crean su propia clave; después basta el usuario y la clave.

- `datos/privado.json` guarda el libro completo cifrado (AES-256-GCM) con una llave que solo abren los códigos de los administradores, de 80 bits. La clave que cada uno crea protege ese código en su equipo: no se guarda ni se envía.
- **Publicar cambios** actualiza `publico.json` y `privado.json` en un solo cambio de GitHub. Si otra persona publicó antes, se detiene y no pisa nada.
- Para publicar hace falta un permiso de GitHub (*fine-grained token*, solo este repositorio, *Contents: Read and write*). El dueño lo pega una vez en **Ajustes → Administradores y GitHub** y queda dentro de `privado.json`, cifrado.
- Al quitar a un administrador, o si un código se filtra: crea códigos nuevos, publica, y reemplaza el permiso de GitHub por otro. El historial conserva las versiones anteriores, que se abren con los códigos anteriores.
- El respaldo que se descarga **no** está cifrado y trae datos de personas y códigos: no lo subas al repositorio.

La **demostración con datos ficticios** se abre con `?demo` al final de la dirección y no envía nada.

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
- **Subir archivos** acepta muchos a la vez y reconoce cada uno por su contenido, sin importar el nombre:

  | Archivo | Qué hace |
  | --- | --- |
  | Caja mensual (`Rendición Mensual`) | Carga ingresos y egresos del mes y compara los totales con los de la planilla. |
  | Estados financieros | Lee `Carga de datos`, las cuotas, los gastos del Cuerpo y el saldo informado. Si un mes ya está en su caja mensual, manda la caja. |
  | Cuotas sociales | Actualiza personas, cargos y meses pagados. `N/A` significa que no corresponde cobrar. |
  | Bonos de Cooperación (PDF) | Lee folios, pagos y colores: una celda roja es deuda. |
  | Cena, polerón u otra lista con nombre y pago | Registra quién pagó. Si trae estado, `Deudor` es deuda y `Cancelado` o `Pagado` es pago. |
  | Resumen de bingo | Guarda el resultado de la actividad, sin sumarlo otra vez al saldo. |
  | Gastos por cobrar al Cuerpo | Mantiene la lista de lo que falta recibir. |

- Volver a subir un archivo solo agrega lo nuevo. El inicio avisa qué meses faltan.
- El Excel mensual que se descarga trae primero la «Rendición Mensual» con el formato de la compañía, y el sistema puede volver a leerlo.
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
- Este repositorio y `config.js` son públicos: no guardes aquí claves, planillas, listas de voluntarios, boletas ni datos bancarios.
- Sin Google conectado, los archivos que subas quedan solo en ese navegador. «Descargar respaldo» permite moverlos a otro equipo.
- Las hojas ocultas, como las que traen RUT, no se leen.
- Los voluntarios entran sin clave: cualquiera con el enlace puede ver los nombres y las deudas de todos, e informar un pago a nombre de otro. Ningún envío suma hasta que Tesorería lo aprueba. La página pide a los buscadores no mostrarla.

## Desarrollo

`lib/` contiene PDF.js 3.11.174 de Mozilla (licencia Apache 2.0), que solo se carga al subir un PDF.

`src/nucleo.js` (reglas), `src/servicio.js` (operaciones), `src/xlsx.js` (Excel), `src/google.js` (Google), `src/importar.js` (lectura de Excel), `src/detectar.js` (reconocimiento de planillas), `src/demo.js` (demostración), `src/camara.js` y `src/app.js` (pantallas).

```text
npm run construir   # genera apps-script/Codigo.gs
npm test            # construye y ejecuta las pruebas
```
