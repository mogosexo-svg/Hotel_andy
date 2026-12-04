-- Reporte de ventas del cierre (filas con IVA desglosado, saldo, por cobrar), horas de cierre editables y
-- resumen_caja después de cerrar la noche.
begin;
select plan(53);

select id as h from hoteles where slug = 'hotel-andy' \gset
select privado.hoy() as hoy \gset
select id as r101 from habitaciones where hotel_id = :'h' and numero = '101' \gset
select id as r102 from habitaciones where hotel_id = :'h' and numero = '102' \gset
select id as r103 from habitaciones where hotel_id = :'h' and numero = '103' \gset
select id as cerveza from productos where hotel_id = :'h' and clave = 'cerveza' \gset
select id as agua from productos where hotel_id = :'h' and clave = 'agua' \gset
update productos set precio_venta_centavos = 448 where id = :'cerveza';
update productos set precio_venta_centavos = 100 where id = :'agua';
select tests.crear_usuario('duena@test') as u_duena \gset
select tests.crear_usuario('recepcion@test') as u_rec \gset
select tests.crear_usuario('limpieza@test') as u_lim \gset
select tests.crear_usuario('duena-b@test') as u_b \gset
insert into usuarios_hotel (hotel_id, user_id, rol, nombre) values
  (:'h', :'u_duena', 'duena', 'Dueña'), (:'h', :'u_rec', 'recepcion', 'Recepción'), (:'h', :'u_lim', 'limpieza', 'Camarera');
insert into hoteles (slug, nombre) values ('hotel-b', 'Hotel B') returning id as hb \gset
insert into usuarios_hotel (hotel_id, user_id, rol, nombre) values (:'hb', :'u_b', 'duena', 'Dueña B');

-- ── IVA en las reglas ───────────────────────────────────────────────────────
select is((select reglas -> 'iva' from hoteles where id = :'h'), '{"consumos_pct": 15, "hospedaje_pct": 0}'::jsonb,
  'el IVA sale del seed (data/hotel.json), sin las notas _verificar');
select is(privado.iva_pct(:'hb', 'consumos_pct'), 0::numeric, 'hotel sin regla de IVA: 0 %, no se inventa');

-- ── Horas de cierre ─────────────────────────────────────────────────────────
select is(privado.avisar_cierres_caja((privado.hoy() + time '14:35') at time zone 'America/Guayaquil'), 0, 'a las 14:35 aún no avisa');
select tests.como('duena@test');
select is(guardar_horas_cierre(:'h', '14:30', '21:45'), '{"tarde": "14:30", "noche": "21:45"}'::jsonb, 'la dueña cambia las horas');
prepare mal_formato as select guardar_horas_cierre(:'h', '3pm', '22:00');
select throws_ok('mal_formato', 'P0001', 'Escribe la hora como HH:MM, por ejemplo 15:00', 'valida HH:MM');
prepare hora_24 as select guardar_horas_cierre(:'h', '15:00', '24:00');
select throws_ok('hora_24', 'P0001', 'Escribe la hora como HH:MM, por ejemplo 15:00', '24:00 no es hora');
prepare sin_hora as select guardar_horas_cierre(:'h', null, '22:00');
select throws_ok('sin_hora', 'P0001', 'Escribe la hora como HH:MM, por ejemplo 15:00', 'las dos horas son obligatorias');
prepare al_reves as select guardar_horas_cierre(:'h', '22:00', '15:00');
select throws_ok('al_reves', 'P0001', 'El cierre de la tarde tiene que ser antes que el de la noche', 'la tarde va antes que la noche');
prepare directo_roto as update hoteles set reglas = jsonb_set(reglas, '{cierres_caja,noche}', '"10pm"') where id = :'h';
select throws_ok('directo_roto', '23514', null, 'ni editando reglas directo se guarda una hora rota (el cron no se cae)');
select tests.como('recepcion@test');
prepare horas_rec as select guardar_horas_cierre(:'h', '14:00', '21:00');
select throws_ok('horas_rec', 'P0001', 'No tienes permiso para hacer esto en este hotel', 'recepción no cambia las horas');
select tests.como('limpieza@test');
prepare horas_lim as select guardar_horas_cierre(:'h', '14:00', '21:00');
select throws_ok('horas_lim', 'P0001', null, 'limpieza no cambia las horas');
select tests.como('duena-b@test');
prepare horas_ajenas as select guardar_horas_cierre(:'h', '14:00', '21:00');
select throws_ok('horas_ajenas', 'P0001', null, 'otro hotel no cambia las horas');
select tests.anon();
prepare horas_anon as select guardar_horas_cierre(:'h', '14:00', '21:00');
select throws_ok('horas_anon', '42501', null, 'anon no llama guardar_horas_cierre');
select tests.salir();
select is(privado.avisar_cierres_caja((privado.hoy() + time '14:35') at time zone 'America/Guayaquil'), 1,
  'el aviso del cron toma la hora nueva sin redeploy');
select is((select reglas -> 'cierres_caja' from hoteles where id = :'h'), '{"tarde": "14:30", "noche": "21:45"}'::jsonb,
  'los intentos fallidos no tocaron nada');

-- ── Datos: cierres de ayer, una reserva con anticipo y hospedaje, ventas sueltas y al cuarto ──
insert into cierres_caja (hotel_id, turno, fecha, desde, hasta, efectivo_esperado_centavos, transferencia_centavos,
  efectivo_contado_centavos, mensaje) values
  (:'h', 'tarde', privado.hoy() - 1, now() - interval '30 hours', now() - interval '20 hours', 4000, 1000, 4000, 'x'),
  (:'h', 'noche', privado.hoy() - 1, now() - interval '20 hours', now() - interval '10 hours', 7000, 1000, 7000, 'x');
select id as noche_ayer from cierres_caja where hotel_id = :'h' and turno = 'noche' \gset
insert into huespedes (hotel_id, nombre, telefono) values (:'h', 'Ana Pérez', '0991234567') returning id as ana \gset
insert into reservas (hotel_id, habitacion_id, huesped_id, entrada, salida, personas, estado, fuente, total_centavos)
  values (:'h', :'r101', :'ana', privado.hoy(), privado.hoy() + 2, 2, 'confirmada', 'telefono', 20000) returning id as res \gset
insert into reservas (hotel_id, habitacion_id, entrada, salida, personas, estado, fuente, total_centavos)
  values (:'h', :'r102', privado.hoy() + 1, privado.hoy() + 2, 1, 'confirmada', 'telefono', 6000);
insert into reservas (hotel_id, habitacion_id, entrada, salida, personas, estado, fuente, total_centavos, motivo_cancelacion)
  values (:'h', :'r103', privado.hoy() + 3, privado.hoy() + 4, 1, 'cancelada', 'telefono', 9999, 'x');
insert into pagos (hotel_id, reserva_id, monto_centavos, medio, creado_en) values
  (:'h', :'res', 999, 'efectivo', now() - interval '11 hours'),   -- entró en el cierre de anoche
  (:'h', :'res', 5000, 'efectivo', now() - interval '5 hours');   -- antes del check-in: anticipo
select check_in(:'res');
insert into pagos (hotel_id, reserva_id, monto_centavos, medio) values (:'h', :'res', 3000, 'transferencia'); -- ya adentro: hospedaje
select registrar_consumo(:'cerveza', 1, null, 'efectivo');
select registrar_consumo(:'agua', 1, null, 'transferencia');
select registrar_consumo(:'cerveza', 1, :'res', null);              -- al cuarto: no es caja, sí es saldo
select registrar_consumo(:'agua', 2, null, 'efectivo') as anulado \gset
select anular_consumo(:'anulado', 'Error');

-- ── Reporte del período abierto ─────────────────────────────────────────────
select tests.como('recepcion@test');
select reporte_caja(:'h') as r \gset
select is(jsonb_array_length(:'r'::jsonb -> 'filas'), 4, 'una fila por cobro: anticipo, hospedaje y 2 ventas (sin anuladas ni lo de anoche)');
select is((:'r'::jsonb ->> 'desde')::timestamptz, now() - interval '10 hours', 'desde el último cierre');
select is((:'r'::jsonb ->> 'hasta')::timestamptz, now(), 'hasta ahora');
select ok(:'r'::jsonb -> 'filas' @> jsonb_build_array(jsonb_build_object('habitacion', '101', 'personas', 2, 'cliente', 'Ana Pérez',
  'concepto', 'Anticipo', 'valor', 5000, 'iva', 0, 'total', 5000, 'medio', 'efectivo', 'reserva_id', :'res')),
  'anticipo: cuarto, personas, huésped y hospedaje con 0 % de IVA');
select ok(:'r'::jsonb -> 'filas' @> '[{"concepto": "Hospedaje", "total": 3000, "medio": "transferencia"}]', 'pagado después del check-in: hospedaje');
select ok(:'r'::jsonb -> 'filas' @> '[{"habitacion": null, "personas": null, "cliente": "Consumidor final", "concepto": "Cerveza",
  "cantidad": 1, "saldo": null, "medio": "efectivo"}]', 'venta suelta: Consumidor final, sin cuarto, personas ni saldo');
select ok(:'r'::jsonb -> 'filas' @> '[{"concepto": "Cerveza", "valor": 390, "iva": 58, "total": 448}]',
  'IVA 15 % desglosado: 4,48 → 3,90 + 0,58 (valor = round(total / 1,15), mitad hacia arriba; iva = total − valor)');
select ok(:'r'::jsonb -> 'filas' @> '[{"concepto": "Agua", "valor": 87, "iva": 13, "total": 100}]', '1,00 → 0,87 + 0,13');
select is((select (f ->> 'saldo')::int from jsonb_array_elements(:'r'::jsonb -> 'filas') f where f ->> 'concepto' = 'Anticipo'),
  (cuenta_reserva(:'res') ->> 'saldo_centavos')::int, 'el saldo de la fila es el de cuenta_reserva');
select is((select (f ->> 'saldo')::int from jsonb_array_elements(:'r'::jsonb -> 'filas') f where f ->> 'concepto' = 'Hospedaje'),
  20000 + 448 - 999 - 5000 - 3000, 'saldo = total + consumos al cuarto sin cobrar − todos los pagos');
select is(:'r'::jsonb -> 'por_medio', '[
  {"medio": "efectivo", "valor": 5390, "iva": 58, "total": 5448, "n": 2},
  {"medio": "transferencia", "valor": 3087, "iva": 13, "total": 3100, "n": 2},
  {"medio": "tarjeta", "valor": 0, "iva": 0, "total": 0, "n": 0}]'::jsonb, 'por medio: suma de las filas, siempre los tres medios');
select is(:'r'::jsonb -> 'total', '{"valor": 8477, "iva": 71, "total": 8548, "n": 4}'::jsonb, 'total del reporte');
select is(:'r'::jsonb -> 'por_cobrar', jsonb_build_object('centavos', (20000 + 448 - 8999) + 6000, 'reservas', 2),
  'por cobrar: saldos > 0 de reservas no canceladas (la cancelada no cuenta)');
select is((:'r'::jsonb ->> 'anterior_total')::int, 5000, 'comparación: total de la tarde anterior');
select is(:'r'::jsonb ->> 'turno', 'tarde', 'irá al cierre de la tarde');
select is((:'r'::jsonb ->> 'fecha')::date, date :'hoy', 'de hoy');

-- ── Cuadra con cerrar_caja ──────────────────────────────────────────────────
select cerrar_caja(:'h', 'tarde', 5448, null) as c1 \gset
select is((:'c1'::jsonb ->> 'efectivo_esperado_centavos')::int, 5448, 'cierre: efectivo = reporte por medio');
select is((:'c1'::jsonb ->> 'transferencia_centavos')::int, 3100, 'cierre: transferencia = reporte por medio');
select tests.como('duena@test');  -- el reporte de un cierre pasado es solo de la dueña
select reporte_cierre((:'c1'::jsonb ->> 'id')::uuid) as rc \gset
select is(:'rc'::jsonb - 'hasta' - 'cierre_id' - 'por_cobrar' - 'anterior_total', :'r'::jsonb - 'hasta' - 'por_cobrar' - 'anterior_total',
  'reporte_cierre del cierre recién hecho = el reporte que se vio antes de cerrar');
select is((:'rc'::jsonb ->> 'hasta')::timestamptz, (:'c1'::jsonb ->> 'hasta')::timestamptz, 'usa el hasta del cierre');
select is((:'rc'::jsonb ->> 'anterior_total')::int, 5000, 'compara con la tarde anterior');
select reporte_cierre(:'noche_ayer') as ra \gset
select is((:'ra'::jsonb ->> 'desde')::timestamptz || '|' || (:'ra'::jsonb ->> 'hasta')::timestamptz,
  (now() - interval '20 hours') || '|' || (now() - interval '10 hours'), 'reporte_cierre usa el período guardado');
select is(:'ra'::jsonb -> 'total', '{"valor": 999, "iva": 0, "total": 999, "n": 1}'::jsonb, 'y solo lo que entró en él');
select is((select (f ->> 'saldo')::int from jsonb_array_elements(:'ra'::jsonb -> 'filas') f), 20000 + 448 - 8999,
  'el saldo es el de ahora, no el de ese momento');
select tests.como('recepcion@test');
select is((reporte_caja(:'h') -> 'total' ->> 'n')::int, 0, 'recién cerrado, el período abierto está vacío');

-- ── Después del cierre de la noche ──────────────────────────────────────────
select tests.salir();
update cierres_caja set hasta = now() - interval '3 hours' where id = (:'c1'::jsonb ->> 'id')::uuid;
select cerrar_caja(:'h', 'noche', 0, null) as c2 \gset
update cierres_caja set hasta = now() - interval '1 hour' where id = (:'c2'::jsonb ->> 'id')::uuid;
insert into pagos (hotel_id, reserva_id, monto_centavos, medio, creado_en) values (:'h', :'res', 500, 'efectivo', now() - interval '30 minutes');
select resumen_caja(:'h') as rn \gset
select is((:'rn'::jsonb ->> 'cerrado')::boolean, true, 'la noche ya se cerró');
select is((:'rn'::jsonb ->> 'desde')::timestamptz, now() - interval '1 hour', 'cuenta desde el cierre de la noche');
select ok((:'rn'::jsonb ->> 'efectivo_centavos')::int >= 500 and :'rn'::jsonb -> 'movimientos' @> '[{"monto_centavos": 500}]',
  'y muestra lo que entró después: la pantalla no queda muerta');
select is(:'rn'::jsonb -> 'siguiente', jsonb_build_object('fecha', date :'hoy' + 1, 'turno', 'tarde', 'hora', '14:30'),
  'lo nuevo irá a la tarde de mañana');
select is(reporte_caja(:'h') ->> 'turno', 'tarde', 'el reporte abierto también va a la tarde de mañana');
select is((reporte_caja(:'h') ->> 'anterior_total')::int, 8548, 'y compara con la tarde de hoy');
prepare tarde_temprano as select cerrar_caja(:'h', 'tarde', 0, null);
select throws_ok('tarde_temprano', 'P0001', 'El cierre de la tarde ya se hizo hoy',
  'las reglas de turno no cambian: no se adelanta el cierre de mañana');

-- ── Permisos ────────────────────────────────────────────────────────────────
select tests.como('duena@test');
select is(jsonb_typeof(reporte_cierre((:'c1'::jsonb ->> 'id')::uuid) -> 'filas'), 'array', 'la dueña también lo ve');
select tests.como('limpieza@test');
prepare rep_lim as select reporte_caja(:'h');
select throws_ok('rep_lim', 'P0001', null, 'limpieza no ve el reporte');
prepare rc_lim as select reporte_cierre((:'c1'::jsonb ->> 'id')::uuid);
select throws_ok('rc_lim', 'P0001', null, 'limpieza no ve el reporte de un cierre');
select tests.como('duena-b@test');
prepare rep_ajeno as select reporte_caja(:'h');
select throws_ok('rep_ajeno', 'P0001', null, 'otro hotel no ve el reporte');
prepare rc_ajeno as select reporte_cierre((:'c1'::jsonb ->> 'id')::uuid);
select throws_ok('rc_ajeno', 'P0001', null, 'otro hotel no ve el reporte de un cierre');
select tests.anon();
prepare rep_anon as select reporte_caja(:'h');
select throws_ok('rep_anon', '42501', null, 'anon no llama reporte_caja');
select tests.salir();

select * from finish();
rollback;
