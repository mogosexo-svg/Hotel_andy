# Panel más simple: qué tomamos y por qué

Mirada rápida a Cloudbeds, Little Hotelier, Mews y a guías de dashboards operativos (dic 2026). Lo que sirvió, lo que no, y qué se aplicó al panel del Hotel Andy.

## Lo que se tomó
| Idea (de dónde) | Por qué sirve aquí | Dónde quedó |
|---|---|---|
| Menú "+" de acciones rápidas, también para empezar una reserva (Cloudbeds, calendario nuevo) | Recepción hace 5 cosas todo el día; que no tenga que ir a buscar la pantalla | Botón "+" abajo a la derecha: Registrar venta, Nueva reserva, Registrar pago, Check-in, Cerrar caja |
| Inicio = "Hoy": llegadas, salidas y quién está en la casa (Cloudbeds Dashboard, Little Hotelier) | La dueña no pregunta, mira | Tarjeta "Ocupadas ahora" arriba y vista Ocupadas con saldo de cada una |
| El saldo visible junto al huésped; si algo bloquea, decir por qué (Zonal PMS) | Evita el "¿ya pagó?" por WhatsApp | "Al día" (verde) o "Falta $X" (rojo) con ícono y palabra |
| Un objetivo por pantalla y estado actual antes que históricos (guías de dashboards operativos) | Menos cosas compitiendo | Gráficos largos detrás de "Ver más números del mes"; se quitó "Vender" del Inicio (lo cubre el "+") |
| Lo más usado primero en la navegación | En el celular solo caben 4 pestañas | Inicio, Habitaciones, Reservas, Caja; el resto en "Más" con su contador de avisos |

## Lo que no se tomó
- Calendarios con muchas vistas y filtros (Mews, Cloudbeds): para 23 habitaciones sobran. Se dejó la cuadrícula y "Por día".
- Reglas de "máximo un botón por pantalla": en un hotel pequeño hay que poder cobrar y hacer check-out desde la misma hoja. Se mantiene una acción principal grande y las demás en versión tranquila.
- Panel de reportes con filtros: ya existe el resumen de Caja.

## Simplificaciones aplicadas
1. Inicio: sin botón "Vender" (duplicaba el "+"); las dos gráficas largas solo se abren si se piden.
2. Habitaciones: el filtro "Ocupado" se fue (la vista "Ocupadas" lo reemplaza y muestra más); quedan 4 filtros de estado en vez de 5.
3. Medidor de ocupación sin el enlace "Ver los cuartos" (ya está "Ver el mapa" en la tarjeta de pisos).
4. Reservas: la leyenda de colores solo sale en la cuadrícula; en "Por día" cada fila ya dice su estado con palabra.
5. Navegación: orden por uso; "Cuartos" pasa a "Habitaciones" en toda la pantalla; "Más" avisa si hay pendientes escondidos.
6. Hoja de una habitación ocupada: la tarjeta "Quién está" reemplaza tres filas sueltas y deja el pago y la cuenta a un toque.

## Panel fácil (dic 2026, pedido del cliente)
"Que hasta un niño entienda el funcionamiento, sin quitar nada; más animado, con fotos." Se cambió la presentación, no la lógica ni las llamadas a datos.
- **Inicio = "¿Qué quieres hacer?"**: 7 tarjetas con foto real del hotel, dibujo y palabra (Vender, Nueva reserva, Por cobrar, Cerrar caja, Habitaciones, Limpieza, Insumos) y arriba el día en frases ("Hoy llega **1** huésped"). El tablero anterior sigue debajo, en "Cómo está el hotel". Cada rol ve solo sus tarjetas (`lib/inicio.ts`).
- **Paso a paso** (`ui/Asistente.tsx`): Nueva reserva (4 pasos), Registrar pago (3) y Cerrar caja (3), con "Paso 1 de 3: pregunta", Atrás/Siguiente grandes y pantalla de éxito con check que se dibuja (`ui/Exito.tsx`).
- **Ayuda a la vista**: cada pantalla dice en una frase para qué sirve y tiene "? Ayuda" con 2 o 3 pasos con foto o dibujo (`lib/ayuda.ts`). Estados vacíos con foto.
- **Más grande**: cuerpo 19 px, botones de 48 px y 56 px para la acción principal; ningún botón queda solo con ícono (salvo cerrar y los − / + de cantidades, que llevan número al lado).
- **Fotos**: la página `/panel` las pasa por `astro:assets` (`getImage`, webp de 360 y 720 px, 7 a 45 KB) y se las da a la isla React como props; el panel las pinta con `srcset` y `loading="lazy"`. Mismo pipeline que la web, sin trabajo en el navegador ni archivos duplicados en el repo. Cuál foto va en cada tarjeta: `src/panel/fotos.ts`.

## Panel dinámico (dic 2026, segundo pedido del cliente)
"La señora le sigue viendo complicado; hazlo más dinámico." Se quitó contenido de la vista, no funciones.
- **Inicio = saludo + 3 frases + 6 fotos.** Arriba, la portada con el saludo según la hora y fotos del hotel que se funden cada 7 s (se quedan quietas con "menos movimiento", al primer toque o con la pestaña escondida, `ui/Portada.tsx`). Debajo, "Hoy llega / Hoy sale / N habitaciones ocupadas" con números que suben contando (`ui/ContadorAnimado.tsx`, también lo usa el resto del panel) y 6 tarjetas con foto en 2 columnas (Insumos sale de Inicio: queda en la barra, el "+", Avisos y "Cómo está el hotel").
- **"Cómo está el hotel"**: el tablero de antes (ocupadas, pisos, medidor, fichas, ingresos, llegan/salen, insumos, gráficas) pasa a su propia vista, con un botón grande al final de Inicio.
- **"Volver al inicio"** grande en la cabecera de cada pantalla (casa + palabra); en el celular va en su propia fila.
- **Recorrido de la primera vez** (`ui/Recorrido.tsx`, `lib/recorrido.ts`): 5 pasos con un foco sobre cada cosa y un globo grande ("Aquí vendes una cerveza o un agua"), "Siguiente" y "Ya entendí". Se guarda en `localStorage` que ya se vio; se repite desde "Ayuda". Foco atrapado, Esc cierra, globo con `aria-live`.
- **Respuesta a cada toque**: tarjetas y habitaciones se hunden un poco y brillan; al terminar algo, el check se dibuja con destellos (`ui/Celebracion.tsx`, menos de 1 s); entre pantallas, deslizamiento suave.
- **Menos palabras en las pantallas de trabajo**: sin la frase "Aquí ves…" (está en Ayuda) ni "se actualiza solo"; una acción principal y lo demás en "Más opciones" (`ui/MasOpciones.tsx`): Insumos (Hacer inventario, Nuevo producto), Caja (Avisarme en este dispositivo), Limpieza (Reportar daño).
- **Habitaciones**: número enorme, tarjeta teñida del color de su estado y el estado en palabra grande.

## Fuentes
Cloudbeds Help Center (Dashboard; Quick Actions en el calendario nuevo; Daily Operations Guide), Little Hotelier (Front Desk), Mews (blog de recepción en hoteles pequeños), Zonal PMS (check-in con motivo del bloqueo), Domo (dashboards operativos).
