# La Familia Rotisería y Viandas — Contexto de negocio

> Información relevada con la dueña (jun 2026) y carta actualizada por WhatsApp (oct 2026).
> Fuente de verdad del dominio para el tenant `lafamilia`. El catálogo de `prisma/seed.js` coincide con esta carta.

## El negocio

- **Nombre:** La Familia Rotisería y Viandas.
- **Ubicación:** Concordia.
- **Tagline:** "La solución a tu almuerzo o cena. Viandas caseras + rotisería. Delivery. Pedidos por WhatsApp."
- **Lemas en la carta:** "¡Come rico, casero y sin gastar de más!" · "Hecho en casa con amor".
- **Estado:** funciona bien; el objetivo es mejorar la atención, no reinventar la operación.

## Cómo operan hoy

- **Instagram:** `@lafamiliarotiseriayviandas` (oct 2026: 870 seguidores, 52 publicaciones; en jun 2026 eran ~373 y 15). Bio: "Concordia. MENÚ DEL DÍA $6.000. Comida casera lista para disfrutar. Almuerzos y Cenas. Rotisería. Delivery. Pedí por WhatsApp". Publican el menú del día, reels y destacados (Olla Solidaria, Comidas, Clientes, Pedidos, Menú, Nosotros).
- **Grupo de WhatsApp:** "Menú del día | La Familia", creado 16/4/26. **220 miembros** en oct 2026 (72–80 en jun). Ahí publican el menú **todos los días**. El sitio no muestra el link de invitación (`whatsappGroup` queda vacío a propósito): el grupo queda para quien ya está, y los pedidos nuevos entran por la web.
- **WhatsApp Business:** `wa.me/+5493455086144` (+54 9 3455 08-6144). Perfil: "Horarios de lunes a sábado de 10hs a 14:30hs y de 20hs a 1:00hs. Envíos a domicilio en Concordia, Entre Ríos. Pedí la carta por Whatsapp. Pedí unirte al grupo del menú." Dirección: **Balcarce 107, E3202 Concordia, Entre Ríos**.
- **Pedidos:** por WhatsApp, contestados **manualmente**.
- **Delivery** y retiro.
- **Referencia que pidió la dueña (oct 2026):** una carta web tipo fu.do (`menu.fu.do/craftconcordia/qr-menu`): categorías arriba, agregar con un toque, pedido abajo.

## Problema principal (validado con la dueña)

- *"¿Qué es lo que más te preguntan por WhatsApp?"* → **"Siempre piden la carta o qué menú hay hoy."**
- No alcanzan a responder rápido porque **están cocinando**.
- Los avisos automáticos de pedidos por WhatsApp Cloud ya están implementados (ver [Notas para próximas fases](#notas-para-próximas-fases)).

## Ritmo del día (validado con la dueña)

- *"¿Qué sale más, la roti o las viandas?"* → **"Ambas. Depende la hora. Al mediodía viandas y a la noche roti."**

## Menú del día y menú semanal

El menú del día cuesta **$6.000** y es comida al plato casera hecha en el día. La dueña y sus empleados pueden configurar desde el panel una descripción para cada día de lunes a domingo. La carta pública destaca el día actual y también muestra la semana completa. Un día vacío aparece como **“Consultar”**.

## Carta completa (cartel del local)

Precios en pesos argentinos.

**Pizzas:** Muzzarella $10.000 · Napolitana $13.000 · Fugazza $12.000 · Provenzal $12.000 · Jamón y huevo $15.000 · Alemana $17.000 · A caballo $18.000

**Tartas** (jamón y queso / verdura / choclo / cebolla y queso — consultar stock): Jamón y queso $13.000 · Verdura $11.000 · 1/2 tarta $7.000 · Mini tarta $4.000

**Empanadas:** Jamón y queso o verdura $1.500 c/u · Carne $2.000 c/u · 6: $9.000 · 12: $18.000

**Sánguches de milanesa** (rinden dos personas): Gigante de carne $15.000 · Gigante de pollo $12.000 · El Llorón de carne $15.000 · El Llorón de pollo $12.000

**Hamburguesas** (salen con papas): Completa $12.000 · Doble carne $13.000 · Doble cheddar $15.000 · Vegetariana $10.000

**Hamburpizza:** 1/2 $15.000 · Entera $25.000

**Pizzanesa:** 1/2 $15.000 · Entera $25.000

**Adicional:** Papas fritas $3.000, solo para sánguches de milanesa, hamburpizza o pizzanesa.

**Papas fritas:** Bandeja mediana $5.000

**Comida al plato:** Tortilla simple $8.000 · Tortilla rellena $10.000

**Pastas** (salsas: fileto, blanca o boloñesa): Tallarines caseros $6.000 · Ravioles $6.000 · Ñoquis $6.000 · Canelones $7.000 · Lasaña $7.000

**Sánguches de miga y tostados:** Tostados $5.000 · Miga simples $7.000 · Miga triples $9.000

**Postres:** Budín de pan o flan, porción grande $3.000 · Postre en pote $4.500 · 2 postres en pote $8.000

**Menú del día:** $6.000

## Objetivo del sistema (visión)

Web con **pedidos automáticos** que reemplace la dependencia del grupo de WhatsApp:

- Cliente elige productos desde la web (menú del día o carta) → genera el pedido.
- **Notificación automática por WhatsApp al negocio** (a Nicki) + **confirmación automática al cliente**.
- Objetivo: reducir mensajes repetitivos ("qué hay hoy" / "qué hay disponible") y **acelerar ventas** sin frenar a quien está cocinando.
- El grupo de WhatsApp actual es **solo informativo (no interactivo)**; la web aporta la parte transaccional.

## Medios de pago

- **Efectivo**
- **Transferencia**
- **Saldo** (a evaluar)
- **MercadoPago** (más adelante)

## Delivery

- **Cobertura:** casi toda la zona.
- **Logística:** motos tipo Uber.
- **Costo de envío:** mínimo **$2.000**, máximo **$5.000**.
- También hay **retiro** en el local.

## Horarios de atención

Relevados con la dueña en jun 2026:

- **Lunes a sábado:** 10:00–14:00.
- **Domingos:** 11:00–15:00.
- **Tarde/noche (todos los días):** 19:30–00:00.

Perfil de WhatsApp Business en oct 2026 (es lo que muestra el sitio, en `siteProfiles.ts`): **lunes a sábado 10:00–14:30 y 20:00–01:00**. Las dos fuentes difieren (domingos, cierre nocturno): confirmar con la dueña y ajustar el perfil.

- Mediodía → predominan **viandas**; noche → predomina **rotisería** (ambos importantes).

## Productos (matiz relevado)

- **Viandas:** mayormente fijas, pero van cambiando.
- **Rotisería:** varía según disponibilidad.
- El **menú diario** se publica hoy en el grupo de WhatsApp.

## Decisiones del proyecto

- **Dominio público:** `lafamiliaroti.com`. El `slug` interno sigue siendo `lafamilia`.
- Mantener la lógica actual pero mejorada con link a WhatsApp y **pedidos automáticos**.
- **Sitio público (oct 2026):** usa el sitio rediseñado de rotisería (ver [ARCHITECTURE](../ARCHITECTURE.md)). Marca negra con isologo de tenedor y cuchillo, Cinzel para "LA FAMILIA · Rotisería y viandas" e Inter para el texto. Muestra "Abierto/Cerrado ahora", dirección, horarios, WhatsApp e Instagram; esos datos están en `siteProfiles.ts` y no en la base. El menú del día se toma de la categoría cuyo nombre matchea "Menú del día" y de `RotisserieTenantSettings.weeklyMenu`.
- **Pantalla:** menú del día destacado con la semana plegada, chips de categorías fijos arriba, "+" por producto, barra inferior con el total y checkout en una hoja. La confirmación da un código corto y vuelve a la carta, sin pedir un WhatsApp extra.

## Notas para próximas fases

- Mantener sincronizada esta fuente con cambios de carta confirmados por la dueña.
- WhatsApp Cloud de pedidos: plantillas `rotisserie_new_order` y `rotisserie_order_received`, idioma `es_AR`, en la cuenta de La Familia. La carga de credenciales es `scripts/provision-lafamilia-whatsapp.ts`. Responder "qué hay hoy" / "la carta" sigue pendiente.

### `rotisserie_new_order` (al negocio, 8 variables)

Entró un pedido nuevo a La Familia.

Cliente: {{1}}
Teléfono: {{2}}
Entrega: {{3}}
Dirección: {{4}}
Pidió: {{5}}
Nota: {{6}}
Pago: {{7}}
Total: {{8}}

A prepararlo.

Ejemplos, en orden: María, +5493455000000, Delivery, San Luis 123, 1x Menú del día, Sin cebolla, Efectivo, $8.000. Si es retiro, {{4}} dice "Retiro en el local".

### `rotisserie_order_received` (al cliente, 3 variables)

Hola {{1}}, ya quedó tu pedido en La Familia.

Pediste: {{2}}
Total: {{3}}

En un rato te escribimos para confirmar. Hecho en casa.

Ejemplos: María, 1x Menú del día, $8.000.

- Capturas de referencia (cartel, IG, grupo de WhatsApp) guardadas en la carpeta `assets/` del proyecto.
