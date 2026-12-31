# MG Barber — Reglas y pantallas

Reglas de negocio y pantallas del sitio de turnos y del panel de MG Barber (slug `mgbarber`). Rufian (`rufianbarbershop`) conserva su sitio, su formulario y su CSS.

- Cómo está armado: [ARCHITECTURE](../ARCHITECTURE.md#barberia)
- Por qué: [DECISIONS](../DECISIONS.md#barberia)
- Qué falta: [CURRENT_STATE](../CURRENT_STATE.md)
- Referencias de diseño: [prototipo original](mgbarber-prototipo.html) (sus datos bancarios, el plazo de 2 h y los 14 días son de ejemplo) y `mgbarber-referencias/`, carpeta local que no se versiona porque tiene datos personales.

## Reglas

### Calendario y agenda

- Todas las fechas y horas son de Argentina.
- **Calendario prendido:** se reserva desde hoy hasta el último día que fija el admin, inclusive. Esa fecha no se corre sola. Si está vacía, solo se reserva hoy.
- **Calendario apagado** (estado inicial): misma pantalla, sin el mes, solo para hoy y sin seña, aunque haya fechas con seña o un último día cargado.
- Prender o apagar el calendario no cancela ni modifica turnos existentes. Siguen en el panel y ocupando su horario.
- La agenda sale de la grilla semanal. Un día sin horarios está cerrado.
- Una excepción por fecha reemplaza solo ese día, con horarios propios o vacío para cerrarlo. Al quitarla vuelve la grilla semanal. Cambiar o cerrar una fecha no cancela turnos tomados. Con el calendario apagado también vale la excepción de hoy.
- Un horario pide 60 minutos de anticipación, o 30 si es express. La grilla tacha los que no llegan y el servidor los rechaza. El admin puede activar **Sin anticipación**: el cliente reserva hasta que empiece el horario. Un horario que ya empezó sigue cerrado. Al volver a pedir anticipación rigen otra vez los 60 y 30 minutos.
- Un horario se tacha y se rechaza si se cruza con la duración de otro turno. Si uno termina justo cuando el otro empieza, entran los dos.

### Medios de pago

- Transferencia, Mercado Pago y efectivo, en ese orden. No hay otros medios.
- La transferencia se ofrece, con el calendario prendido o apagado, solo si el panel tiene alias, CVU (22 dígitos) y titular. Esos datos salen únicamente de los settings del tenant.
- El CVU se muestra solo en la web. Por WhatsApp van alias y titular.
- Sin seña se paga el total. En efectivo o transferencia el turno queda reservado al pedirlo, sin plazo ni confirmación manual.

### Seña

- 50% del total, redondeado hacia arriba al peso. Es obligatoria solo en las fechas que carga el admin, aparte de las excepciones de agenda.
- Se descuenta del total el día del turno. El resto se paga en el local.
- El turno queda confirmado cuando se acredita la seña. Hasta entonces está pendiente.
- **Transferencia** (principal): el WhatsApp pide el comprobante. El admin confirma cuando ve el dinero. Que el cliente diga que transfirió no la acredita.
- **Efectivo:** se coordina antes por WhatsApp y se entrega en el local. Confirma el admin cuando recibe el dinero. No se ofrece para un turno del mismo día y el servidor lo rechaza.
- **Mercado Pago:** se confirma solo cuando se acredita el pago. El admin no puede confirmarla a mano.

### Retención del horario

- Mercado Pago, con o sin seña, retiene el horario 30 minutos desde la reserva (configurable). Un rechazo no lo libera: se puede reintentar dentro del plazo. Si vence sin acreditarse, el horario se libera.
- Una seña pendiente en efectivo o transferencia no vence. Ocupa el horario hasta que el admin confirma o cancela, aunque el horario ya haya pasado.
- **Pago tardío:** si Mercado Pago acredita un turno vencido y el horario sigue libre, el turno se recupera. Si otro lo tomó, no se lo desplaza y el pago queda para reintegro manual.

### Cancelación, reintegro y reprogramación

- Hay una sola reprogramación por reserva, según disponibilidad, y conserva la seña. Se puede pedir con 24 h o más, o con menos.
- Las 24 h se cuentan desde el WhatsApp del cliente, no desde que se abre el panel.
- Con 24 h o más y sin haber reprogramado, cancelar devuelve la seña.
- Con menos de 24 h o si falta, la seña no se devuelve, incluso si reservó con menos de 24 h. Puede pedir la reprogramación dentro de 6 días desde la fecha del turno.
- Si no la pide, cancela de nuevo o falta otra vez, pierde la seña. Una reserva posterior es nueva y no hereda esa seña.
- Los cambios se piden por WhatsApp. Se respetan los derechos del consumidor, incluido el arrepentimiento cuando corresponda.
- El reintegro es manual: el sistema lo registra y no devuelve plata. Los botones de reintegro y de pérdida los decide el admin, que puede resolver excepciones.
- El admin puede dar reprogramaciones extra en casos especiales. Para el cliente la regla sigue siendo una.
- Cancelar y perder la seña se usa después de la falta, con el horario ya pasado, o desde Reprogramación pendiente.
- Antes del turno, reprogramar mueve el mismo turno. Después de una falta, crea un turno nuevo con la seña original, cierra el anterior y el historial guarda los dos ids.
- Si el cliente avisa que no viene y todavía no eligió horario, el admin libera el lugar y la seña espera en Reprogramación pendiente. Esa ficha no pasa a Horario ya pasado. Al elegir horario vuelve a Confirmadas.

### WhatsApp

| Caso | Al negocio | Al cliente |
|---|---|---|
| Efectivo sin seña | `barbershop_appointment_v2` al reservar | `barbershop_confirmation_v2` al reservar |
| Transferencia sin seña | `barbershop_appointment_v2` al reservar | `barbershop_transfer_booking_v6` (idioma `en`) al reservar |
| Mercado Pago sin seña | `barbershop_appointment_v2` al acreditarse | `barbershop_confirmation_v2` al acreditarse |
| Transferencia con seña | `barbershop_deposit_pending_v1` al reservar | `barbershop_deposit_transfer_v6` al reservar; `barbershop_deposit_confirmed_v1` al confirmar |
| Efectivo con seña | `barbershop_deposit_pending_v1` al reservar | `barbershop_deposit_cash_v6` al reservar; `barbershop_deposit_confirmed_v1` al confirmar |
| Mercado Pago con seña | `barbershop_appointment_v2` al reservar | `barbershop_deposit_confirmed_v1` al acreditarse |

- Las plantillas nuevas están aprobadas. `MG_WHATSAPP_DEPOSIT_TEMPLATES=off` vuelve a las clásicas: con seña, el negocio recibe `barbershop_appointment_v2` y el cliente solo la confirmación clásica al acreditarse.
- El número de contacto de las plantillas de seña es el WhatsApp público del panel.
- Un fallo de WhatsApp no cambia el turno ni la seña. Las notas se sanitizan para que un salto de línea no tire el aviso.
- No hay recordatorio automático 24 h antes y la interfaz no debe prometerlo.

## Pantallas

### Reserva

Orden: encabezado (ventana, marca, descripción, Cómo llegar / WhatsApp / Instagram) → ¿Qué te hacés? → ¿Qué día y a qué hora? (apagado: ¿A qué hora hoy?) → Tus datos → ¿Cómo pagás? con nota plegada. "Cómo llegar" abre el pin de Google Maps; la dirección escrita no se muestra.

- **Celular:** scroll normal. La tarjeta negra flotante está desde el inicio y dice el próximo paso. Al elegir un servicio suma duración, total o seña. Deja espacio abajo para no tapar el final. Si se toca el botón y falta un dato, baja hasta ese paso.
- **Tablet (640–1023):** columna de 640 px, datos y pago en 2 columnas, misma tarjeta flotante.
- **Computadora (≥1024):** dos columnas en 1040 px, servicios en 3 columnas y tarjeta fija "Tu turno". Sin servicio dice "Elegí qué te hacés".
- El resumen muestra siempre servicio, duración y precio; con seña, total, seña (50%) y resto. El botón dice qué falta, `Reservar` o `Pedir turno con seña`, sin repetir el precio.
- Se puede elegir un horario antes que el servicio. El botón sigue pidiendo el servicio. Al elegirlo, el horario se conserva si sigue libre con esa duración; si no entra, se borra y pide otro.

**Servicios.** Ninguno viene elegido. Las etiquetas son de presentación; al servidor va el código y él fija duración y precio. Un servicio sin etiqueta muestra su nombre.

| Código | Etiqueta | Aclaración | Duración | Precio |
|---|---|---|---|---|
| `corte` | Corte | Solo cabello | 1 h | $15.000 |
| `combo` | Corte + barba | Cabello y barba | 1 h 30 | $20.000 |
| `barba` | Barba | Solo barba | 30 min | $10.000 |

**Calendario.** Mes de 7 columnas desde el lunes. Hoy lleva borde negro y los días no disponibles van en `mg-cromo`, sin poder tocarse. Un día con seña tiene un punto `mg-ambar` y aparece la leyenda "Con seña".

**Horarios.** 3 columnas en celular, 4 desde 640 px y 5 desde 1024 px. Encima, "Quedan N horarios". Sin verde: libre en blanco con borde, ocupado o cerrado tachado en `mg-cromo`, elegido en negro.

- Si falla la carga del calendario o de los horarios, avisa y ofrece Reintentar.
- Mientras carga no se ven ni se eligen horarios anteriores. Cambiar de día borra la selección.
- Volver a tocar el mismo servicio no cambia nada. Cambiar de servicio, o elegirlo después del horario, conserva el horario si sigue libre.
- Sin horarios, ofrece escribir por WhatsApp.

**Pago.** Ningún medio viene elegido. Con seña el paso se llama "¿Cómo pagás la seña?", muestra la política y los subtítulos hablan de la seña. Sin datos de transferencia y sin seña, el efectivo dice "Efectivo o transferencia".

### Resultado de la reserva

- Sin seña: "Listo, te espero … a las …". Con seña: "Turno pedido, falta la seña" y luego "Seña confirmada, turno reservado".
- Transferencia: alias y CVU con botón de copiar; titular e importe sin botón.
- Mercado Pago monta `MercadoPagoPaymentBrick`. Sin seña, mientras espera, el resumen guía al pago.
- En efectivo o transferencia el estado se consulta una vez. Si falla, reintenta 3 veces cada 6 segundos. Si en una seña por transferencia fallan todos: "No se pudieron cargar los datos. Igualmente te llegan por WhatsApp."
- Mercado Pago consulta el estado cada 8 segundos mientras el pago está pendiente.
- Si falló solo el WhatsApp del cliente, dice "La reserva quedó hecha." Si falló el del negocio, muestra un recuadro rojo "Falló la notificación para mí" con botón para escribir. En Mercado Pago ese recuadro aparece solo en el retorno, con el pago acreditado.

### Retorno de Mercado Pago

`/payment/...` tiene vista propia y lee el estado real de la base: aprobado, pendiente (se actualiza sola) o no confirmado, con reintento si el horario sigue guardado.

### Panel de admin

Debajo de Reservas activas, solo para `mgbarber`:

- **Pagos de Mercado Pago:** pagos tardíos sin seña con horario tomado, con importe y operación. "Ya reintegré" abre el diálogo del panel; si confirma, deja registro y pasa la ficha al historial, sin tocar turno, horario ni plata.
- **Interruptor** del calendario.
- **Pendientes:** todas las señas pendientes, con medio, importe y teléfono, aunque el horario haya pasado. Confirmar (salvo Mercado Pago) o cancelar. Suma los pagos tardíos con seña, con el mismo "Ya reintegré". Si falla el WhatsApp de confirmación, el panel avisa.
- **Confirmadas:** todas, con teléfono. Reprogramar, liberar el horario y esperar reprogramación, o cancelar y registrar reintegro. Reprogramar ofrece solo los días abiertos del calendario público y, de ese día, los horarios de la agenda que siguen libres. Cancelar, liberar y reprogramar abren el diálogo del panel, con Cancelar primero.
- **Reprogramación pendiente:** reprogramar o cancelar y perder la seña.
- **Horario ya pasado:** todas. "Se atendió" cierra el turno como `COMPLETED` con la seña cobrada. También reprogramar, registrar reintegro o cancelar y perder la seña.
- **Vencidas o canceladas:** historial, incluidos los turnos atendidos. Los eventos se ven acá y en cada ficha.
- Los dos historiales arrancan cerrados, se expanden con un botón y muestran las últimas 9. El filtro de año y mes, por fecha del turno, ofrece solo períodos con fichas y lista todo ese mes.
- **Configuración:** excepciones de agenda, fechas con seña, alias, CVU, titular, último día para reservar, minutos de retención y el botón **Sin anticipación**.
- Un turno con seña nunca se borra.

## Estilo

### Dirección visual

"El sitio es el local": pared blanca, negro de piso y sillón para lo que se toca, y un único color, la luz del vidrio esmerilado (celeste pálido a durazno con franjas finas), solo en el encabezado. Sin logo ni íconos de barbería; la marca es el texto "MG Barber". Sale de fotos del local, Street View e Instagram. El fondo claro se lee mejor al sol y evita el cliché negro y dorado.

| Token Tailwind | Código | Uso |
|---|---|---|
| `mg-pared` | `#F4F3F0` | Fondo de página |
| `white` | `#FFFFFF` | Tarjetas, campos, horarios libres |
| `mg-piso` | `#0E0F11` | Texto, botón principal, selección, resumen |
| `mg-goma` | `#1C1E22` | Superficie secundaria sobre negro |
| `mg-grafito` | `#5B6068` | Texto secundario |
| `mg-cromo` | `#8A8F96` | Horarios ocupados, días no disponibles |
| `mg-linea` | `#DEDCD7` | Bordes |
| `mg-calida` | `#F2C39B` | Parte baja del degradé (solo fondo) |
| `mg-fria` | `#C9DCEA` | Parte alta del degradé (solo fondo) |
| `mg-ambar` | `#A9501C` | Día con seña, avisos de seña |
| `mg-error` | `#B3261E` | Errores |

Grafito y Ámbar cumplen contraste AA sobre Pared y Blanco.

### Tipografía y componentes

- Una familia, Archivo (`font-bs`, `next/font/google` con `axes: ["wdth"]`). Marca con ancho 125 y peso 600. Texto en 400 y 600, base 16 px. Horas y precios con `tabular-nums`.
- Botón principal: `mg-piso`, texto blanco, 52 px, radio 12 px; invertido sobre negro. Secundario: blanco con borde.
- Tarjetas blancas, borde 1 px, radio 16 px, sin sombra.
- Opciones: `role="radio"`, 72 px mínimo; elegida con borde negro de 2 px y punto relleno.
- Campos de 52 px con etiqueta visible y texto de 16 px para evitar el zoom en iOS. Foco de teclado con anillo negro de 2 px.
- Medidor de duración: un segmento cada 30 min, en tarjetas y resumen. Transición de 120 ms, apagada con `prefers-reduced-motion`.
- Textos rioplatenses, con voseo, cortos y en primera persona. No se muestra nada que no funcione.
- El sitio se arma sin librerías nuevas.

### Revisión manual

A 390, 768 y 1280 px sin desborde. Teclado con Tab y Espacio. Una reserva en efectivo y una con el brick de Mercado Pago visible. Rufian sin cambios.
