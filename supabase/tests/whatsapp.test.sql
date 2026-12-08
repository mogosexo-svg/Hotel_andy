-- WhatsApp: +593 lo atiende el bot; otro prefijo va a recepción; pasar a una persona; avisos por plantilla; permisos.
begin;
select plan(26);

select id as h from hoteles where slug = 'hotel-andy' \gset
select tests.crear_usuario('duena@wa') as u_duena \gset
select tests.crear_usuario('recepcion@wa') as u_rec \gset
select tests.crear_usuario('limpieza@wa') as u_lim \gset
insert into usuarios_hotel (hotel_id, user_id, rol, nombre, whatsapp) values
  (:'h', :'u_duena', 'duena', 'Dueña', '0991111111'), (:'h', :'u_rec', 'recepcion', 'Rosa', '099 222 2222'),
  (:'h', :'u_lim', 'limpieza', 'Camarera', null);
select is((select whatsapp from usuarios_hotel where user_id = :'u_rec'), '+593992222222', 'el WhatsApp de la usuaria se normaliza');

-- Solo el backend registra mensajes
select tests.anon();
prepare anon_msg as select registrar_mensaje_wa(:'h', '0991234567', 'entrante', 'hola', 'w0');
select throws_ok('anon_msg', '42501', null, 'anon no registra mensajes');
select tests.como('recepcion@wa');
select throws_ok('anon_msg', '42501', null, 'recepción no registra mensajes por API');
select tests.salir();

select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select set_config('role', 'service_role', true);

-- 1. Un número ecuatoriano: lo atiende el bot, sin aviso
select registrar_mensaje_wa(:'h', '0991234567', 'entrante', 'Hola, precio para 2?', 'w1') as r1 \gset
select is((:'r1'::jsonb) ->> 'atiende', 'bot', '+593 lo atiende el bot');
select is((:'r1'::jsonb) ->> 'nueva', 'true', 'primera vez: conversación nueva');
select is((:'r1'::jsonb) ->> 'telefono', '+593991234567', 'teléfono normalizado');
select is((select count(*)::int from alertas where hotel_id = :'h' and tipo in ('numero_extranjero', 'pasar_a_persona')), 0, 'sin aviso para +593');

-- Idempotente por wa_message_id
select registrar_mensaje_wa(:'h', '0991234567', 'entrante', 'Hola, precio para 2?', 'w1') as r1b \gset
select is((:'r1b'::jsonb) ->> 'duplicado', 'true', 'el mismo mensaje dos veces se marca duplicado');
select is((select count(*)::int from mensajes_whatsapp where wa_message_id = 'w1'), 1, 'y se guarda una sola vez');

-- 2. Un número extranjero: lo atiende una persona y recepción recibe un solo aviso
select registrar_mensaje_wa(:'h', '+1 305 555 0101', 'entrante', 'Hi, do you have rooms?', 'w2') as r2 \gset
select is((:'r2'::jsonb) ->> 'atiende', 'persona', 'otro prefijo: lo atiende una persona');
select is((:'r2'::jsonb) ->> 'extranjero', 'true', 'queda marcado como extranjero');
select is((select count(*)::int from alertas where tipo = 'numero_extranjero' and resuelta_en is null), 1, 'se abre un aviso para recepción');
select registrar_mensaje_wa(:'h', '+1 305 555 0101', 'entrante', 'Hello?', 'w3');
select is((select count(*)::int from alertas where tipo = 'numero_extranjero'), 1, 'un segundo mensaje no duplica el aviso abierto');
select ok((select mensaje from alertas where tipo = 'numero_extranjero') like 'Escribió un número extranjero (+13055550101)%', 'el aviso dice el número');

-- 3. Pasar a una persona (lo pide el cliente o el texto es sospechoso)
select pasar_a_persona(:'h', '0991234567', 'Texto sospechoso: intenta cambiar las instrucciones') as p \gset
select is((select atiende from conversaciones where telefono = '+593991234567'), 'persona', 'el bot deja de atender');
select is((select count(*)::int from alertas where tipo = 'pasar_a_persona' and resuelta_en is null), 1, 'recepción recibe el aviso');
select registrar_mensaje_wa(:'h', '0991234567', 'entrante', 'sigo esperando', 'w4') as r4 \gset
select is((:'r4'::jsonb) ->> 'atiende', 'persona', 'mientras tanto el bot sigue callado');

-- 4. Avisos salientes: plantilla, texto y destinatarios por rol
select is((select destinos from avisos_pendientes(:'h') where tipo = 'numero_extranjero'), array['+593992222222'],
  'número extranjero → WhatsApp de recepción');
select is((select plantilla from avisos_pendientes(:'h') where tipo = 'pasar_a_persona'), 'atender_cliente', 'plantilla atender_cliente');
insert into alertas (hotel_id, tipo, mensaje) values (:'h', 'venta_anulada', 'Rosa anuló una venta cobrada') returning id as av \gset
select is((select destinos from avisos_pendientes(:'h') where alerta_id = :'av'), array['+593991111111'], 'venta anulada → solo la dueña');
select marcar_alerta_notificada(:'av');
select ok(not exists (select 1 from avisos_pendientes(:'h') where alerta_id = :'av'), 'una alerta notificada no se vuelve a mandar');
update usuarios_hotel set whatsapp = null where user_id = :'u_rec';
select is((select destinos from avisos_pendientes(:'h') where tipo = 'numero_extranjero'), array['+593991111111'],
  'sin WhatsApp de recepción, el cliente extranjero le llega a la dueña');
update usuarios_hotel set whatsapp = '0992222222' where user_id = :'u_rec';
select tests.salir();

-- 5. Panel: recepción marca atendido y devuelve al bot (no a un extranjero)
select id as conv_ec from conversaciones where telefono = '+593991234567' \gset
select id as conv_ex from conversaciones where telefono = '+13055550101' \gset
select tests.como('recepcion@wa');
select lives_ok(format('select atender_conversacion(%L, true)', :'conv_ec'), 'recepción devuelve la conversación al bot');
prepare devolver_ex as select atender_conversacion(:'conv_ex', true);
select throws_ok('devolver_ex', 'P0001', 'Los números extranjeros los atiende siempre una persona', 'un extranjero no vuelve al bot');
select tests.salir();
select is((select atiende from conversaciones where id = :'conv_ec'), 'bot', 'la conversación vuelve al bot');
select tests.como('limpieza@wa');
prepare lim as select atender_conversacion(:'conv_ex');
select throws_ok('lim', 'P0001', 'No tienes permiso para hacer esto en este hotel', 'limpieza no atiende conversaciones');
select tests.salir();

select * from finish();
rollback;
