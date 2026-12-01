-- Cobrar lo cargado al cuarto sin check-out: entra a caja como venta con su concepto e IVA.
begin;
select plan(15);

select id as h from hoteles where slug = 'hotel-andy' \gset
select id as r201 from habitaciones where hotel_id = :'h' and numero = '201' \gset
select id as r202 from habitaciones where hotel_id = :'h' and numero = '202' \gset
select tests.crear_usuario('recepcion@test') as u_rec \gset
select tests.crear_usuario('limpieza@test') as u_lim \gset
select tests.crear_usuario('duena-b@test') as u_b \gset
insert into usuarios_hotel (hotel_id, user_id, rol, nombre) values
  (:'h', :'u_rec', 'recepcion', 'Recepción'), (:'h', :'u_lim', 'limpieza', 'Camarera');
insert into hoteles (slug, nombre) values ('hotel-b', 'Hotel B') returning id as hb \gset
insert into usuarios_hotel (hotel_id, user_id, rol, nombre) values (:'hb', :'u_b', 'duena', 'Dueña B');
insert into huespedes (hotel_id, nombre, telefono) values (:'h', 'Ana Pérez', '0991234567') returning id as ana \gset
insert into reservas (hotel_id, habitacion_id, huesped_id, entrada, salida, personas, estado, fuente, total_centavos)
  values (:'h', :'r201', :'ana', privado.hoy(), privado.hoy() + 1, 2, 'confirmada', 'telefono', 10000) returning id as res \gset
insert into reservas (hotel_id, habitacion_id, entrada, salida, personas, estado, fuente, total_centavos, motivo_cancelacion)
  values (:'h', :'r202', privado.hoy() + 3, privado.hoy() + 4, 1, 'cancelada', 'telefono', 9000, 'x') returning id as cancelada \gset
insert into pagos (hotel_id, reserva_id, monto_centavos, medio, creado_en) values (:'h', :'res', 10000, 'efectivo', now() - interval '1 hour');
select check_in(:'res');
select check_out(:'res');

select tests.como('recepcion@test');
select id as toalla from agregar_cargo(:'res', 'Toalla extraviada', 1000) \gset
select id as excedente from agregar_cargo(:'res', 'Excedente', 500) \gset
select id as llave from agregar_cargo(:'res', 'Llave perdida', 300) \gset
select is((cuenta_reserva(:'res') ->> 'saldo_centavos')::int, 1800, 'finalizada con 3 cargos: debe 18,00');

select is(cobrar_pendientes(:'res', 'efectivo', array[:'toalla']::uuid[]), '{"cobrado_centavos": 1000, "n": 1}'::jsonb,
  'con p_consumos solo cobra esos');
select is((select count(*)::int from consumos where reserva_id = :'res' and medio is null), 2, 'los otros siguen pendientes');
select is((cuenta_reserva(:'res') ->> 'saldo_centavos')::int, 800, 'el saldo baja');
select ok(reporte_caja(:'h') -> 'filas' @> '[{"concepto": "Toalla extraviada", "cantidad": 1, "valor": 870, "iva": 130, "total": 1000,
  "medio": "efectivo", "habitacion": "201", "cliente": "Ana Pérez"}]', 'en el reporte de caja: venta con su concepto e IVA');
select is((select count(*)::int from jsonb_array_elements(reporte_caja(:'h') -> 'filas') f where f ->> 'concepto' = 'Hospedaje'), 0,
  'no entra como hospedaje (el único pago fue el anticipo)');
prepare ya_cobrado as select cobrar_pendientes(:'res', 'efectivo', array[:'toalla', :'llave']::uuid[]);
select throws_ok('ya_cobrado', 'P0001', 'Alguno de esos consumos ya se cobró o no es de esta reserva', 'no cobra a medias');
select is(cobrar_pendientes(:'res', 'transferencia'), '{"cobrado_centavos": 800, "n": 2}'::jsonb, 'sin lista: cobra todo lo pendiente');
select is((cuenta_reserva(:'res') ->> 'saldo_centavos')::int, 0, 'saldo en 0');
select ok((cerrar_caja(:'h', 'tarde', 11000) ->> 'transferencia_centavos')::int = 800, 'cerrar_caja lo cuenta en su medio');
prepare nada as select cobrar_pendientes(:'res', 'efectivo');
select throws_ok('nada', 'P0001', 'No hay nada pendiente de cobrar', 'nada pendiente');
prepare cancelada as select cobrar_pendientes(:'cancelada', 'efectivo');
select throws_ok('cancelada', 'P0001', format('La reserva %s está cancelada', (select codigo from reservas where id = :'cancelada')),
  'una reserva cancelada no se cobra');
select tests.como('limpieza@test');
prepare camarera as select cobrar_pendientes(:'res', 'efectivo');
select throws_ok('camarera', 'P0001', 'No tienes permiso para hacer esto en este hotel', 'limpieza no cobra');
select tests.como('duena-b@test');
prepare ajeno as select cobrar_pendientes(:'res', 'efectivo');
select throws_ok('ajeno', 'P0001', 'No tienes permiso para hacer esto en este hotel', 'otro hotel no cobra');
select tests.anon();
prepare anonimo as select cobrar_pendientes(:'res', 'efectivo');
select throws_ok('anonimo', '42501', null, 'anon no llama cobrar_pendientes');
select tests.salir();

select * from finish();
rollback;
