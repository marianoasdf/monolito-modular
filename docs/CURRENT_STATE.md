# Estado actual

Qué funciona y qué falta. Detalle en [ARCHITECTURE](ARCHITECTURE.md), [DECISIONS](DECISIONS.md) y en cada tenant: [MG Barber](tenants/mgbarber-design.md), [La Familia](tenants/lafamilia-business-context.md), [Yoni 24/7](tenants/yoni247-business-context.md).

## Funciona

- Home de plataforma y sitios por dominio propio.
- Vista previa de WhatsApp, Facebook e Instagram sin consultar la base.
- Rufian: turnos del día en efectivo o Mercado Pago, con aviso por WhatsApp.
- MG Barber: sitio nuevo, calendario con interruptor, señas, transferencia y panel de señas.
- Mercado Pago de barbería: Brick, Checkout Pro y webhook.
- Rotisería: carta, pedidos, descuento de stock y WhatsApp al negocio y al cliente.
- Admin de barbería y de rotisería, con sesión firmada, límite de intentos y cambio de clave.
- Seed no destructivo, lint y tests de barbería.

## Falta

### Seguridad

- Cargar `ADMIN_SESSION_SECRET` en el hosting antes de publicar.
- No se puede revocar una sesión de admin puntual.
- Dejar de confiar en el `tenantId` del cliente en el alta clásica y en pagos.
- Sin `MERCADOPAGO_WEBHOOK_SECRET` el webhook no verifica firma.
- El rate limit, incluido el del login, vive en memoria de cada proceso.

### Producto

- Login de clientes o staff.
- Ciclo del pedido (`confirmed`, `cancelled`) y listado de pedidos en el admin.
- Servicios, ciudad, barrio y texto de horario de barbería editables.
- Recordatorio de WhatsApp 24 h antes del turno.
- Revisión legal del texto de arrepentimiento de MG.
- Confirmar los horarios de La Familia y responder consultas automáticas por WhatsApp.
- Actualizar precios de Yoni. Kiosco y heladería no están modelados.

### Técnica

- Publicar MG: commitear y aplicar sus migraciones.
- CI y tests automáticos de interfaz, brick real y firma del webhook.
- El descuento de stock no verifica si actualizó filas.
- `.env.example` trae un `ENCRYPTION_KEY` inválido.
- Los tenants demo no tienen settings y su sitio da 404.
- Los rewrites de `next.config.js` se mantienen a mano.
- `migrate-to-tenant-integrations.ts` importa `bcrypt`, que no está instalado.
- El seed pisa clientes de barbería existentes.
- `provision-mgbarber-mercadopago.ts` y `provision-yoni247.ts` reemplazan integraciones existentes.
- `allowedDevOrigins` incluye una IP de LAN fija.

## Sin confirmar desde el repo

- Dónde está desplegado y quién opera cada tenant.
- Si las integraciones están cargadas en la base real.
- Si Meta aprobó las plantillas clásicas y de rotisería, y el avance de los pasos de Yoni. Las de MG las dio por aprobadas el negocio.
