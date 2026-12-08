-- Canales: calendarios iCal (exportar, importar, cruces, cancelaciones, errores) y placas NFC.
begin;
select plan(34);

select id as h from hoteles where slug = 'hotel-andy' \gset
select id as hab, numero as num from habitaciones where hotel_id = :'h' and activa order by numero limit 1 \gset
select id as hab2 from habitaciones where hotel_id = :'h' and activa and id <> :'hab' order by numero limit 1 \gset

-- Calendarios creados solos: uno por cuarto y canal
select is((select count(*)::int from calendarios_ical where habitacion_id = :'hab'), 2, 'cada cuarto tiene calendario de Booking y de Airbnb');
select id as cb, token_exportar as tb from calendarios_ical where habitacion_id = :'hab' and canal = 'booking' \gset
select id as ca, token_exportar as ta from calendarios_ical where habitacion_id = :'hab' and canal = 'airbnb' \gset
select ok(:'tb' ~ '^[0-9a-f]{64}$', 'el token de exportar es largo y aleatorio');

-- Solo URLs de Booking o Airbnb
prepare url_rara as update calendarios_ical set url_importar = 'https://169.254.169.254/latest' where id = :'cb';
select throws_ok('url_rara', '23514', null, 'no se acepta una URL que no sea de Booking o Airbnb');
prepare url_http as update calendarios_ical set url_importar = 'http://admin.booking.com/x.ics' where id = :'cb';
select throws_ok('url_http', '23514', null, 'tampoco sin https');
update calendarios_ical set url_importar = 'https://ical.booking.com/v1/export?t=abc' where id = :'cb';
update calendarios_ical set url_importar = 'https://www.airbnb.com.ec/calendar/ical/123.ics?s=x' where id = :'ca';
select is((select count(*)::int from calendarios_ical where id in (:'cb', :'ca') and url_importar is not null), 2, 'se aceptan Booking y Airbnb (también con dominio de país)');

-- Exportar: anon con el token; sin datos del huésped; no se devuelve al canal lo suyo
insert into reservas (hotel_id, habitacion_id, entrada, salida, personas, estado, fuente)
values (:'h', :'hab', current_date + 10, current_date + 12, 2, 'confirmada', 'web');
select tests.anon();
select ical_exportar(:'tb') as exp \gset
select tests.salir();
select is(jsonb_array_length((:'exp'::jsonb) -> 'eventos'), 1, 'exporta la reserva directa');
select is((:'exp'::jsonb) #>> '{eventos,0,resumen}', 'Ocupado', 'sin nombre del huésped');
select is((:'exp'::jsonb) #>> '{eventos,0,inicio}', (current_date + 10)::text, 'con sus fechas');
select is(ical_exportar(repeat('0', 64)), null, 'token desconocido: nada');
select is(ical_exportar('abc'), null, 'token mal formado: nada');

-- Importar: solo service_role
select tests.anon();
prepare anon_sync as select ical_sincronizar(:'cb', '[]');
select throws_ok('anon_sync', '42501', null, 'anon no importa calendarios');
select tests.salir();

select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select set_config('role', 'service_role', true);

select is((select count(*)::int from ical_pendientes(:'h')), 2, 'n8n ve los calendarios con URL');

select ical_sincronizar(:'cb', jsonb_build_array(
  jsonb_build_object('uid', 'b1', 'inicio', current_date + 20, 'fin', current_date + 23, 'resumen', 'CLOSED - Not available'),
  jsonb_build_object('uid', 'b2', 'inicio', current_date + 30, 'fin', current_date + 31),
  jsonb_build_object('uid', 'viejo', 'inicio', current_date - 10, 'fin', current_date - 8),
  jsonb_build_object('uid', 'malo', 'inicio', 'mañana', 'fin', current_date + 2))) as s1 \gset
select is((:'s1'::jsonb) ->> 'creadas', '2', 'crea las reservas nuevas e ignora las pasadas y las mal formadas');
select is((select count(*)::int from reservas where habitacion_id = :'hab' and fuente = 'booking' and canal = 'booking' and estado = 'confirmada'), 2,
  'quedan confirmadas, con fuente y canal Booking');
select ok((select ultima_sincronizacion is not null and ultimo_error is null from calendarios_ical where id = :'cb'), 'marca la sincronización');

-- Lo importado de Booking no vuelve a Booking, pero sí sale para Airbnb
select is(jsonb_array_length(ical_exportar(:'tb') -> 'eventos'), 1, 'Booking no recibe de vuelta sus propias reservas');
select is(jsonb_array_length(ical_exportar(:'ta') -> 'eventos'), 3, 'Airbnb sí las ve ocupadas');

-- Repetir es idempotente; cambiar fechas mueve la reserva
select ical_sincronizar(:'cb', jsonb_build_array(
  jsonb_build_object('uid', 'b1', 'inicio', current_date + 20, 'fin', current_date + 23),
  jsonb_build_object('uid', 'b2', 'inicio', current_date + 30, 'fin', current_date + 31))) as s2 \gset
select is((:'s2'::jsonb) ->> 'creadas', '0', 'sin cambios no crea nada');
select ical_sincronizar(:'cb', jsonb_build_array(
  jsonb_build_object('uid', 'b1', 'inicio', current_date + 21, 'fin', current_date + 24),
  jsonb_build_object('uid', 'b2', 'inicio', current_date + 30, 'fin', current_date + 31))) as s3 \gset
select is((:'s3'::jsonb) ->> 'movidas', '1', 'cambio de fechas: se mueve');
select is((select entrada from reservas where ical_uid = 'cal:' || :'cb' || ':b1'), current_date + 21, 'con las fechas nuevas');

-- Ya no viene en el calendario: se cancela
select ical_sincronizar(:'cb', jsonb_build_array(jsonb_build_object('uid', 'b1', 'inicio', current_date + 21, 'fin', current_date + 24))) as s4 \gset
select is((:'s4'::jsonb) ->> 'canceladas', '1', 'lo que Booking ya no trae se cancela');
select is((select motivo_cancelacion from reservas where ical_uid = 'cal:' || :'cb' || ':b2'), 'Cancelada en Booking', 'con el motivo');

-- Cruce con una reserva directa: no se aparta y la dueña recibe la alerta (una sola vez)
select ical_sincronizar(:'ca', jsonb_build_array(jsonb_build_object('uid', 'a1', 'inicio', current_date + 11, 'fin', current_date + 13))) as s5 \gset
select is((:'s5'::jsonb) ->> 'conflictos', '1', 'cruce detectado');
select is((select count(*)::int from reservas where ical_uid = 'cal:' || :'ca' || ':a1'), 0, 'la reserva del canal no se aparta');
select ical_sincronizar(:'ca', jsonb_build_array(jsonb_build_object('uid', 'a1', 'inicio', current_date + 11, 'fin', current_date + 13)));
select is((select count(*)::int from alertas where tipo = 'conflicto_ical' and habitacion_id = :'hab' and resuelta_en is null), 1, 'una sola alerta aunque se repita');
select is((select plantilla from avisos_pendientes(:'h') where tipo = 'conflicto_ical' limit 1), 'problema_calendario', 'sale por WhatsApp a la dueña');

-- Error al leer: se guarda; alerta solo si lleva más de 2 horas sin leerse
select ical_error(:'cb', 'HTTP 404');
select is((select ultimo_error from calendarios_ical where id = :'cb'), 'HTTP 404', 'guarda el error');
select is((select count(*)::int from alertas where tipo = 'conflicto_ical' and mensaje like 'No se puede leer%'), 0, 'recién sincronizado: sin alerta');
update calendarios_ical set ultima_sincronizacion = now() - interval '3 hours' where id = :'cb';
select ical_error(:'cb', 'HTTP 404');
select is((select count(*)::int from alertas where tipo = 'conflicto_ical' and mensaje like 'No se puede leer%'), 1, 'más de 2 horas: avisa a la dueña');

-- Cuarto en arreglo: sale bloqueado hacia los canales
update habitaciones set estado = 'mantenimiento' where id = :'hab2';
select ok((select ical_exportar(token_exportar) -> 'eventos' @> '[{"resumen": "No disponible"}]' from calendarios_ical where habitacion_id = :'hab2' and canal = 'airbnb'),
  'un cuarto en arreglo sale no disponible');

-- NFC
select tests.salir();
insert into nfc_destinos (hotel_id, lugar, url) values (:'h', 'piscina', 'https://g.page/r/hotel-andy/review');
select tests.anon();
select is(registrar_toque_nfc('piscina'), 'https://g.page/r/hotel-andy/review', 'la placa lleva a su destino');
select tests.salir();
select is((select count(*)::int from nfc_toques t join nfc_destinos d on d.id = t.destino_id where d.lugar = 'piscina'), 1, 'y cuenta el toque');
select is(registrar_toque_nfc('no-existe'), null, 'placa desconocida: nada');
update nfc_destinos set activo = false where lugar = 'piscina';
select is(registrar_toque_nfc('piscina'), null, 'placa apagada: nada');

select * from finish();
rollback;
