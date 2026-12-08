-- Revisión de seguridad (8 dic 2026): abuso de la web, huéspedes ajenos, anulación de ventas, permisos, fugas y teléfonos.
begin;
select plan(38);

select id as h from hoteles where slug = 'hotel-andy' \gset
select id as ds from tipos_habitacion where hotel_id = :'h' and clave = 'doble_sencilla' \gset
select id as r201 from habitaciones where hotel_id = :'h' and numero = '201' \gset
select id as r202 from habitaciones where hotel_id = :'h' and numero = '202' \gset
select id as cerveza from productos where hotel_id = :'h' and clave = 'cerveza' \gset
select tests.crear_usuario('duena@test') as u_duena \gset
select tests.crear_usuario('recepcion@test') as u_rec \gset
select tests.crear_usuario('limpieza@test') as u_lim \gset
insert into usuarios_hotel (hotel_id, user_id, rol, nombre) values
  (:'h', :'u_duena', 'duena', 'Dueña'), (:'h', :'u_rec', 'recepcion', 'Rosa'), (:'h', :'u_lim', 'limpieza', 'Camarera');
select privado.hoy() + 10 as d \gset
select privado.hoy() + 366 as lejos \gset

-- 1. La web no aparta más de 14 noches ni más de un año adelante (ni las ofrece)
select tests.anon();
prepare larga as select crear_prereserva(:'ds', :'d'::date, :'d'::date + 15, 2, 'Ana Pérez', '0991000001', true);
select throws_ok('larga', 'P0001', 'Por la web se reservan hasta 14 noches. Para estadías más largas escríbenos por WhatsApp',
  'la web no aparta 15 noches');
prepare lejana as select crear_prereserva(:'ds', :'lejos'::date, :'lejos'::date + 1, 2, 'Ana Pérez', '0991000001', true);
select throws_ok('lejana', 'P0001', 'Por la web se reserva hasta un año antes. Para fechas más lejanas escríbenos por WhatsApp',
  'la web no aparta a más de un año');
prepare ver_larga as select * from consultar_disponibilidad(:'d'::date, :'d'::date + 15, 2);
select throws_ok('ver_larga', 'P0001', null, 'la disponibilidad tampoco ofrece 15 noches');
prepare ver_lejana as select * from consultar_disponibilidad(:'lejos'::date, :'lejos'::date + 1, 2);
select throws_ok('ver_lejana', 'P0001', null, 'la disponibilidad tampoco ofrece fechas a más de un año');
prepare catorce as select crear_prereserva(:'ds', :'d'::date, :'d'::date + 14, 2, 'Ana Pérez', '0991000001', true);
select lives_ok('catorce', '14 noches sí se apartan');
prepare bot_anon as select crear_prereserva(:'ds', :'d'::date + 50, :'d'::date + 51, 2, 'Ana Pérez', '0991000002', true, false, 'hotel-andy', 'whatsapp');
select throws_ok('bot_anon', 'P0001', 'No tienes permiso para hacer esto en este hotel', 'la web no se hace pasar por el bot');
select tests.salir();
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select set_config('role', 'service_role', true);
select (crear_prereserva(:'ds', :'d'::date + 50, :'d'::date + 51, 2, 'Luis Bot', '0991000002', true, false, 'hotel-andy', 'whatsapp')) ->> 'codigo' as cod_bot \gset
select tests.salir();
select is((select fuente::text from reservas where codigo = :'cod_bot'), 'whatsapp', 'el bot (service_role) crea pre-reservas de WhatsApp');

-- 2. La web no se cuelga de un huésped existente ni lo modifica; el tope por teléfono sigue y no delata
insert into huespedes (hotel_id, nombre, telefono) values (:'h', 'Juan Cliente', '0997776655') returning id as juan \gset
select tests.anon();
select (crear_prereserva(:'ds', :'d'::date + 20, :'d'::date + 21, 2, 'Otra Persona', '099 777 6655', true)) ->> 'codigo' as cod \gset
select tests.salir();
select isnt((select huesped_id from reservas where codigo = :'cod'), :'juan'::uuid, 'la pre-reserva no queda a nombre del huésped existente');
select is((select g.nombre from reservas r join huespedes g on g.id = r.huesped_id where r.codigo = :'cod'), 'Otra Persona',
  'se usa el nombre enviado');
select is((select consentimiento_en from huespedes where id = :'juan'), null, 'no se toca el consentimiento del huésped existente');
select tests.anon();
select crear_prereserva(:'ds', :'d'::date + 30, :'d'::date + 31, 2, 'Otra Persona', '0997776655', true);
prepare tercera as select crear_prereserva(:'ds', :'d'::date + 40, :'d'::date + 41, 2, 'Otra Persona', '0997776655', true);
select throws_ok('tercera', 'P0001', 'Ahora no podemos apartar más cuartos por la web: escríbenos por WhatsApp',
  'tope por teléfono con mensaje genérico');
select tests.salir();
select is((select count(*)::int from huespedes where hotel_id = :'h' and telefono = '+593997776655'), 3,
  'cada pre-reserva web crea su huésped (la fusión es en el panel)');

-- 3. Teléfonos: se prioriza Ecuador
select is(privado.normalizar_telefono('0991234567'), '+593991234567', '09… es Ecuador');
select is(privado.normalizar_telefono('99 123 4567'), '+593991234567', '9 dígitos sin el 0 también es Ecuador');
select is(privado.normalizar_telefono('+593 99 123 4567'), '+593991234567', 'con +593 se respeta');
select is(privado.normalizar_telefono('+1 (305) 555-0101'), '+13055550101', 'un número extranjero conserva su prefijo');

-- 4. Anular ventas: recepción puede, pero una cobrada pide motivo, avisa a la dueña y queda auditada
update productos set precio_venta_centavos = 250 where id = :'cerveza';
insert into reservas (hotel_id, habitacion_id, entrada, salida, personas, estado, fuente)
  values (:'h', :'r202', privado.hoy(), privado.hoy() + 1, 2, 'confirmada', 'telefono') returning id as res \gset
select tests.como('recepcion@test');
select registrar_consumo(:'cerveza', 1, :'res', null) as cargo \gset
select registrar_consumo(:'cerveza', 1, null, 'efectivo') as rapida \gset
select registrar_consumo(:'cerveza', 2, null, 'efectivo') as pagada \gset
select tests.salir();
update consumos set creado_en = now() - interval '10 minutes' where id = :'pagada';

select tests.como('recepcion@test');
select lives_ok(format('select anular_consumo(%L)', :'cargo'), 'recepción anula lo cargado al cuarto sin motivo');
select lives_ok(format('select anular_consumo(%L)', :'rapida'), 'Deshacer en los primeros 5 minutos no pide motivo');
prepare sin_motivo as select anular_consumo(:'pagada');
select throws_ok('sin_motivo', 'P0001', 'Escribe por qué se anula una venta ya cobrada', 'una cobrada pide motivo');
select lives_ok(format('select anular_consumo(%L, %L)', :'pagada', 'El cliente devolvió las cervezas'),
  'con motivo, recepción sí anula una cobrada');
select tests.salir();
select is((select count(*)::int from alertas where hotel_id = :'h' and tipo = 'venta_anulada'), 1,
  'solo la anulación tardía de una cobrada avisa a la dueña');
select is((select mensaje from alertas where hotel_id = :'h' and tipo = 'venta_anulada'),
  'Rosa anuló una venta cobrada: 2 Cerveza por $5,00 (efectivo). Motivo: El cliente devolvió las cervezas',
  'el aviso dice quién, qué, cuánto y por qué');
select is((select usuario_id from auditoria where tabla = 'consumos' and registro_id = :'pagada' and despues ? 'anulado_en'), :'u_rec'::uuid,
  'anular una venta queda auditado con quién');
select is((select motivo_anulacion from consumos where id = :'pagada'), 'El cliente devolvió las cervezas', 'se guarda el motivo');
select tests.como('duena@test');
select registrar_consumo(:'cerveza', 1, null, 'efectivo') as de_duena \gset
select tests.salir();
update consumos set creado_en = now() - interval '1 hour' where id = :'de_duena';
select tests.como('duena@test');
select lives_ok(format('select anular_consumo(%L)', :'de_duena'), 'la dueña anula una cobrada sin motivo');
select tests.salir();

-- 5. Rol authenticated sin claims no pasa como backend; service_role y postgres (cron) sí
select set_config('request.jwt.claims', '', true);
select set_config('role', 'authenticated', true);
prepare sin_claims as select cuadre_dia(:'h');
select throws_ok('sin_claims', 'P0001', 'No tienes permiso para hacer esto en este hotel', 'authenticated sin claims no es backend');
select tests.salir();
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select set_config('role', 'service_role', true);
select lives_ok('sin_claims', 'service_role sí pasa');
select tests.salir();
select lives_ok('sin_claims', 'postgres sin JWT (pg_cron) sí pasa');

-- 6. El catálogo público solo publica las reglas que usa la web
update hoteles set reglas = reglas || '{"secreto":{"bot":"instrucción interna"}}' where id = :'h';
select tests.anon();
select catalogo_publico() -> 'hotel' -> 'reglas' as reglas \gset
select tests.salir();
select ok(not (:'reglas'::jsonb ?| array['cancelacion', 'cierres_caja', 'iva']), 'no publica reglas internas (bot, caja, IVA)');
select ok(:'reglas'::jsonb ? 'piscina' and :'reglas'::jsonb ? 'anticipo' and :'reglas'::jsonb ? 'prereserva_horas',
  'sigue publicando lo que la web muestra');
select ok(not (:'reglas'::jsonb ? 'secreto'), 'una clave nueva no se publica sola');

-- 7. La nota de un daño tiene largo razonable
select tests.como('limpieza@test');
prepare nota_larga as select reportar_dano(:'r201', repeat('x', 501));
select throws_ok('nota_larga', 'P0001', 'La nota es muy larga: escribe máximo 500 letras', 'nota de más de 500 letras falla');
prepare nota_ok as select reportar_dano(:'r201', repeat('x', 500));
select lives_ok('nota_ok', 'nota de 500 letras sí entra');
select tests.salir();

-- 8. Bucket privado (solo en un Supabase con Storage; en la base local no hay storage)
create function pg_temp.bucket_publico() returns boolean language plpgsql as $$
declare v boolean;
begin
  execute 'select public from storage.buckets where id = ''hotel''' into v;
  return v;
end $$;
select case when to_regclass('storage.buckets') is null
  then skip('sin storage en esta base: se verifica en el remoto')
  else ok(not pg_temp.bucket_publico(), 'el bucket hotel es privado') end;

-- 9. Con Turnstile obligatorio, la web solo reserva por /api/prereserva (service_role)
update privado.ajustes set valor = 'true' where clave = 'turnstile_obligatorio';
select tests.anon();
prepare directa as select crear_prereserva(:'ds', :'d'::date + 60, :'d'::date + 61, 2, 'Eva Directa', '0991000009', true);
select throws_ok('directa', 'P0001', 'Actualiza la página para terminar tu reserva', 'con Turnstile, la clave anon no reserva directo');
select tests.salir();
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select set_config('role', 'service_role', true);
select lives_ok('directa', 'la función con Turnstile (service_role) sí reserva');
select tests.salir();
update privado.ajustes set valor = 'false' where clave = 'turnstile_obligatorio';

-- Permisos de las funciones recreadas
select ok(not has_function_privilege('anon', 'public.marcar_listo(uuid)', 'execute'), 'anon no ejecuta marcar_listo');
select ok(has_function_privilege('anon', 'public.crear_prereserva(uuid, date, date, int, text, text, boolean, boolean, text, fuente_reserva)', 'execute'),
  'anon sigue creando pre-reservas (web)');

select * from finish();
rollback;
