-- El panorama del dinero es solo de la dueña: historial de cierres, reporte_cierre, cuadre_dia, ocupacion_ingresos,
-- dinero del mes y resumen_admin. Recepción sigue cobrando y cerrando su turno.
begin;
select plan(47);

select id as h from hoteles where slug = 'hotel-andy' \gset
select privado.hoy() as hoy \gset
select id as r101 from habitaciones where hotel_id = :'h' and numero = '101' \gset
select id as cerveza from productos where hotel_id = :'h' and clave = 'cerveza' \gset
select id as agua from productos where hotel_id = :'h' and clave = 'agua' \gset
update productos set precio_venta_centavos = 448, precio_compra_centavos = 300 where id = :'cerveza';
update productos set precio_venta_centavos = 100, precio_compra_centavos = 40 where id = :'agua';
select tests.crear_usuario('duena@test') as u_duena \gset
select tests.crear_usuario('recepcion@test') as u_rec \gset
select tests.crear_usuario('limpieza@test') as u_lim \gset
select tests.crear_usuario('duena-b@test') as u_b \gset
insert into usuarios_hotel (hotel_id, user_id, rol, nombre) values
  (:'h', :'u_duena', 'duena', 'Dueña'), (:'h', :'u_rec', 'recepcion', 'Recepción'), (:'h', :'u_lim', 'limpieza', 'Camarera');
insert into hoteles (slug, nombre) values ('hotel-b', 'Hotel B') returning id as hb \gset
insert into usuarios_hotel (hotel_id, user_id, rol, nombre) values (:'hb', :'u_b', 'duena', 'Dueña B');

-- ── Datos: cierres de ayer (falta 2,00 y sobra 1,00) y uno viejo fuera del período ──
select (date :'hoy')::timestamp at time zone 'America/Guayaquil' as hoy_0 \gset
select (date :'hoy' - 1)::timestamp at time zone 'America/Guayaquil' as ayer_0 \gset
insert into cierres_caja (hotel_id, turno, fecha, desde, hasta, efectivo_esperado_centavos, transferencia_centavos,
  efectivo_contado_centavos, mensaje, cerrado_por) values
  (:'h', 'tarde', date :'hoy' - 10, :'ayer_0'::timestamptz - interval '9 days', :'ayer_0'::timestamptz - interval '9 days', 999, 0, 0, 'x', :'u_rec'),
  (:'h', 'tarde', date :'hoy' - 1, :'ayer_0', :'ayer_0'::timestamptz + interval '15 hours', 4000, 1000, 3800, 'x', :'u_rec'),
  (:'h', 'noche', date :'hoy' - 1, :'ayer_0'::timestamptz + interval '15 hours', :'hoy_0', 7000, 0, 7100, 'x', :'u_duena');
insert into reservas (hotel_id, habitacion_id, entrada, salida, personas, estado, fuente, total_centavos)
  values (:'h', :'r101', date :'hoy', date :'hoy' + 2, 2, 'confirmada', 'telefono', 20000) returning id as res \gset
insert into pagos (hotel_id, reserva_id, monto_centavos, medio, creado_en) values
  (:'h', :'res', 1111, 'efectivo', :'ayer_0'),                                    -- justo a la medianoche: entra
  (:'h', :'res', 7777, 'efectivo', :'ayer_0'::timestamptz - interval '1 microsecond'); -- un instante antes: no entra

-- ── Recepción opera: cobra, vende, cierra su turno ──────────────────────────
select tests.como('recepcion@test');
select registrar_pago(:'res', 5000, 'efectivo');
select registrar_pago(:'res', 3000, 'tarjeta');
select registrar_consumo(:'cerveza', 1, null, 'efectivo');
select registrar_consumo(:'agua', 2, null, 'transferencia');
select registrar_consumo(:'agua', 1, :'res', null);   -- al cuarto: venta sí, cobro no
select lives_ok($$select resumen_caja('00000000-0000-4000-8000-0000000a0d1e')$$, 'recepción ve el resumen de caja');
select lives_ok($$select reporte_caja('00000000-0000-4000-8000-0000000a0d1e')$$, 'recepción ve el reporte del período abierto');
select cerrar_caja(:'h', 'tarde', 5000 + 448 - 50, null) as c \gset
select ok(:'c'::jsonb ->> 'mensaje' like '*Cierre de la tarde%', 'recepción cierra caja y recibe su mensaje para WhatsApp');
select is((:'c'::jsonb ->> 'diferencia_centavos')::int, -50, 'y su cierre recién hecho, con la diferencia');
select is((select count(*)::int from cierres_caja), 0, 'recepción no lee el historial de cierres (ni el suyo)');
select ok(resumen_inicio(:'h') ? 'dinero_mes_centavos', 'resumen_inicio sigue trayendo la clave');
select is(resumen_inicio(:'h') -> 'dinero_mes_centavos', 'null'::jsonb, 'pero el dinero del mes vuelve null a recepción');
select is(reporte_cierre((:'c'::jsonb ->> 'id')::uuid) ->> 'cierre_id', :'c'::jsonb ->> 'id',
  'recepción abre el reporte de SU cierre recién hecho (para imprimirlo)');
select tests.salir();
select id as ajeno from cierres_caja where hotel_id = :'h' and turno = 'noche' and fecha = date :'hoy' - 1 \gset
select tests.como('recepcion@test');
prepare rec_ajeno as select reporte_cierre(:'ajeno');
select throws_ok('rec_ajeno', 'P0001', 'No tienes permiso para hacer esto en este hotel', 'recepción no abre el reporte de un cierre ajeno');
select tests.salir();
select id as viejo from cierres_caja where hotel_id = :'h' and turno = 'tarde' and fecha = date :'hoy' - 1 \gset
update cierres_caja set cerrado_en = now() - interval '13 hours' where id = :'viejo';  -- suyo, pero de hace 13 h
select tests.como('recepcion@test');
prepare rec_viejo as select reporte_cierre(:'viejo');
select throws_ok('rec_viejo', 'P0001', 'No tienes permiso para hacer esto en este hotel', 'ni el de un cierre suyo de hace 13 horas');
prepare rec_cuadre as select cuadre_dia(:'h');
select throws_ok('rec_cuadre', 'P0001', null, 'recepción no ve el cuadre (márgenes)');
prepare rec_oi as select * from ocupacion_ingresos(:'h');
select throws_ok('rec_oi', 'P0001', null, 'recepción no ve los ingresos');
prepare rec_admin as select resumen_admin(:'h', date :'hoy' - 1, date :'hoy');
select throws_ok('rec_admin', 'P0001', null, 'recepción no ve resumen_admin');

-- ── Limpieza ────────────────────────────────────────────────────────────────
select tests.como('limpieza@test');
select is((select count(*)::int from cierres_caja), 0, 'limpieza no lee cierres');
prepare lim_rc as select reporte_cierre((:'c'::jsonb ->> 'id')::uuid);
select throws_ok('lim_rc', 'P0001', null, 'limpieza no abre el reporte de un cierre (ni uno recién hecho)');
select tests.salir();
insert into cierres_caja (hotel_id, turno, fecha, desde, hasta, efectivo_esperado_centavos, transferencia_centavos,
  efectivo_contado_centavos, mensaje, cerrado_por) values (:'h', 'noche', date :'hoy' - 2, :'ayer_0'::timestamptz - interval '1 day',
  :'ayer_0'::timestamptz - interval '1 day', 0, 0, 0, 'x', :'u_lim') returning id as de_lim \gset
select tests.como('limpieza@test');
prepare lim_propio as select reporte_cierre(:'de_lim');
select throws_ok('lim_propio', 'P0001', null, 'limpieza nunca, aunque el cierre figure a su nombre');
prepare lim_cuadre as select cuadre_dia(:'h');
select throws_ok('lim_cuadre', 'P0001', null, 'limpieza no ve el cuadre');
prepare lim_oi as select * from ocupacion_ingresos(:'h');
select throws_ok('lim_oi', 'P0001', null, 'limpieza no ve los ingresos');
prepare lim_admin as select resumen_admin(:'h', date :'hoy', date :'hoy');
select throws_ok('lim_admin', 'P0001', null, 'limpieza no ve resumen_admin');

-- ── La dueña ────────────────────────────────────────────────────────────────
select tests.como('duena@test');
select is((select count(*)::int from cierres_caja), 5, 'la dueña lee todo el historial');
select is(jsonb_typeof(reporte_cierre((:'c'::jsonb ->> 'id')::uuid) -> 'filas'), 'array', 'y el reporte de cada cierre');
select is(jsonb_typeof(resumen_inicio(:'h') -> 'dinero_mes_centavos'), 'number', 'y el dinero del mes');
select ok((select count(*) from ocupacion_ingresos(:'h', 7)) > 0, 'y los ingresos');
select resumen_admin(:'h', date :'hoy' - 1, date :'hoy') as a \gset

select is((:'a'::jsonb -> 'ingresos' ->> 'total')::int, 1111 + 5000 + 3000 + 448 + 200,
  'ingresos: pagos + ventas cobradas; la medianoche del primer día entra, un instante antes no; lo cargado al cuarto no');
select is(:'a'::jsonb -> 'ingresos' -> 'por_medio', jsonb_build_array(
  jsonb_build_object('medio', 'efectivo', 'total', 1111 + 5000 + 448), jsonb_build_object('medio', 'transferencia', 'total', 200),
  jsonb_build_object('medio', 'tarjeta', 'total', 3000)), 'por medio: los tres siempre');
select is((:'a'::jsonb -> 'ingresos' ->> 'total')::int,
  (select sum((x ->> 'total')::int)::int from jsonb_array_elements(:'a'::jsonb -> 'por_dia') x), 'por_dia suma el total');
select is(:'a'::jsonb -> 'por_dia', jsonb_build_array(
  jsonb_build_object('dia', date :'hoy' - 1, 'total', 1111, 'efectivo', 1111, 'transferencia', 0, 'tarjeta', 0),
  jsonb_build_object('dia', date :'hoy', 'total', 8648, 'efectivo', 5448, 'transferencia', 200, 'tarjeta', 3000)),
  'por_dia: un registro por día del período, en fechas de Guayaquil');
select is((:'a'::jsonb ->> 'hospedaje_total')::int, 1111 + 5000 + 3000, 'hospedaje: los pagos de reservas');
select is(jsonb_array_length(:'a'::jsonb -> 'cierres'), 3, 'cierres del período (el de hace 10 días no)');
select is((select sum((x ->> 'total')::int)::int from jsonb_array_elements(:'a'::jsonb -> 'cierres') x),
  (select sum(total_centavos)::int from cierres_caja where hotel_id = :'h' and fecha between date :'hoy' - 1 and date :'hoy'),
  'cuadra con la suma de los cierres del período');
select is(:'a'::jsonb -> 'diferencias', '{"faltante_total": 250, "sobrante_total": 100, "cierres_con_diferencia": 3}'::jsonb,
  'diferencias: faltó 2,00 + 0,50, sobró 1,00');
select is((select array_agg(x ->> 'cerrado_por_nombre' order by n) from jsonb_array_elements(:'a'::jsonb -> 'cierres') with ordinality t (x, n)),
  array['Recepción', 'Dueña', 'Recepción'], 'en orden de turno, cada cierre con el nombre de quien cerró');
select is((select x - 'id' - 'cerrado_en' from jsonb_array_elements(:'a'::jsonb -> 'cierres') x where x ->> 'id' = :'c'::jsonb ->> 'id'),
  jsonb_build_object('fecha', date :'hoy', 'turno', 'tarde', 'total', 5448 + 200 + 3000, 'efectivo_esperado', 5448,
    'efectivo_contado', 5398, 'diferencia', -50, 'cerrado_por_nombre', 'Recepción'), 'forma de un cierre');
select is(:'a'::jsonb -> 'ventas', jsonb_build_object('total', 448 + 200 + 100, 'costo', 300 + 80 + 40, 'ganancia', 148 + 120 + 60),
  'ventas: consumos del período, cobrados o al cuarto, con costo y ganancia');
select is(((:'a'::jsonb -> 'ventas' ->> 'total')::int, (:'a'::jsonb -> 'ventas' ->> 'ganancia')::int),
  ((cuadre_dia(:'h', date :'hoy') ->> 'total_centavos')::int + (cuadre_dia(:'h', date :'hoy' - 1) ->> 'total_centavos')::int,
   (cuadre_dia(:'h', date :'hoy') ->> 'margen_centavos')::int + (cuadre_dia(:'h', date :'hoy' - 1) ->> 'margen_centavos')::int),
  'ventas cuadra con cuadre_dia día por día');
select is(:'a'::jsonb -> 'por_cobrar', reporte_caja(:'h') -> 'por_cobrar', 'por cobrar: el mismo saldo que el reporte de caja');
select is(:'a'::jsonb -> 'por_cobrar', '{"centavos": 3212, "reservas": 1}'::jsonb, 'por cobrar: 20000 + 100 al cuarto − 16888 pagado');
select is((:'a'::jsonb ->> 'ocupacion_promedio_pct')::numeric,
  round(100.0 / (2 * (select count(*) from habitaciones where hotel_id = :'h' and activa)), 1),
  'ocupación promedio: 1 noche ocupada entre cuartos × días');

-- ── Período ─────────────────────────────────────────────────────────────────
select lives_ok($$select resumen_admin('00000000-0000-4000-8000-0000000a0d1e', date '2026-01-01', date '2026-12-31' + 1)$$,
  '366 días se aceptan');
prepare largo as select resumen_admin(:'h', date '2026-01-01', date '2027-01-02');
select throws_ok('largo', 'P0001', 'Elige un período de 366 días o menos', '367 días: error claro');
prepare al_reves as select resumen_admin(:'h', date :'hoy', date :'hoy' - 1);
select throws_ok('al_reves', 'P0001', 'La fecha final tiene que ser igual o posterior a la inicial', 'hasta antes que desde: error');
select is(jsonb_array_length(resumen_admin(:'h', date :'hoy' + 30, date :'hoy' + 30) -> 'cierres'), 0, 'período sin cierres: lista vacía');

-- ── Otro hotel y anon ───────────────────────────────────────────────────────
select tests.como('duena-b@test');
select is((select count(*)::int from cierres_caja where hotel_id = :'h'), 0, 'otro hotel no ve los cierres');
prepare b_admin as select resumen_admin(:'h', date :'hoy', date :'hoy');
select throws_ok('b_admin', 'P0001', null, 'otro hotel no ve resumen_admin');
prepare b_rc as select reporte_cierre((:'c'::jsonb ->> 'id')::uuid);
select throws_ok('b_rc', 'P0001', null, 'ni el reporte de un cierre ajeno');
prepare b_inicio as select resumen_inicio(:'h');
select throws_ok('b_inicio', 'P0001', null, 'ni el inicio ajeno');
select tests.anon();
prepare anon_admin as select resumen_admin(:'h', date :'hoy', date :'hoy');
select throws_ok('anon_admin', '42501', null, 'anon no llama resumen_admin');
select tests.salir();

select * from finish();
rollback;
