# Decisiones · 8 dic 2026

Respuestas al cuestionario de correcciones (revisión del repo tras perder la otra cuenta).
Estado de partida: 502 tests pgTAP y 164 de Vitest en verde; Supabase remoto con las 28 migraciones al día; 0 reservas reales.

## 1. Seguridad
| # | Tema | Decisión |
|---|---|---|
| S1 | Recepción anula ventas ya cobradas | **Recepción puede, con motivo obligatorio y alerta a la dueña** (queda auditado quién y por qué). |
| S2 | Pre-reserva web/bot con teléfono existente | **Cada pre-reserva crea su propio huésped** con el nombre enviado; no se toca el consentimiento del existente. Fusión manual en el panel. Mensaje del tope por teléfono genérico. |
| S3 | Límites de la web | **Máx. 14 noches, máx. 1 año adelante y Cloudflare Turnstile** en la pre-reserva. Estadías largas, por WhatsApp. |
| S4 | Nota de daño | **Máx. 500 letras.** |
| S5 | Catálogo público | **Lista blanca**: solo las reglas que muestran la web y el bot (fuera `cierres_caja`, `iva`, `cancelacion.bot`, claves nuevas). |
| S6 | `exigir_rol` sin claims | **Cerrar**: solo `service_role` o `postgres` sin JWT (pg_cron) pasan como backend. |
| — | Auditoría completa (config, usuarios, borrado de huéspedes) | No elegida por ahora. La anulación de ventas sí queda registrada (S1). |

## 2. WhatsApp / n8n (pedidos nuevos)
- **Anti inyección de prompt** en el asistente: datos del usuario siempre como datos, nunca instrucciones; filtro de entradas sospechosas (pedir el prompt, "ignora las instrucciones", cambiar precios/rol) → respuesta fija y paso a recepción; las herramientas solo usan RPC públicas con la clave anon; la salida nunca trae datos que no salgan de una herramienta. Casos de prueba incluidos en las 20 conversaciones de RF-41.
- **Números**: se prioriza `+593`. Otro prefijo → la conversación se marca *número extranjero*, el bot responde una sola línea ("Te atiende una persona en breve") y **le llega el aviso al WhatsApp de recepción**, para no dejar a nadie sin atención.
- **Comprobantes**: todo comprobante que llega queda **por aprobar en el panel** (ya existe: `comprobantes`, `aceptar_/rechazar_comprobante`) y **llega un aviso por WhatsApp** (plantilla nueva `comprobante_por_aprobar`: nombre, monto, código).

## 3. Datos y web
- **Mascotas: sin cargo** (confirmado; queda como está la web).
- **Precios en la web: republicar al cambiar**: al guardar una tarifa, la base llama al deploy hook de Cloudflare Pages.
- **Respaldo `respaldo_20261204`** (293 huéspedes de prueba) en el remoto: **borrar**.
- **Rama**: pasar `semana-1/contrato` a **`main`**.
- **Aleida (rol finanzas)**: crear con **credenciales de prueba** hasta que se apruebe todo; solo finanzas.
- Pendientes que no se cargan aún: plan = Completo, precios fijos de Booking, cuenta de transferencias (la carga el dueño del proyecto en Ajustes, nunca por chat).

## 4. Orden de trabajo
1. Seguridad (S1–S6) con tests, republicación de precios, `main`, Aleida, borrar respaldo.
2. WhatsApp: **trámites de Meta no empezados** → lista de pasos + textos de plantillas (incluida `comprobante_por_aprobar`); bot con anti inyección, filtro +593, crear pre-reserva y pasar a recepción; avisos (comprobante, desocupado, stock, cierre de caja).
3. Canales: iCal Booking/Airbnb y NFC `/r/`.
4. Respaldos diarios, monitoreo y revisión de seguridad final.
- Terminar el documento "Información para arrancar" (quitar permisos y accesos, renumerar, diseño profesional).
