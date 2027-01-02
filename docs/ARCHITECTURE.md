# Arquitectura

Cómo está armado el sistema. El porqué está en [DECISIONS](DECISIONS.md) y el estado en [CURRENT_STATE](CURRENT_STATE.md). Cada negocio tiene su documento: [MG Barber](tenants/mgbarber-design.md), [La Familia](tenants/lafamilia-business-context.md) y [Yoni 24/7](tenants/yoni247-business-context.md).

Un proceso Next.js, un `PrismaClient` y una base PostgreSQL. Los módulos no tienen base ni deploy propios. La separación es de carpetas y de quién puede importar a quién.

## Mapa

```text
src/middleware.ts         si pide el robot de vista previa, responde HTML sin base
src/app/                  shell: páginas, layouts, route handlers, server actions
  publicTenantHosts.ts    dominio público → slug y vertical
  publicSiteMetadata.ts   título y descripción públicos, sin base
  linkPreviewCrawler.ts   HTML de vista previa para Meta y WhatsApp
  page.tsx                home de plataforma, o el sitio del tenant si el host matchea
  Shell.tsx               marco según host y ruta
  platform/               panel de plataforma: directorio de tenants y componentes
  admin/                  login y paneles (barbería y rotisería)
  api/barbershop/         altas de turno, Mercado Pago y vencimientos
  api/rotisserie/orders/  alta de pedido
  [tenantSlug]/           páginas por slug
src/modules/barbershop/   turnos
src/modules/rotisserie/   carta y pedidos
src/modules/integrations/ tipos de config WhatsApp y Mercado Pago
src/core/                 tenancy, Prisma, notificaciones y crypto
prisma/                   schema, migraciones, seed
scripts/                  provisioning puntual (no corre en el request path)
```

Dentro de un módulo vertical:

- `domain`: entidades, value objects, reglas puras, contratos de repositorio. Sin Next, Prisma ni `fetch`.
- `application`: casos de uso (`*Service`) y DTOs (`Command` / `Query`).
- `interface/http`: controllers y validación del body.
- `infra`: repositorios Prisma, composición (`infra/container/build*`) y settings.

## Dependencias

Dirección esperada: `app` → `interface` / `container` → `application` → `domain`, e `infra` implementa contratos del dominio. `src/app` debería limitarse a traducir HTTP/UI.

`core` puede usarlo cualquier módulo. Un módulo vertical no debe importar el dominio de otro. `modules/integrations` lo usan los containers y las rutas de pago; no es un vertical.

Composición manual, sin contenedor de DI: `buildCreateBarbershopAppointmentController`, `buildCreateOrderController`, `buildGetCatalogService`, etc. Crean repositorios Prisma y el `NotificationSender` del tenant.

Imports relativos. `tsconfig.json` no define `paths`.

### Excepciones a las capas

Estas piezas no siguen controller → service → repository. No copiarlas al extender un módulo:

- Mercado Pago habla con Prisma y con la API desde `src/app/api/barbershop/payments`.
- El admin lee y escribe Prisma en los paneles y en las server actions.
- Las rutas `/api/barbershop/mg/*` y `depositActions.ts` llaman directo a `depositService.ts`, que usa Prisma.
- `CreateOrderService` lee `rotisserieTenantSettings` con Prisma.
- El perfil público de barbería lee settings con SQL crudo.

## Multi-tenant

Tabla `tenants`. Las tablas de negocio llevan `tenantId`, incluidos los ítems de pedido.

- Por host: `resolvePublicTenantByHost` en `src/app/publicTenantHosts.ts`.
- Por slug de URL: `resolveTenantContextBySlug` devuelve `{ tenantId, tenantSlug }`. `TenantContext` es solo esa pareja; no hay middleware de tenant ni usuario de request.
- Vista previa del link: `src/middleware.ts` reconoce `facebookexternalhit` y `WhatsApp` en `GET /` de un host público y responde título y Open Graph desde código. Esa respuesta no consulta Prisma. Una persona sigue la home normal.
- En APIs: rotisería y `/api/barbershop/mg/*` reciben `tenantSlug` y el servidor resuelve el id. `POST /api/barbershop/appointments` y las rutas de pago reciben `tenantId` (y en pagos `appointmentId`) y filtran con ese par.

Hosts, todos con `www`: `mgbarber.xyz`, `rufianbarbershop.com`, `lafamiliaroti.com`, `yoni24hs.com`. `next.config.js` repite los de La Familia y Yoni para rewrites (`/privacy`, `/terms`, `/order/:id`) y para redirigir `/{slug}/...` a `/`. Un dominio nuevo no obtiene esos rewrites solo.

En un host público, `/` renderiza la vertical del tenant y `Shell` oculta la navegación de la plataforma.

## Datos

Un datasource Prisma (`DATABASE_URL`). Modelos: `Tenant`, `TenantAuth`, `TenantIntegration`, settings, clientes, turnos y señas de barbería, catálogo y pedidos de rotisería. No hay tablas de usuarios, membresías ni gimnasio.

Rotisería guarda precios y envío en centavos enteros (`*InCents`); el admin convierte al guardar. Barbería usa pesos enteros (`*InArs`).

El seed (`prisma/seed.js`) crea tenants de demo (`crown`, `heritage`, `northline`), las dos barberías reales, La Familia y Yoni. Tenants, settings y catálogo se crean sin pisar filas (`update: {}`). Los clientes de barbería del seed sí actualizan nombre y teléfono si el número existe.

## Autenticación

No hay usuarios finales ni sesión de cliente.

El login acepta `TenantAuth.adminPasswordHash` (negocio) o `supportPasswordHash` (soporte) y registra el slug y cuál coincidió. El panel solo reemplaza la clave del negocio y exige la actual. `scripts/set-support-password.ts` carga o rota la de soporte; si además recibe `ADMIN_PASSWORD` y el negocio no tiene clave, la crea. Fuera de producción, `admin-local` entra cuando las dos están vacías. En producción un tenant sin clave no admite ingreso.

La sesión es una cookie httpOnly por tenant, `admin_session_{slug}`, de 12 horas. Lleva `tenantId`, slug, tipo de acceso y vencimiento, firmados con HMAC-SHA256 (`src/core/crypto/adminSessionToken.ts`). `isAdminAuthenticated` en `src/app/admin/auth.ts` verifica firma, vencimiento y tenant. La firma incluye el hash de la clave usada, sin guardarlo en la cookie: cambiar o rotar esa clave cierra sus sesiones, y quien la cambia desde el panel recibe una nueva.

`ADMIN_SESSION_SECRET` debe tener al menos 32 bytes aleatorios en hex o base64, uno distinto por entorno. Sin un valor válido el login queda deshabilitado y ninguna sesión vale. Cambiarlo cierra todas las sesiones.

Login y cambio de clave admiten, cada uno, 5 intentos fallidos cada 15 minutos por tenant e IP, contados en memoria. Un acierto reinicia la cuenta.

- Producción: `/admin` elige el panel según el host. `/{slug}/.../admin` responde 404.
- Local: `/admin` redirige a MG Barber y el admin por slug está disponible.

Las server actions de `actions.ts` y `depositActions.ts` revisan la cookie y resuelven el tenant desde el slug autenticado.

## Integraciones

`TenantIntegration` es única por `(tenantId, provider)`, con `provider` `whatsapp` o `mercadopago` y `config` JSON. Los tokens van cifrados con AES-256-GCM (`src/core/crypto/crypto-utils.ts`), que exige `ENCRYPTION_KEY` de 32 bytes en hex al importarse.

WhatsApp sale por Graph API `v19.0`, idioma por defecto `es_AR`. Un fallo de envío no revierte el turno ni el pedido.

- Barbería: `WebhookNotificationSender` manda `barbershop_appointment_v2` al primer teléfono de `recipientPhones` y `barbershop_confirmation_v2` al cliente. `sendApprovedTemplate` envía las plantillas propias de [MG](tenants/mgbarber-design.md#whatsapp).
- Rotisería: `RotisserieOrderNotificationSender` manda `rotisserie_new_order` a cada dueño y `rotisserie_order_received` al cliente. Nombre, nota y dirección se sanitizan. Sin credenciales usa `ConsoleNotificationSender`. El formato de cada plantilla está en el documento del tenant.

Scripts: `migrate-to-tenant-integrations.ts`, `update-whatsapp-token.ts`, `provision-mgbarber-mercadopago.ts`, `provision-yoni247.ts`, `provision-lafamilia-whatsapp.ts`, `set-support-password.ts`, `update-lafamilia-catalog.ts`.

## Estilos

Tailwind 3.4 sin preflight, con reset acotado a `.mm-root` (plataforma), `.rs-root` (rotisería) y `.bs-root` (MG). Los sitios rediseñados traen su propio marco; admin y páginas legales siguen en `site-main`. Rufian, Yoni y los admins usan el CSS clásico de `globals.css` (`.agenda-*`, `.booking-*`, `.tenant-card`, `.button`), que no se puede borrar mientras alguno lo use.

<a id="barberia"></a>
## Barbería

Un barbero implícito por tenant: `barberId = "{slug}-main-barber"`. Servicios, duraciones, precios y textos fijos viven en `PrismaBarbershopSiteProfileRepository`. En la base se configuran nombre, descripción, teléfono, maps, grilla semanal, slots express y si se pide anticipación. Sin teléfono, el sitio responde 404.

Agenda en `America/Argentina/Buenos_Aires`, offset fijo `-03:00`. Anticipación de 60 minutos, 30 en express, salvo que el admin active **Sin anticipación**: ahí se reserva hasta que empiece el horario. Las dos altas rechazan cruces por duración, reutilizan o crean `BarbershopCustomer` por teléfono y nombre, y tienen rate limit en memoria (10 pedidos / 60 s por IP). Un nombre distinto con el mismo teléfono crea otro cliente: no se renombran los turnos anteriores.

`BarbershopTenantView` elige el sitio según `site/siteProfiles.ts`.

### Alta clásica (Rufian)

1. `GetBarbershopSiteProfileService` arma los slots de hoy y `AppointmentBookingForm` los muestra. El perfil de MG no arma esa grilla: el sitio nuevo pide horarios a `/api/barbershop/mg/availability`.
2. `POST /api/barbershop/appointments` toma duración y precio del catálogo. Acepta efectivo o Mercado Pago y responde 410 a MG.
3. `CreateBarbershopAppointmentController` → `CreateBarbershopAppointmentService`.
4. Al guardar, el repositorio borra un `CANCELLED` del mismo inicio. El turno queda tomado y avisa por WhatsApp al crearse, también con Mercado Pago.

### Alta de MG

Reglas y pantallas en [mgbarber-design](tenants/mgbarber-design.md).

- UI: `src/app/[tenantSlug]/barbershop/site/`. `useAppointmentBooking` guarda el estado; `PaymentReturnSite` y `AutoRefresh` resuelven el retorno de pago.
- API: `GET /api/barbershop/mg/calendar`, `GET .../availability`, `POST .../bookings`, `GET .../booking-status`.
- Reglas puras: `src/modules/barbershop/domain/booking/` (`depositRules.ts` con transiciones válidas, `bookingWhatsappNotice.ts`).
- Servicio: `src/modules/barbershop/infra/deposits/`. `createBooking` calcula todo en el servidor y escribe en una transacción con `pg_advisory_xact_lock` por barbero. `mgCalendarFlag.ts` lee el interruptor, `scheduleExceptions.ts` resuelve el día y `depositWhatsappTemplates.ts` elige plantillas.
- Admin: `DepositAdminSection.tsx` y `depositActions.ts`.

Datos (migraciones desde `20261214170000_add_barbershop_deposits`):

- `barbershop_appointments`: `totalInArs`, `depositRequired`, `depositAmountInArs`, `depositMethod`, `depositStatus`, `holdExpiresAt` (solo Mercado Pago), `mpPaymentId`, `rescheduledOnce`, `businessWhatsappSent` y `clientWhatsappSent` (null = todavía no correspondía). Los turnos clásicos quedan con `depositRequired=false` y `totalInArs` nulo.
- `barbershop_tenant_settings`: `transferAlias`, `transferCbu` (se muestra como CVU), `transferHolder`, `bookingLimitDate`, `mpHoldMinutes`, `mgCalendarEnabled` (default `false`).
- `barbershop_deposit_dates` y `barbershop_schedule_exceptions`, únicas por tenant y fecha.
- `barbershop_appointment_events`: historial append-only, sin FK al turno.
- `barbershop_payment_events`: único por proveedor, pago y estado.
- `depositStatus`: `pending_payment`, `pending_transfer`, `pending_cash`, `confirmed`, `pending_reschedule`, `expired`, `cancelled`, `rescheduled`. `expired`, `cancelled`, `pending_reschedule` y `rescheduled` dejan el turno en `CANCELLED`.

`expireStaleHolds` vence retenciones al consultar disponibilidad, reservar, reprogramar, ver el estado o abrir el panel. Si hay un pago aprobado registrado, confirma en vez de vencer. Armar el perfil público no vence retenciones. `/api/barbershop/maintenance/expire` (con `CRON_SECRET`) hace el mismo barrido y no está programado.

### Índice y baja de turnos

`barbershop_appointments_active_slot_key` es un único parcial (`WHERE status = 'SCHEDULED'`) creado en SQL en `20261214180000_partial_unique_appointment_slot`. No figura en el schema: revisar que un `migrate dev` no lo borre. Un choque se responde 409.

Cancelar un turno sin seña desde el admin borra la fila (`deleteMany`). Los turnos con seña se cancelan desde su sección.

### Mercado Pago

- `GET /api/barbershop/payments/config`: public key.
- `POST /api/barbershop/payments`: cobro con el token del Brick.
- `POST /api/barbershop/payments/preference`: Checkout Pro.
- `POST /api/barbershop/payments/webhook`: consulta el pago real a la API y actualiza `paymentStatus`.

El turno se crea antes con `paymentStatus = pending`. Con `MERCADOPAGO_WEBHOOK_SECRET`, el webhook exige `x-signature` (HMAC SHA-256) para todos los tenants. Sin ella, prueba el payment id con el token de cada tenant.

En MG, el servidor fija el monto y rechaza turnos vencidos o pagados. La idempotencia es estable por turno y token de tarjeta. `applyMercadoPagoPayment` deduplica, valida el monto y nunca degrada un turno pagado. Rufian usa `applyDayMercadoPagoStatus`.

## Rotisería

1. `/{slug}/rotisserie/carta` (o `/` en su dominio) renderiza `RotisserieTenantSite`. Con perfil en `rotisserie/site/siteProfiles.ts` (La Familia) usa el sitio rediseñado; si no, `LegacyRotisserieCatalog` + `OrderExperience` (Yoni).
2. `POST /api/rotisserie/orders` resuelve el tenant desde `tenantSlug`.
3. `CreateOrderService` valida teléfono AR, productos y stock, suma el envío, persiste en `pending` y notifica.

Categorías y productos tienen nombre normalizado único, visibilidad, orden y stock. `stockQuantity` null es sin tope; con número, la carta exige `> 0` y el descuento corre en la transacción del pedido. La carta oculta los no disponibles. Pedido con retiro o delivery, efectivo o transferencia. Sin settings, el envío es 2.500 ARS. `tenantUsesWeeklyMenu` habilita el menú semanal JSON (La Familia) y destaca el día actual. Topes del admin: 30 categorías, 50 productos por categoría, 300 en total.

Sitio rediseñado: `siteProfiles.ts` declara marca, contacto, horarios y categoría del menú del día; `openingHours.ts` calcula abierto/cerrado con franjas que cruzan medianoche; `RotisserieOrderFlow` maneja carrito y checkout; `OrderConfirmation` muestra los últimos 6 caracteres del id.

## Herramientas

- `npx tsc --noEmit` y `npm run lint` (`.eslintrc.json`, `next/core-web-vitals`).
- `npm test`: reglas de seña, plantillas, envío de WhatsApp, validación del alta clásica y, sobre una base en memoria, cambio de estado del calendario y acceso al admin. Cada archivo se agrega a la lista de `package.json`.
- `npm run test:integration`: requiere `TEST_DATABASE_URL` de una base descartable con migraciones. Cubre concurrencia, superposición, retenciones, confirmación manual y pagos.
- `next/font/google` necesita red en el build.
