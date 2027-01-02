# Decisiones técnicas

Por qué el sistema es como es. El cómo está en [ARCHITECTURE](ARCHITECTURE.md) y lo pendiente en [CURRENT_STATE](CURRENT_STATE.md).

## Plataforma

- **Un monolito y una base, aislados por `tenantId`.** Los repositorios de cada módulo quedan como punto de corte si un vertical necesita otro datasource.
- **Verticales en `src/modules` y HTTP en `src/app`.** Separa las reglas de turnos y pedidos de Next.js. La composición es explícita (`build*`) para no sumar un framework de inyección.
- **Rewrites de hosts en `next.config.js`.** Van ahí porque tienen que aplicarse antes de llegar a la página.
- **Tenant resuelto en el servidor en las APIs nuevas.** El cliente no es fuente de verdad del `tenantId`. El alta clásica y los pagos conservan la forma anterior.
- **Secretos por tenant en la base.** Cada negocio tiene sus credenciales de WhatsApp y Mercado Pago. Solo la clave de cifrado es global.
- **Admin con clave de negocio y de soporte, sin usuarios.** Alcanza para un panel por local. La de soporte no se entrega al negocio y se rota por script. La sesión va firmada y atada a la clave para impedir falsificaciones y revocarla al cambiar la clave, sin tabla de sesiones. El límite de intentos es por tenant e IP para que un tercero no pueda bloquear al dueño.
- **Notificaciones detrás de `NotificationSender`.** El caso de uso no conoce WhatsApp y un fallo de envío no hace perder un turno o un pedido.
- **Seed no destructivo.** Correrlo de nuevo no puede pisar la configuración de un negocio. Auth e integraciones van en scripts aparte. Regla: `.cursor/rules/tenant-provisioning.mdc`.
- **Sitios rediseñados en paralelo, activados por perfil.** Permiten cambiar un negocio sin arriesgar los que siguen en la interfaz clásica.
- **Vista previa del link sin base.** Meta y WhatsApp piden `/` para armar la tarjeta del link. Esa lectura solo necesita título y descripción, que ya están en código. Responderles sin Prisma evita despertar Neon cuando el link está en un perfil o en una historia.

<a id="barberia"></a>
## Barbería

- **Un barbero implícito por local.** Alcanza para una sola agenda sin modelar equipo.
- **Servicios fijos en código.** Pasarlos al admin queda para cuando el negocio lo pida.
- **Una sola zona horaria.** Todos los locales operan en Argentina.
- **Dos altas separadas.** El `save` clásico borra el `CANCELLED` del mismo horario y MG necesita conservar los turnos vencidos para los pagos tardíos. Mantener a Rufian en su alta y su formulario lo protege de los cambios de MG.
- **Una sola alta para MG, con el calendario prendido o apagado.** Así MG nunca borra turnos cancelados, guarda el total, cobra el monto del servidor y trata igual los pagos tardíos en los dos estados.
- **Índice único solo sobre turnos activos.** Permite conservar turnos vencidos y volver a vender ese horario sin duplicar turnos activos.
- **Vencimientos sin cron.** Liberar el horario cuando alguien lo consulta alcanza. Un cron mantendría Neon despierto sin cambiar el resultado.
- **Confirmación de Mercado Pago solo desde su API.** La redirección del navegador no prueba un pago.
- **Reintegros y excepciones manuales.** El plazo depende del WhatsApp del cliente, que el sistema no ve. Las reglas están en [mgbarber-design](tenants/mgbarber-design.md).
- **Breakpoints de Tailwind en MG.** Reemplazan las container queries del prototipo.

## Rotisería

- **Dinero en centavos enteros.** Evita errores de redondeo. En barbería alcanzan los pesos enteros.
- **Catálogo editable desde el admin.** La carta cambia y la maneja el propio negocio.
- **Stock ausente = ilimitado.** Solo algunos productos llevan control de stock.
