-- Resumen de habitaciones ocupadas: en curso o llegada confirmada hoy, con saldo de cuenta_reserva, y permisos.
begin;
select plan(10);

select id as h from hoteles where slug = 'hotel-andy' \gset
select privado.hoy() as hoy \gset
select id as r101 from habitaciones where hotel_id = :'h' and numero = '101' \gset
select id as r102 from habitaciones where hotel_id = :'h' and numero = '102' \gset
select id as r201 from habitaciones where hotel_id = :'h' and numero = '201' \gset
select id as r202 from habitaciones where hotel_id = :'h' and numero = '202' \gset
select id as agua from productos where hotel_id = :'h' and clave = 'agua' \gset
update productos set precio_venta_centavos = 100 where id = :'agua';
select tests.crear_usuario('duena@test') as u_duena \gset
select tests.crear_usuario('recepcion@test') as u_rec \gset
select tests.crear_usuario('limpieza@test') as u_lim \gset
select tests.crear_usuario('duena-b@test') as u_b \gset
insert into usuarios_hotel (hotel_id, user_id, rol, nombre) values
  (:'h', :'u_duena', 'duena', 'Dueña'), (:'h', :'u_rec', 'recepcion', 'Recepción'), (:'h', :'u_lim', 'limpieza', 'Camarera');
insert into hoteles (slug, nombre) values ('hotel-b', 'Hotel B') returning id as hb \gset
insert into usuarios_hotel (hotel_id, user_id, rol, nombre) values (:'hb', :'u_b', 'duena', 'Dueña B');
insert into huespedes (hotel_id, nombre, telefono) values (:'h', 'Ana Pérez', '0991234567') returning id as ana \gset

-- 201 en curso con pago y consumo al cuarto; 101 llega hoy (confirmada); 102 llega mañana; 202 prereserva hoy.
insert into reservas (hotel_id, habitacion_id, huesped_id, entrada, salida, personas, estado, fuente, total_centavos)
  values (:'h', :'r201', :'ana', privado.hoy() - 1, privado.hoy() + 1, 2, 'confirmada', 'telefono', 20000) returning id as curso \gset
insert into reservas (hotel_id, habitacion_id, entrada, salida, personas, estado, fuente, total_centavos)
  values (:'h', :'r101', privado.hoy(), privado.hoy() + 2, 1, 'confirmada', 'telefono', 9000) returning id as llega \gset
insert into reservas (hotel_id, habitacion_id, entrada, salida, personas, estado, fuente, total_centavos)
  values (:'h', :'r102', privado.hoy() + 1, privado.hoy() + 2, 1, 'confirmada', 'telefono', 6000);
insert into reservas (hotel_id, habitacion_id, entrada, salida, personas, estado, fuente, total_centavos)
  values (:'h', :'r202', privado.hoy(), privado.hoy() + 1, 1, 'prereserva', 'telefono', 6000);
insert into pagos (hotel_id, reserva_id, monto_centavos, medio) values (:'h', :'curso', 5000, 'tarjeta');
select check_in(:'curso');
select registrar_consumo(:'agua', 3, :'curso', null);

select tests.como('recepcion@test');
select is((select array_agg(numero) from habitaciones_ocupadas(:'h')), array['101', '201'],
  'en curso y llegada confirmada de hoy, por piso y número (ni mañana ni prereserva)');
select is((select to_jsonb(o) - 'habitacion_id' - 'reserva_id' - 'codigo' - 'check_in_en' from habitaciones_ocupadas(:'h') o where numero = '201'),
  jsonb_build_object('numero', '201', 'piso', 2, 'tipo', (select t.nombre from tipos_habitacion t join habitaciones x on x.tipo_id = t.id where x.id = :'r201'),
    'huesped', 'Ana Pérez', 'telefono', '+593991234567', 'personas', 2, 'entrada', date :'hoy' - 1, 'salida', date :'hoy' + 1,
    'total_centavos', 20000, 'pagado_centavos', 5000, 'saldo_centavos', 15300, 'estado', 'en_curso'),
  'fila completa de la habitación en curso');
select is((select saldo_centavos from habitaciones_ocupadas(:'h') where numero = '201'),
  (cuenta_reserva(:'curso') ->> 'saldo_centavos')::int, 'el saldo es el de cuenta_reserva');
select is((select codigo || '|' || (check_in_en is not null) from habitaciones_ocupadas(:'h') where numero = '201'),
  (select codigo from reservas where id = :'curso') || '|true', 'código y hora de check-in');
select is((select estado::text || '|' || coalesce(huesped, '-') from habitaciones_ocupadas(:'h') where numero = '101'),
  'confirmada|-', 'la llegada de hoy sale como confirmada, aunque no tenga huésped');

select tests.como('duena@test');
select is((select count(*)::int from habitaciones_ocupadas(:'h')), 2, 'la dueña también lo ve');
select tests.como('limpieza@test');
prepare lim as select * from habitaciones_ocupadas(:'h');
select throws_ok('lim', 'P0001', 'No tienes permiso para hacer esto en este hotel', 'limpieza no lo ve');
select tests.como('duena-b@test');
prepare ajeno as select * from habitaciones_ocupadas(:'h');
select throws_ok('ajeno', 'P0001', 'No tienes permiso para hacer esto en este hotel', 'otro hotel no lo ve');
select is((select count(*)::int from habitaciones_ocupadas(:'hb')), 0, 'en su propio hotel no ve las del otro');
select tests.anon();
prepare anon as select * from habitaciones_ocupadas(:'h');
select throws_ok('anon', '42501', null, 'anon no lo llama');
select tests.salir();

select * from finish();
rollback;
