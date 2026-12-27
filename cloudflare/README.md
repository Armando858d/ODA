> Actualización 19 de octubre: seguir [Activar tienda](../docs/ACTIVAR-TIENDA.md). Requiere migración 0004 antes del Worker.

> Guía actual de la tienda y el administrador: [Implementación](../docs/IMPLEMENTACION.md).

# ODA · Cloudflare Workers + D1

## Avisos del panel ARTBAN

Abre [el panel](https://armando858d.github.io/ODA/admin.html) en el celular. Toca **Instalar app del panel** o usa **Compartir → Agregar a pantalla de inicio** en Safari. Abre el ícono de ARTBAN, inicia sesión y toca la campana. Elige **Activar avisos**, acepta el permiso y toca **Enviar aviso de prueba**.

Cada equipo tiene su propia suscripción. Usa la campana para desactivarla antes de dejar de usar un dispositivo compartido. Cerrar sesión borra la clave del panel en memoria y conserva las notificaciones. Los avisos omiten los datos de los clientes. Para ver los detalles hay que entrar al panel.

El servicio `oda-avisos` comprueba cada minuto las nuevas solicitudes registradas en la tienda y los pedidos con enlace de pago de producción. Un pedido nuevo puede tener el pago pendiente. Las consultas directas de WhatsApp quedan fuera de este registro.

El servicio tiene su propia configuración en `wrangler.push.jsonc`. Verifica la sesión con el enlace interno a `oda-pagos`. Usa la base de la tienda y guarda las suscripciones en tablas separadas. Aplica `push-schema.sql` una sola vez por base. La variable secreta `VAPID_KEYS` de Cloudflare contiene las claves de Web Push. Consérvala en las actualizaciones para mantener activas las suscripciones.

Desde esta carpeta, ejecuta `pnpm install --frozen-lockfile`, `pnpm test` y, para publicar solo los avisos, `pnpm exec wrangler deploy --config wrangler.push.jsonc`. En el [estado del servicio](https://oda-avisos.oda-pagos-cloudflare.workers.dev/health), `scheduler` indica si se completó un ciclo en los últimos cuatro minutos.

Backend de Checkout Pro adaptado al plan gratuito de Workers/D1, sujeto a las cuotas de Cloudflare. La tienda continúa en GitHub Pages. No requiere Render ni un disco contratado.

## Despliegue realizado

- Worker: `oda-pagos`
- API: https://oda-pagos.oda-pagos-cloudflare.workers.dev
- Base D1: `oda-pedidos`, binding `DB`
- Tienda: https://armando858d.github.io/ODA/index.html
- Comprobación de base de datos: `/api/health`
- Configuración pública: `/api/config`
- `MP_MODE=test`, `PAYMENTS_ENABLED=false`, inventario inicial cero.
- `STATUS_SIGNING_SECRET` generado y guardado como secreto de Cloudflare. No regenerarlo: invalida los enlaces anteriores de consulta de pedidos.

## Lo que falta para probar Mercado Pago

En Cloudflare > Workers & Pages > oda-pagos > Settings > Variables and Secrets, guardar como **Secret**:

| Nombre | Contenido |
| --- | --- |
| MP_ACCESS_TOKEN | Access Token de la cuenta correspondiente al entorno de prueba |
| MP_WEBHOOK_SECRET | Secreto de firma de Webhooks de la integración |
| MP_COLLECTOR_ID | ID numérico del vendedor correspondiente al token |

No subir esas credenciales al repositorio ni compartirlas en chats. La Public Key del frontend no sustituye el Access Token.

Registrar en Mercado Pago la notificación de pagos:
`https://oda-pagos.oda-pagos-cloudflare.workers.dev/api/webhooks/mercadopago`

Las variables no secretas están en `wrangler.jsonc`. Si se cambian desde el panel, actualizar también este archivo antes de volver a desplegar: Wrangler publica las variables del archivo.

Antes de habilitar pruebas, confirmar al menos una modalidad:

- `PICKUP_CONFIRMED=true`: recolección acordada, cargo cero.
- `SHIPPING_RATES_CONFIRMED=true`: aceptar las tarifas configuradas en `SHIPPING_LOCAL`, `SHIPPING_CENTRO`, `SHIPPING_NACIONAL`. Son tarifas fijas por rangos de CP, sin consulta de cobertura a paqueterías.

Declarar únicamente existencias reales. Ejemplo de comando para fijar cinco Venom sin pintar disponibles (acabado 0; pintado es 1):

```sh
pnpm exec wrangler d1 execute DB --remote --command="UPDATE inventory SET stock=5 WHERE product_id='venom-001' AND variant=0"
```

Configurar `PAYMENTS_ENABLED=true` solo cuando esté listo el entorno de prueba. Hacer pruebas con usuarios/tarjetas de prueba del proveedor y comprobar aprobación, rechazo, pendiente, webhook, importes, retorno y reembolso. Las 14 pruebas automatizadas usan un proveedor simulado: no sustituyen estas comprobaciones.

Para producción, configurar las credenciales adecuadas, `MP_MODE=live` y confirmar stock, envíos y condiciones de venta. No hay promesa de meses sin intereses: el máximo de 12 cuotas depende de lo que Mercado Pago permita y muestre al comprador.

## Mantenimiento

Con Node 22+ y pnpm:

```sh
pnpm install --frozen-lockfile
pnpm test
pnpm exec wrangler login --scopes account:read user:read workers:write workers_scripts:write d1:write
pnpm exec wrangler d1 migrations apply DB --remote
pnpm run deploy
```

No ejecutar migraciones de pruebas ni rellenar inventario ficticio en la base remota. Las migraciones iniciales solo crean tablas e inventario a cero; el registro de migraciones evita repetirlas.

El catálogo editable en D1 es la autoridad de precios del checkout y de las promociones. `src/catalog.mjs` conserva el catálogo base para validación de respaldo. Los lienzos personalizados siguen por cotización; no hay regalos automáticos.

Cada pedido reserva stock mediante una transacción D1 y triggers. Una misma clave de intento no crea dos preferencias. Si Mercado Pago no responde, el pedido conserva la reserva y queda para revisión; no liberar unidades sin conciliar primero con el proveedor. Hay panel administrativo e integración con Envia.com. No hay liberación automática de reservas; ver ../docs/IMPLEMENTACION.md para el flujo actual.

El estado se verifica contra la API de Mercado Pago: monto, moneda, vendedor, modo y referencia. La consulta exige un token firmado y no devuelve nombre, correo o domicilio. El código no guarda datos de tarjeta. Los logs de observabilidad están desactivados para evitar registrar enlaces con tokens; no registrar cuerpos ni encabezados sensibles al depurar.

El límite de solicitudes incluido es por instancia del Worker, no una cuota global. Revisar métricas y reforzar las reglas de Cloudflare antes de una campaña de tráfico alto. Los límites gratuitos pueden interrumpir el servicio al agotarse; no se contrató un plan de pago. Gestionar acceso, retención y respaldos de D1 porque almacena datos de pedidos.

## Pruebas

`node --test test/*.test.mjs`: precios del servidor, datos inválidos, rollback, idempotencia, concurrencia, falta de stock, respuesta incierta, validación de pago, reembolsos, notificación adelantada, firmas, consulta protegida y CORS. SQLite ejecuta el SQL real de las migraciones con un adaptador del contrato transaccional de D1. La migración remota y el endpoint de salud se verifican separadamente.

## IVA y pedidos personalizados

En Productos captura el precio base y el adicional sin IVA. El catálogo aplica las promociones y suma el 16 % por pieza con acabado. Los importes se redondean a centavos por unidad. La tarifa de paquetería se suma tal como llega del proveedor. El servidor compara el importe de las piezas con lo que vio el comprador antes de reservar existencias.

En Cotizaciones ingresa la base del encargo completo y guarda para compartir la respuesta por WhatsApp. Si el cliente acepta, toca **Convertir en pedido** y confirma. Desde Pedidos puedes generar un enlace de Mercado Pago por el total acordado, vigente siete días. Acuerda la entrega por separado. Crear el pedido no reserva piezas de catálogo. Los mensajes se revisan y envían desde WhatsApp.

La migración `0009_artban_sales.sql` conserva las cotizaciones anteriores sin recalcular sus importes. Cada aprobación verificada genera un registro único por pedido para el servicio de avisos. Los pagos de prueba quedan excluidos. Abre de nuevo la app después de actualizar para cargar el receptor de avisos.

Para publicar una nueva versión de pagos conservando la configuración activa, usa `pnpm exec wrangler versions upload --config wrangler.live.jsonc --keep-vars` y comprueba la configuración y el catálogo en la vista previa antes de activar la versión. El archivo `wrangler.jsonc` contiene valores iniciales diferentes de producción.

## PDF para el cliente

Guarda la solicitud como **Cotizada** con su precio base. El botón **Generar cotización PDF** también aparece en los pedidos personalizados. En un celular compatible, elige compartir y selecciona el contacto en WhatsApp. También puedes descargar el PDF y adjuntarlo al chat como documento.

La app genera el archivo en el navegador con pdf-lib 1.17.1 y qrcode-generator 1.4.4, cargados desde el sitio solo cuando hacen falta. El PDF individual omite notas internas y se genera por separado del archivo administrativo. El servidor consulta la cotización guardada y devuelve los datos necesarios a la sesión privada. Los importes antiguos se respetan sin inventar un desglose.

El enlace firmado abre `cotizacion.html` con el folio, el total y la vigencia. La consulta pública nunca devuelve el nombre, el teléfono, el correo ni las notas. La vigencia máxima es de siete días, limitada por la fecha de archivo de la solicitud o el vencimiento del enlace de Mercado Pago que ya exista. Abrir el PDF o consultar la propuesta no crea un pedido. Al confirmar el cliente, se reutiliza el flujo de conversión y pago. El enlace no permite pagar cuando el importe ya no coincide o el pedido ya está aprobado. Si el estudio cierra la solicitud sin convertirla, se bloquea el pago.

Para actualizar esta función, despliega primero la versión de Cloudflare y después la app de GitHub Pages. No hace falta otra migración después de la 0009.
