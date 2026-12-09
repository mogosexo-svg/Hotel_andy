-- /health: la base responde y avisa si las tareas automáticas (cron, n8n) se atrasan. Sin datos del hotel.
begin;
select plan(7);

select id as h from hoteles where slug = 'hotel-andy' \gset
select tests.anon();
select is((salud() ->> 'ok')::boolean, true, 'todo en orden: ok');
select tests.salir();
select is(salud('otro-hotel') ->> 'ok', 'false', 'hotel desconocido: no ok');
select is((select array_agg(k order by k) from jsonb_object_keys(salud()) k),
  '{avisos_atrasados,calendarios_atrasados,cron_fallos_24h,ok}'::text[], 'solo contadores, nada del hotel');

-- Calendario con enlace que n8n no lee hace más de una hora
update calendarios_ical set url_importar = 'https://ical.booking.com/v1/export?t=x', ultima_sincronizacion = now() - interval '2 hours'
where id = (select id from calendarios_ical where hotel_id = :'h' limit 1);
select is((salud() ->> 'calendarios_atrasados')::int, 1, 'cuenta el calendario atrasado');
select is((salud() ->> 'ok')::boolean, false, 'y deja de estar ok');
update calendarios_ical set ultima_sincronizacion = now() where url_importar is not null;

-- Aviso con destinatario que lleva más de 15 minutos sin salir
select tests.crear_usuario('duena@salud') as u \gset
insert into usuarios_hotel (hotel_id, user_id, rol, nombre, whatsapp) values (:'h', :'u', 'duena', 'Dueña', '0991111111');
insert into alertas (hotel_id, tipo, mensaje, creada_en) values (:'h', 'venta_anulada', 'x', now() - interval '20 minutes');
select is((salud() ->> 'avisos_atrasados')::int, 1, 'cuenta el aviso de WhatsApp atrasado');
insert into alertas (hotel_id, tipo, mensaje) values (:'h', 'venta_anulada', 'reciente');
select is((salud() ->> 'avisos_atrasados')::int, 1, 'uno recién creado todavía no cuenta');

select * from finish();
rollback;
