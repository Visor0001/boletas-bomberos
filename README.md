# Boletas · Tesorería de Bomberos

Formulario para recibir boletas de compras de una compañía de Bomberos. El sitio se publica en GitHub Pages y la recepción funciona en Google Apps Script, con respaldo en una carpeta privada de Google Drive y aviso por correo al tesorero.

**Formulario publicado:** [Enviar una boleta a Tesorería](https://visor0001.github.io/boletas-bomberos/).

**Nuevo sistema de tesorería:** [cuentas públicas](https://visor0001.github.io/boletas-bomberos/tesoreria/) · [demostración con datos ficticios](https://visor0001.github.io/boletas-bomberos/tesoreria/?demo) · [guía](tesoreria/README.md). Este formulario sigue activo hasta que el nuevo se conecte con Google.

## Qué recibe

- Nombre completo.
- Fecha de compra.
- Número de boleta, conservando ceros iniciales.
- Monto total en pesos chilenos.
- Imagen JPG/PNG o archivo PDF, de hasta 10 MB.
- Concepto o detalle opcional.

## Qué guarda

Cada envío genera un código de recepción. Dentro de la carpeta configurada se organiza así:

```text
Carpeta de Tesorería/
  Registro de boletas · Tesorería [planilla privada]
  2026/
    2026-12/
      2026-12-13_B-20261213-XXXXXXXX_Nombre-Apellido/
        Boleta_0012345.jpg
        B-20261213-XXXXXXXX_resumen.pdf
```

La planilla incluye los datos de compra, enlaces al original y al PDF, estado de revisión y estado del aviso por correo. Su pestaña **Resumen mensual** suma los envíos guardados por mes de compra. Los totales incluyen gastos enviados; la recepción no constituye aprobación ni pago.

El PDF incorpora los datos declarados y la imagen. Si se adjunta un PDF original, se conserva intacto junto con una ficha de resumen. El sistema envía un aviso al correo fijo de Tesorería, con los enlaces privados de cada respaldo.

## Activación

1. Crea un proyecto en [Google Apps Script](https://script.google.com/home).
2. Copia `apps-script/Code.gs` en el archivo **Código.gs**.
3. Agrega un archivo HTML llamado **Index** y copia `apps-script/Index.html`.
4. En **Configuración del proyecto → Propiedades de la secuencia de comandos**, agrega:

   | Propiedad | Valor |
   | --- | --- |
   | `FOLDER_ID` | ID de la carpeta privada de destino. |
   | `NOTIFICATION_EMAIL` | Correo del tesorero, también propietario de la automatización. |
   | `COMPANY_NAME` | Nombre de la compañía; opcional. |

5. Ejecuta **prepararTesoreria** desde el editor con la cuenta del tesorero. Google solicitará autorización para crear archivos, llevar la planilla, generar el PDF y enviar notificaciones. La preparación crea la planilla y un reintento automático de avisos pendientes; no envía boletas de prueba.
6. Selecciona **Implementar → Nueva implementación → Aplicación web**. Configura **Ejecutar como: Yo**. Elige quiénes podrán enviar: miembros con cuenta Google, o cualquier persona con el enlace según las opciones de tu cuenta. Esta decisión habilita el formulario de recepción; no comparte la carpeta ni la planilla.
7. Copia la URL que termina en `/exec` y pégala como `formUrl` en `config.js`.
8. Publica la raíz del repositorio con **Settings → Pages → Deploy from a branch → main → /(root)**.
9. Haz una prueba identificada como prueba y comprueba el original, el PDF, la fila, el resumen y el correo antes de distribuir el enlace.

Mientras `formUrl` esté vacío, el sitio informa que aún no está habilitado; no simula un envío exitoso.

## Privacidad y operación

- Este repositorio contiene código; no deben subirse boletas, nombres de voluntarios, planillas, claves ni datos bancarios.
- La carpeta y la planilla conservan su acceso en Drive. El formulario no devuelve enlaces a los archivos privados ni permite ver envíos anteriores.
- Quien tenga acceso al formulario puede remitir una boleta. No se verifica identidad del remitente; Tesorería debe revisar cada gasto.
- Se validan los datos y la firma del archivo en el servidor. Los textos no se interpretan como fórmulas en la planilla.
- Los reintentos de una misma solicitud y los archivos idénticos con los mismos datos no crean un segundo registro.
- Si falla el correo, la boleta sigue guardada y el aviso se reintenta cada hora. La planilla muestra el estado.
- Si falla el PDF o el archivo, no se confirma la recepción. Un reintento con la misma solicitud retoma el respaldo incompleto.
- Límite inicial de 80 solicitudes nuevas por día para contener el consumo de la cuenta. Puede ajustarse en `APP.maxDaily`. [Google aplica cuotas propias a Apps Script](https://developers.google.com/apps-script/guides/services/quotas), que también pueden afectar los avisos.
- El estado **Revisión** puede cambiarse manualmente a Pendiente, Revisada u Observada. La aplicación no realiza pagos.

## Archivos y desarrollo

No requiere instalar dependencias para compilar o probar. Requiere Node.js para estas tareas:

```text
npm run build
npm test
npm run check
```

`src/` contiene el formulario y sus estilos. La compilación genera `apps-script/Index.html` para copiarlo a Google. Los archivos `index.html`, `portal.css`, `portal.js` y `config.js` sirven el acceso en GitHub Pages. `.local/` está excluido de Git y se reserva para configuración privada y pruebas locales.

Para futuras actualizaciones de Apps Script, crea una nueva versión desde **Implementar → Administrar implementaciones**, manteniendo la dirección pública existente.
